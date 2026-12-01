// Partner/operating-hours-api.js
// Server-side only. Do NOT add this file to the `scripts` allowlist in server.js,
// or the browser could download it.
//
// Endpoints (organization chosen with ?org=<id>):
//   GET  /api/operating-hours?org=1   -> { configured, timezone, days }
//   PUT  /api/operating-hours?org=1   -> saves { timezone, days }, returns { ok: true }
//
// Needs two environment variables (see the setup notes):
//   SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY

const SUPABASE_URL = process.env.SUPABASE_URL?.replace(/\/$/, '');
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const MAX_RANGES_PER_DAY = 3;
const MAX_BODY_BYTES = 64 * 1024;
// Organization ids are numeric (bigint). Change this to a UUID pattern if your organizations table uses uuid.
const ORG_ID_PATTERN = /^\d{1,15}$/;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

function sendJson(res, status, body) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  res.end(JSON.stringify(body));
}

/* ---------------------------- Supabase (REST) ---------------------------- */

async function supabase(path, { method = 'GET', body } = {}) {
  if (!SUPABASE_URL || !SERVICE_KEY) {
    console.error('Missing SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY');
    throw new HttpError(500, 'The server is not configured for the database yet.');
  }
  const headers = {
    apikey: SERVICE_KEY,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  // Older service_role keys are JWTs (start with "eyJ") and go in Authorization too.
  // Newer "sb_secret_..." keys are not JWTs and must only be sent in the apikey header.
  if (SERVICE_KEY.startsWith('eyJ')) headers.Authorization = `Bearer ${SERVICE_KEY}`;

  const response = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!response.ok) {
    console.error('Supabase error', response.status, await response.text());
    throw new HttpError(502, 'The database request failed.');
  }
  const text = await response.text();
  return text ? JSON.parse(text) : null;
}

/* ------------------------------ Request body ------------------------------ */

async function readJson(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, 'Request body is too large.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8'));
  } catch {
    throw new HttpError(400, 'Request body must be valid JSON.');
  }
}

/* -------------------------------- Validation -------------------------------- */

const toMinutes = (hhmm) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

function isValidTimezone(tz) {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

// Returns a cleaned copy of the payload, or throws a 400.
function validatePayload(body) {
  if (!body || typeof body !== 'object') throw new HttpError(400, 'Invalid request body.');
  const { timezone, days } = body;

  if (typeof timezone !== 'string' || !isValidTimezone(timezone)) {
    throw new HttpError(400, 'Invalid time zone.');
  }
  if (!Array.isArray(days) || days.length !== 7) {
    throw new HttpError(400, 'Expected a schedule for all 7 days.');
  }

  const seen = new Set();
  const cleanDays = days.map((day) => {
    const dow = day?.day_of_week;
    if (!Number.isInteger(dow) || dow < 0 || dow > 6 || seen.has(dow)) {
      throw new HttpError(400, 'Each day must appear once, numbered 0 (Sunday) to 6 (Saturday).');
    }
    seen.add(dow);

    const isOpen = day.is_open === true;
    const ranges = isOpen ? day.ranges : [];
    if (!Array.isArray(ranges) || ranges.length > MAX_RANGES_PER_DAY || (isOpen && ranges.length === 0)) {
      throw new HttpError(400, `Invalid time ranges for day ${dow}.`);
    }

    const cleanRanges = ranges
      .map((r) => {
        if (
          typeof r?.opens_at !== 'string' || typeof r?.closes_at !== 'string' ||
          !TIME_PATTERN.test(r.opens_at) || !TIME_PATTERN.test(r.closes_at)
        ) {
          throw new HttpError(400, `Times for day ${dow} must look like "09:00".`);
        }
        if (toMinutes(r.closes_at) <= toMinutes(r.opens_at)) {
          throw new HttpError(400, `Closing time must be after opening time (day ${dow}).`);
        }
        return { opens_at: r.opens_at, closes_at: r.closes_at };
      })
      .sort((a, b) => toMinutes(a.opens_at) - toMinutes(b.opens_at));

    for (let i = 1; i < cleanRanges.length; i += 1) {
      if (toMinutes(cleanRanges[i].opens_at) < toMinutes(cleanRanges[i - 1].closes_at)) {
        throw new HttpError(400, `Time ranges overlap on day ${dow}.`);
      }
    }

    return { day_of_week: dow, is_open: isOpen, ranges: cleanRanges };
  });

  return { timezone, days: cleanDays };
}

/* --------------------------------- Handlers --------------------------------- */

async function getHours(orgId) {
  const [settings, rows] = await Promise.all([
    supabase(`organization_hours_settings?organization_id=eq.${orgId}&select=timezone`),
    supabase(
      `organization_weekly_hours?organization_id=eq.${orgId}` +
        '&select=day_of_week,opens_at,closes_at&order=day_of_week.asc,opens_at.asc'
    ),
  ]);

  const days = Array.from({ length: 7 }, (_, i) => ({ day_of_week: i, is_open: false, ranges: [] }));
  for (const row of rows) {
    const day = days[row.day_of_week];
    day.is_open = true;
    // Postgres returns "09:00:00"; the page uses "09:00".
    day.ranges.push({ opens_at: row.opens_at.slice(0, 5), closes_at: row.closes_at.slice(0, 5) });
  }

  return {
    configured: settings.length > 0,
    timezone: settings[0]?.timezone ?? 'America/Los_Angeles',
    days,
  };
}

async function saveHours(orgId, payload) {
  const { timezone, days } = validatePayload(payload);
  // One database function call = one transaction (all changes apply, or none do).
  await supabase('rpc/save_weekly_hours', {
    method: 'POST',
    body: { p_org: Number(orgId), p_timezone: timezone, p_days: days },
  });
}

export async function handleOperatingHoursApi(req, res, url) {
  try {
    if (req.method !== 'GET' && req.method !== 'PUT') {
      res.setHeader('Allow', 'GET, PUT');
      throw new HttpError(405, 'Method not allowed.');
    }

    const orgId = url.searchParams.get('org');
    if (!orgId || !ORG_ID_PATTERN.test(orgId)) {
      throw new HttpError(400, 'A valid organization id is required.');
    }

    // TODO(auth): once login exists, confirm the signed-in user belongs to this organization
    // BEFORE doing anything below. Until then, anyone who can reach this server can read and
    // change any organization's hours.

    if (req.method === 'GET') {
      sendJson(res, 200, await getHours(orgId));
      return;
    }

    await saveHours(orgId, await readJson(req));
    sendJson(res, 200, { ok: true });
  } catch (error) {
    if (error instanceof HttpError) {
      sendJson(res, error.status, { error: error.message });
      return;
    }
    console.error('Operating hours API error:', error);
    sendJson(res, 500, { error: 'Something went wrong.' });
  }
}