// Partner/backend/operating-hours-api.js
// Server-side only. Do NOT add this file to the `scripts` allowlist in server.js,
// or the browser could download it.
//
// Endpoints (organization chosen with ?org=<id>):
//   GET  /api/operating-hours?org=1   -> { configured, timezone, days, location }
//   PUT  /api/operating-hours?org=1   -> saves { timezone, days }, returns { ok: true }
//   PUT    /api/date-override?org=1&date=2026-11-19 -> saves one date's change
//          { is_closed, opens_at, closes_at, location, note }, returns { ok: true, override }
//   DELETE /api/date-override?org=1&date=2026-11-19 -> removes it (the weekly schedule applies again)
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

async function supabase(path, { method = 'GET', body, prefer } = {}) {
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
  if (prefer) headers.Prefer = prefer;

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

// The location is extra information: if it can't be read, still return the hours.
async function getLocation(orgId) {
  try {
    const [organization] = await supabase(`organizations?id=eq.${orgId}&select=location`);
    return organization?.location?.trim() || null;
  } catch {
    return null;
  }
}

// One date's change, shaped for the page: times as "09:00", date as "2026-11-19".
function toOverride(row) {
  return {
    date: row.override_date,
    is_closed: row.is_closed === true,
    opens_at: row.opens_at?.slice(0, 5) ?? null,
    closes_at: row.closes_at?.slice(0, 5) ?? null,
    location: row.location ?? null,
    note: row.note ?? null,
  };
}

const OVERRIDE_COLUMNS = 'override_date,is_closed,opens_at,closes_at,location,note';

async function getHours(orgId) {
  const [settings, rows, location, overrides] = await Promise.all([
    supabase(`organization_hours_settings?organization_id=eq.${orgId}&select=timezone`),
    supabase(
      `organization_weekly_hours?organization_id=eq.${orgId}` +
        '&select=day_of_week,opens_at,closes_at&order=day_of_week.asc,opens_at.asc'
    ),
    getLocation(orgId),
    supabase(
      `organization_date_overrides?organization_id=eq.${orgId}` +
        `&select=${OVERRIDE_COLUMNS}&order=override_date.asc`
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
    location,
    overrides: overrides.map(toOverride),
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

/* ------------------------------ Date overrides ------------------------------ */

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_LOCATION_LENGTH = 300;
const MAX_NOTE_LENGTH = 500;

function validateDate(value) {
  const date = new Date(`${value}T00:00:00Z`);
  if (!DATE_PATTERN.test(value ?? '') || Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new HttpError(400, 'A valid date like 2026-11-19 is required.');
  }
  return value;
}

function optionalText(value, maxLength, label) {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string') throw new HttpError(400, `${label} must be text.`);
  const text = value.trim();
  if (text.length > maxLength) throw new HttpError(400, `${label} must be ${maxLength} characters or fewer.`);
  return text || null;
}

function validateOverride(body) {
  if (!body || typeof body !== 'object') throw new HttpError(400, 'Invalid request body.');
  const isClosed = body.is_closed === true;
  const override = {
    is_closed: isClosed,
    opens_at: null,
    closes_at: null,
    location: optionalText(body.location, MAX_LOCATION_LENGTH, 'Location'),
    note: optionalText(body.note, MAX_NOTE_LENGTH, 'Note'),
  };
  if (!isClosed) {
    const { opens_at: opens, closes_at: closes } = body;
    if (typeof opens !== 'string' || typeof closes !== 'string' || !TIME_PATTERN.test(opens) || !TIME_PATTERN.test(closes)) {
      throw new HttpError(400, 'Opening and closing times must look like "09:00".');
    }
    if (toMinutes(closes) <= toMinutes(opens)) {
      throw new HttpError(400, 'Closing time must be after opening time.');
    }
    override.opens_at = opens;
    override.closes_at = closes;
  }
  return override;
}

// Update the date's row if there is one, otherwise add it.
async function saveOverride(orgId, date, payload) {
  const values = validateOverride(payload);
  const filter = `organization_date_overrides?organization_id=eq.${orgId}&override_date=eq.${date}`;
  const now = new Date().toISOString();
  const updated = await supabase(`${filter}&select=${OVERRIDE_COLUMNS}`, {
    method: 'PATCH',
    body: { ...values, updated_at: now },
    prefer: 'return=representation',
  });
  if (updated?.length) return toOverride(updated[0]);

  const [created] = await supabase(`organization_date_overrides?select=${OVERRIDE_COLUMNS}`, {
    method: 'POST',
    body: { organization_id: Number(orgId), override_date: date, ...values },
    prefer: 'return=representation',
  });
  return toOverride(created);
}

async function deleteOverride(orgId, date) {
  await supabase(`organization_date_overrides?organization_id=eq.${orgId}&override_date=eq.${date}`, {
    method: 'DELETE',
  });
}

export async function handleDateOverrideApi(req, res, url) {
  try {
    if (req.method !== 'PUT' && req.method !== 'DELETE') {
      res.setHeader('Allow', 'PUT, DELETE');
      throw new HttpError(405, 'Method not allowed.');
    }
    const orgId = url.searchParams.get('org');
    if (!orgId || !ORG_ID_PATTERN.test(orgId)) {
      throw new HttpError(400, 'A valid organization id is required.');
    }
    const date = validateDate(url.searchParams.get('date'));

    // TODO(auth): same as below — check the signed-in user belongs to this organization first.

    if (req.method === 'DELETE') {
      await deleteOverride(orgId, date);
      sendJson(res, 200, { ok: true });
      return;
    }
    sendJson(res, 200, { ok: true, override: await saveOverride(orgId, date, await readJson(req)) });
  } catch (error) {
    if (error instanceof HttpError) {
      sendJson(res, error.status, { error: error.message });
      return;
    }
    console.error('Date override API error:', error);
    sendJson(res, 500, { error: 'Something went wrong.' });
  }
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
