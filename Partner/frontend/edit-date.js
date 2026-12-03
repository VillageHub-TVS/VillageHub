import { mountSidebar, partnerPageUrl } from './sidebar.js';
import {
  defaultTimezone, formatDate, formatRanges, formatTime, formatTimezone, getDayPlan, getScheduleDays,
  isoDate, loadSchedule, org, parseLocation, schedulePanelStyles, workspacePageStyles,
} from './calendar-schedule.js';

mountSidebar();

const weekdayNames = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];

function pageUrl(path, params = {}) {
  const url = new URL(partnerPageUrl(path), window.location.origin);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  return `${url.pathname}${url.search}`;
}

function parseIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value ?? '')) return null;
  const date = new Date(`${value}T00:00:00Z`);
  return Number.isNaN(date.getTime()) || isoDate(date) !== value ? null : date;
}

const content = document.querySelector('#page-content');
content.innerHTML = `
  <div class="workspace-header">
    <span>Partner workspace / <a id="crumb-calendar" href="${partnerPageUrl('/calendar')}">Calendar</a> / Edit date</span>
    <span id="edit-today-label"></span>
  </div>
  <h1>Edit hours &amp; location</h1>
  <p class="workspace-intro">Change one date without changing your weekly schedule.</p>
  <div class="edit-layout">
    <form class="edit-card" id="edit-form" novalidate>
      <fieldset id="edit-fieldset" disabled>
        <legend class="visually-hidden">Hours and location for one date</legend>
        <div class="edit-card-top">
          <h2 id="edit-date-title">Loading…</h2>
          <span class="edit-badge" id="edit-badge"></span>
        </div>

        <div class="field">
          <label for="edit-date-input">Date</label>
          <input type="date" id="edit-date-input" name="date" required>
        </div>

        <div class="field" role="radiogroup" aria-labelledby="open-label">
          <span class="field-label" id="open-label">Are you open on this date?</span>
          <div class="choice-group">
            <label class="choice"><input type="radio" name="is_open" value="open"><span>Open</span></label>
            <label class="choice"><input type="radio" name="is_open" value="closed"><span>Closed</span></label>
          </div>
        </div>

        <div class="time-fields" id="time-fields">
          <div class="time-row">
            <div class="field">
              <label for="opens-at">Opens at</label>
              <input type="time" id="opens-at" name="opens_at" step="300" required aria-describedby="time-error">
            </div>
            <div class="field">
              <label for="closes-at">Closes at</label>
              <input type="time" id="closes-at" name="closes_at" step="300" required aria-describedby="time-error">
            </div>
          </div>
          <p class="field-error" id="time-error" hidden></p>
          <p class="field-hint" id="ranges-hint" hidden></p>
        </div>

        <div class="field" id="location-field">
          <label for="location-input">Location for this date</label>
          <input type="text" id="location-input" name="location" maxlength="300" autocomplete="street-address"
            aria-describedby="location-hint">
          <p class="field-hint" id="location-hint"></p>
        </div>

        <div class="field">
          <label for="note-input">Note <span class="optional">(optional)</span></label>
          <textarea id="note-input" name="note" rows="2" maxlength="500" placeholder="For example: Holiday hours"></textarea>
        </div>

        <p class="form-status" id="form-status" role="status" hidden></p>

        <div class="edit-actions">
          <button type="submit" class="calendar-button calendar-button-primary" id="save-button">Save changes</button>
          <a class="calendar-button" id="cancel-link" href="${partnerPageUrl('/calendar')}">Back to calendar</a>
          <button type="button" class="reset-button" id="reset-button" hidden>Use weekly schedule</button>
        </div>
      </fieldset>
    </form>

    <div class="calendar-side">
      <section class="calendar-panel calendar-selected" aria-labelledby="preview-label">
        <p class="selected-label" id="preview-label"></p>
        <p class="selected-hours" id="preview-hours"></p>
        <p class="selected-status" id="preview-status"></p>
        <p class="selected-caption" id="preview-caption">Designated location</p>
        <p class="selected-location" id="preview-location"></p>
        <p class="selected-note" id="preview-note" hidden></p>
        <p class="selected-meta" id="preview-meta"></p>
      </section>
      <section class="calendar-panel calendar-regular">
        <h2 id="usual-title">Your regular schedule</h2>
        <p class="regular-summary" id="usual-summary">Loading hours…</p>
        <a class="calendar-button" href="${partnerPageUrl('/weekly-operation-hours')}">Manage weekly hours</a>
      </section>
    </div>
  </div>
`;

const style = document.createElement('style');
style.textContent = `
  ${workspacePageStyles('edit-date')}
  ${schedulePanelStyles}
  .visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .edit-layout { display: grid; grid-template-columns: minmax(0, 2.6fr) minmax(220px, 1fr); gap: 20px; align-items: start; }
  .calendar-side { display: grid; gap: 20px; }
  .edit-card { padding: 22px 24px 24px; border-radius: 16px; background: #fff; }
  .edit-card fieldset { min-width: 0; margin: 0; padding: 0; border: 0; }
  .edit-card fieldset:disabled { opacity: 0.6; }
  .edit-card-top { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px 16px; margin-bottom: 22px; }
  .edit-card h2 { margin: 0; font-size: clamp(16px, 1.4vw, 20px); }
  .edit-badge {
    display: inline-flex; align-items: center; gap: 7px; padding: 6px 10px; border-radius: 999px;
    background: #eef1ea; color: #405c54; font-size: 11px; font-weight: 600;
  }
  .edit-badge.is-changed { background: #f7f0c9; color: #4d4317; }
  .edit-badge.is-changed::before { width: 7px; height: 7px; border-radius: 50%; background: #d9b93a; content: ''; }

  .field { display: grid; gap: 7px; max-width: 520px; margin-bottom: 20px; }
  .field label, .field-label { color: #405c54; font-size: 11px; font-weight: 600; }
  .optional { color: #7a8982; font-weight: 500; }
  .field input[type="date"], .field input[type="time"], .field input[type="text"], .field textarea {
    width: 100%; min-height: 42px; padding: 9px 12px; border: 1px solid #d8e3db; border-radius: 8px;
    background: #fbfcf9; color: #143e35; font: inherit; font-size: 14px;
  }
  .field textarea { resize: vertical; line-height: 1.45; }
  .field input:focus, .field textarea:focus { border-color: #265f51; outline: 2px solid rgba(38, 95, 81, 0.18); outline-offset: 0; }
  .field input[aria-invalid="true"] { border-color: #b3402f; }
  .field-hint { margin: 0; color: #6f7f78; font-size: 11px; line-height: 1.45; }
  .field-error { margin: -8px 0 16px; color: #a1372a; font-size: 11px; font-weight: 600; }
  #ranges-hint { margin: -8px 0 18px; }

  .choice-group { display: inline-flex; width: fit-content; padding: 3px; border-radius: 10px; background: #eef1ea; }
  .choice { position: relative; }
  .choice input { position: absolute; opacity: 0; inset: 0; margin: 0; cursor: pointer; }
  .choice span { display: block; min-width: 92px; padding: 9px 16px; border-radius: 8px; color: #405c54; font-weight: 600; text-align: center; }
  .choice input:checked + span { background: #265f51; color: #fff; }
  .choice input:focus-visible + span { outline: 2px solid #265f51; outline-offset: 2px; }
  .time-row { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; max-width: 520px; }
  .time-fields[hidden], .field[hidden] { display: none; }

  .form-status { max-width: 520px; margin: 0 0 18px; padding: 10px 12px; border-radius: 8px; background: #e6eee7; color: #1f5c4e; line-height: 1.45; }
  .form-status.is-error { background: #fbe9e6; color: #8a2c20; }
  .form-status a { color: inherit; font-weight: 650; }

  .edit-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 6px; }
  .edit-actions .calendar-button { width: auto; margin: 0; padding: 11px 22px; }
  .reset-button {
    margin-left: auto; padding: 10px 6px; border: 0; background: none; color: #9a3b2e;
    font: inherit; font-weight: 600; cursor: pointer;
  }
  .reset-button:hover { text-decoration: underline; }
  .reset-button:focus-visible { outline: 2px solid #9a3b2e; outline-offset: 2px; border-radius: 4px; }

  @media (max-width: 1000px) {
    .edit-layout { grid-template-columns: minmax(0, 1fr); }
    .calendar-side { grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); }
  }
  @media (max-width: 600px) {
    .edit-card { padding: 18px 16px 20px; }
    .reset-button { margin-left: 0; }
    .edit-actions .calendar-button { flex: 1 1 auto; }
  }
`;
document.head.append(style);

const $ = (selector) => content.querySelector(selector);
const form = $('#edit-form');
const fields = {
  date: $('#edit-date-input'),
  opens: $('#opens-at'),
  closes: $('#closes-at'),
  location: $('#location-input'),
  note: $('#note-input'),
};

const state = {
  schedule: null,
  today: getScheduleDays(defaultTimezone)[0],
  date: null,
  saving: false,
};
state.date = parseIsoDate(new URLSearchParams(window.location.search).get('date')) ?? state.today;

const isOpenChoice = () => form.elements.is_open.value === 'open';
const weeklyOnly = () => ({ ...state.schedule, overrides: [] });
const longDate = (date) => formatDate(date, true);
const shortLabel = (date) => new Intl.DateTimeFormat('en-US', {
  timeZone: 'UTC', weekday: 'long', month: 'short', day: 'numeric',
}).format(date);

function showStatus(message, { error = false, link = null } = {}) {
  const status = $('#form-status');
  status.hidden = !message;
  status.classList.toggle('is-error', error);
  status.textContent = message ?? '';
  if (link) {
    const anchor = document.createElement('a');
    anchor.href = link.href;
    anchor.textContent = link.label;
    status.append(' ', anchor);
  }
}

function timesAreValid() {
  if (!isOpenChoice()) return true;
  const { value: opens } = fields.opens;
  const { value: closes } = fields.closes;
  return Boolean(opens && closes && closes > opens);
}

function updateTimeError(show) {
  const error = $('#time-error');
  const invalid = show && !timesAreValid();
  error.hidden = !invalid;
  error.textContent = !fields.opens.value || !fields.closes.value
    ? 'Enter both an opening and a closing time.'
    : 'Closing time must be after opening time.';
  fields.opens.setAttribute('aria-invalid', String(invalid));
  fields.closes.setAttribute('aria-invalid', String(invalid));
}

// Puts the saved values for the chosen date (or its usual weekly hours) into the form.
function fillForm() {
  const { date, schedule } = state;
  const plan = getDayPlan(schedule, date);
  const usual = getDayPlan(weeklyOnly(), date);
  const { override } = plan;

  fields.date.value = isoDate(date);
  $('#edit-date-title').textContent = longDate(date);
  const badge = $('#edit-badge');
  badge.textContent = override ? 'Changed for this date' : 'Following weekly schedule';
  badge.classList.toggle('is-changed', Boolean(override));
  $('#reset-button').hidden = !override;

  const open = override ? !override.is_closed : usual.open;
  form.elements.is_open.value = open ? 'open' : 'closed';
  const firstRange = (override && !override.is_closed ? plan.ranges[0] : usual.ranges[0]) ?? null;
  fields.opens.value = firstRange?.opens_at ?? '09:00';
  fields.closes.value = firstRange?.closes_at ?? '17:00';
  fields.location.value = override?.location ?? '';
  fields.note.value = override?.note ?? '';

  const rangesHint = $('#ranges-hint');
  rangesHint.hidden = Boolean(override) || usual.ranges.length < 2;
  rangesHint.textContent = `Your weekly hours for ${weekdayNames[date.getUTCDay()]} are ${formatRanges(usual.ranges)}. `
    + 'A single date can have one opening and closing time.';

  const usualLocation = schedule?.location;
  fields.location.placeholder = usualLocation ? 'Same as your usual location' : '123 Main St, City, CA 94000';
  $('#location-hint').textContent = usualLocation
    ? `Leave blank to use your usual location: ${usualLocation}`
    : 'You don’t have a usual location yet, so add one for this date.';

  const backHref = pageUrl('/calendar', { date: isoDate(date) });
  $('#cancel-link').href = backHref;
  $('#crumb-calendar').href = backHref;

  updateTimeError(false);
  renderUsual();
  renderPreview();
}

function renderPreview() {
  const { date, schedule } = state;
  const open = isOpenChoice();
  $('#preview-label').textContent = `${date.getTime() === state.today.getTime() ? 'Today · ' : ''}${shortLabel(date)}`;
  $('#time-fields').hidden = !open;
  $('#location-field').hidden = !open;

  const validTimes = timesAreValid();
  $('#preview-hours').textContent = !open ? 'Closed'
    : validTimes ? `${formatTime(fields.opens.value)} – ${formatTime(fields.closes.value)}` : '—';
  $('#preview-status').textContent = open ? 'Open on this date' : 'Closed on this date';

  const location = parseLocation(fields.location.value.trim() || schedule?.location);
  $('#preview-caption').hidden = !open;
  const locationLine = $('#preview-location');
  locationLine.hidden = !open;
  locationLine.textContent = location ? location.lines.join('\n') : 'Location not set';

  const note = fields.note.value.trim();
  $('#preview-note').hidden = !note;
  $('#preview-note').textContent = note;

  const timezone = schedule?.timezone ?? defaultTimezone;
  const zoneName = timezone === defaultTimezone ? 'Pacific Time' : timezone.replaceAll('_', ' ');
  $('#preview-meta').textContent = `${zoneName} · Preview of this date`;
}

function renderUsual() {
  const { date, schedule } = state;
  const usual = getDayPlan(weeklyOnly(), date);
  $('#usual-title').textContent = `Usually on ${weekdayNames[date.getUTCDay()]}`;
  const hours = !usual.configured ? 'Weekly hours not set yet' : usual.open ? formatRanges(usual.ranges) : 'Closed';
  const place = usual.open ? parseLocation(schedule?.location) : null;
  $('#usual-summary').textContent = place ? `${hours}\n${place.lines.join('\n')}` : hours;
}

function setDate(date) {
  state.date = date;
  const url = new URL(window.location.href);
  url.searchParams.set('date', isoDate(date));
  window.history.replaceState(null, '', url);
  showStatus(null);
  fillForm();
}

function setBusy(busy) {
  state.saving = busy;
  $('#edit-fieldset').disabled = busy;
  $('#save-button').textContent = busy ? 'Saving…' : 'Save changes';
}

async function request(method, body) {
  const params = new URLSearchParams({ org, date: isoDate(state.date) });
  const response = await fetch(`/api/date-override?${params}`, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error ?? 'Something went wrong. Please try again.');
  return data;
}

function storeOverride(dateKey, override) {
  const others = (state.schedule.overrides ?? []).filter((item) => item.date !== dateKey);
  state.schedule.overrides = override ? [...others, override] : others;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (state.saving || !state.schedule) return;
  if (!timesAreValid()) {
    updateTimeError(true);
    fields.opens.focus();
    return;
  }

  const open = isOpenChoice();
  const dateKey = isoDate(state.date);
  setBusy(true);
  showStatus(null);
  try {
    const { override } = await request('PUT', {
      is_closed: !open,
      opens_at: open ? fields.opens.value : null,
      closes_at: open ? fields.closes.value : null,
      location: open ? fields.location.value : '',
      note: fields.note.value,
    });
    storeOverride(dateKey, override);
    setBusy(false);
    fillForm();
    showStatus(`Saved. ${shortLabel(state.date)} now shows these hours.`, {
      link: { href: pageUrl('/calendar', { date: dateKey }), label: 'View on calendar' },
    });
  } catch (error) {
    setBusy(false);
    showStatus(error.message, { error: true });
  }
});

$('#reset-button').addEventListener('click', async () => {
  if (state.saving) return;
  const label = shortLabel(state.date);
  if (!window.confirm(`Remove the change for ${label}? It will follow your weekly schedule again.`)) return;
  const dateKey = isoDate(state.date);
  setBusy(true);
  showStatus(null);
  try {
    await request('DELETE');
    storeOverride(dateKey, null);
    setBusy(false);
    fillForm();
    showStatus(`${label} follows your weekly schedule again.`, {
      link: { href: pageUrl('/calendar', { date: dateKey }), label: 'View on calendar' },
    });
  } catch (error) {
    setBusy(false);
    showStatus(error.message, { error: true });
  }
});

fields.date.addEventListener('change', () => {
  const date = parseIsoDate(fields.date.value);
  if (date) setDate(date);
});
form.addEventListener('change', (event) => {
  if (event.target.name === 'is_open') { updateTimeError(false); renderPreview(); }
  if (event.target === fields.opens || event.target === fields.closes) updateTimeError(true);
});
form.addEventListener('input', (event) => {
  if (event.target !== fields.date) renderPreview();
});

$('#edit-today-label').textContent = longDate(state.today);
$('#edit-date-title').textContent = longDate(state.date);
$('#preview-label').textContent = shortLabel(state.date);
$('#preview-hours').textContent = 'Loading hours…';

loadSchedule().then(
  (schedule) => {
    state.schedule = { ...schedule, overrides: schedule.overrides ?? [] };
    const timezone = schedule.timezone ?? defaultTimezone;
    state.today = getScheduleDays(timezone)[0];
    $('#edit-today-label').textContent = longDate(state.today);
    const sidebarTimezone = document.querySelector('#sidebar-timezone');
    if (sidebarTimezone) sidebarTimezone.textContent = formatTimezone(timezone);
    $('#edit-fieldset').disabled = false;
    fillForm();
  },
  () => {
    $('#preview-hours').textContent = 'Hours unavailable';
    $('#usual-summary').textContent = 'Hours unavailable';
    showStatus('Your hours couldn’t be loaded, so this date can’t be edited right now. Refresh the page to try again.', { error: true });
  },
);
