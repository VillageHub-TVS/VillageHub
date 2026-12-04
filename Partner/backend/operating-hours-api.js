// Partner/backend/operating-hours-api.js
// Server-side only. Do NOT add this file to the `scripts` allowlist in app.js,
// or the browser could download it.
//
// Endpoints, for the signed-in organization (taken from the session cookie):
//   GET    /api/operating-hours   -> { configured, timezone, days, location, overrides }
//   PUT    /api/operating-hours   -> saves { timezone, days }, returns { ok: true }
//   PUT    /api/date-override?date=2026-11-19 -> saves one date's change
//          { is_closed, opens_at, closes_at, location, note }, returns { ok: true, override }
//   DELETE /api/date-override?date=2026-11-19 -> removes it (the weekly schedule applies again)

import { HttpError, allowMethods, assertSameOrigin, readJson, sendApiError, sendJson } from './http.js';
import { SupabaseError } from './supabase.js';

const MAX_RANGES_PER_DAY = 3;
const TIME_PATTERN = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const MAX_LOCATION_LENGTH = 300;
const MAX_NOTE_LENGTH = 500;
const OVERRIDE_COLUMNS = 'override_date,is_closed,opens_at,closes_at,location,note';
const PG_INVALID_PARAMETER = '22023';
const PG_NO_DATA_FOUND = 'P0002';
const PG_FOREIGN_KEY_VIOLATION = '23503';
const SIGNED_OUT = 'Please log in to continue.';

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
export function validatePayload(body) {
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

export function validateDate(value) {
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

export function validateOverride(body) {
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

/* --------------------------------- Handlers --------------------------------- */

export function createOperatingHoursApi({ db, sessions }) {
  function organizationIdFrom(req) {
    const session = sessions.read(req);
    if (!session) throw new HttpError(401, SIGNED_OUT);
    return session.organizationId;
  }

  // The location only decorates the schedule, so a failed read is logged and the hours are still returned.
  async function getLocation(orgId) {
    try {
      const [organization] = await db.request(`organizations?id=eq.${orgId}&select=location`);
      return organization?.location?.trim() || null;
    } catch (error) {
      console.error('Unable to load the organization location:', error.message);
      return null;
    }
  }

  async function getHours(orgId) {
    const [settings, rows, location, overrides] = await Promise.all([
      db.request(`organization_hours_settings?organization_id=eq.${orgId}&select=timezone`),
      db.request(
        `organization_weekly_hours?organization_id=eq.${orgId}` +
          '&select=day_of_week,opens_at,closes_at&order=day_of_week.asc,opens_at.asc'
      ),
      getLocation(orgId),
      db.request(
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
    try {
      await db.rpc('save_weekly_hours', { p_org: orgId, p_timezone: timezone, p_days: days });
    } catch (error) {
      if (error instanceof SupabaseError && error.code === PG_INVALID_PARAMETER) throw new HttpError(400, error.detail);
      // The session's organization was deleted after the cookie was issued.
      if (error instanceof SupabaseError && error.code === PG_NO_DATA_FOUND) throw new HttpError(401, SIGNED_OUT);
      throw error;
    }
  }

  // Update the date's row if there is one, otherwise add it.
  async function saveOverride(orgId, date, payload) {
    const values = validateOverride(payload);
    const filter = `organization_date_overrides?organization_id=eq.${orgId}&override_date=eq.${date}`;
    try {
      const updated = await db.request(`${filter}&select=${OVERRIDE_COLUMNS}`, {
        method: 'PATCH',
        body: { ...values, updated_at: new Date().toISOString() },
        prefer: 'return=representation',
      });
      if (updated?.length) return toOverride(updated[0]);

      const [created] = await db.request(`organization_date_overrides?select=${OVERRIDE_COLUMNS}`, {
        method: 'POST',
        body: { organization_id: orgId, override_date: date, ...values },
        prefer: 'return=representation',
      });
      return toOverride(created);
    } catch (error) {
      // The session's organization was deleted after the cookie was issued.
      if (error instanceof SupabaseError && error.code === PG_FOREIGN_KEY_VIOLATION) throw new HttpError(401, SIGNED_OUT);
      throw error;
    }
  }

  function deleteOverride(orgId, date) {
    return db.request(`organization_date_overrides?organization_id=eq.${orgId}&override_date=eq.${date}`, {
      method: 'DELETE',
    });
  }

  return {
    async handle(req, res) {
      try {
        allowMethods(req, ['GET', 'PUT']);
        const orgId = organizationIdFrom(req);

        if (req.method === 'GET') {
          sendJson(res, 200, await getHours(orgId));
          return;
        }

        assertSameOrigin(req);
        await saveHours(orgId, await readJson(req));
        sendJson(res, 200, { ok: true });
      } catch (error) {
        sendApiError(res, error, 'Operating hours API error');
      }
    },

    async handleDateOverride(req, res, url) {
      try {
        allowMethods(req, ['PUT', 'DELETE']);
        const orgId = organizationIdFrom(req);
        const date = validateDate(url.searchParams.get('date'));
        assertSameOrigin(req);

        if (req.method === 'DELETE') {
          await deleteOverride(orgId, date);
          sendJson(res, 200, { ok: true });
          return;
        }
        sendJson(res, 200, { ok: true, override: await saveOverride(orgId, date, await readJson(req)) });
      } catch (error) {
        sendApiError(res, error, 'Date override API error');
      }
    },
  };
}
