import { mountSidebar, partnerPageUrl } from './sidebar.js';
import {
  defaultTimezone, formatDate, formatTimezone, getDayHours, getDayPlan, getScheduleDays, isoDate,
  loadSchedule, org, parseLocation, schedulePanelStyles, workspacePageStyles,
} from './calendar-schedule.js';

mountSidebar();

const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const shortWeekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const content = document.querySelector('#page-content');
content.innerHTML = `
  <div class="workspace-header">
    <span>Partner workspace / Calendar</span><span id="calendar-today-label"></span>
  </div>
  <h1>Calendar</h1>
  <p class="workspace-intro">Select a date to see where and when you’re open.</p>
  <div class="calendar-layout">
    <section class="calendar-card" aria-labelledby="calendar-month">
      <div class="calendar-card-top">
        <h2 id="calendar-month" aria-live="polite"></h2>
        <div class="calendar-nav">
          <button type="button" class="calendar-nav-arrow" data-step="-1" aria-label="Previous month">‹</button>
          <button type="button" class="calendar-nav-today" data-step="0">Today</button>
          <button type="button" class="calendar-nav-arrow" data-step="1" aria-label="Next month">›</button>
        </div>
      </div>
      <div class="calendar-weekdays" aria-hidden="true">
        ${weekdays.map((day, i) => `<span><span class="long">${day}</span><span class="short">${shortWeekdays[i]}</span></span>`).join('')}
      </div>
      <div class="calendar-grid" role="group" aria-labelledby="calendar-month"></div>
      <div class="calendar-legend">
        <span><span class="legend-dot" aria-hidden="true"></span>Open day</span>
        <span>No hours · Closed</span>
        <span><span class="legend-changed" aria-hidden="true"></span>Changed date</span>
        <span class="calendar-timezone"></span>
      </div>
    </section>
    <div class="calendar-side">
      <section class="calendar-panel calendar-selected" aria-live="polite">
        <p class="selected-label" id="selected-label"></p>
        <p class="selected-hours" id="selected-hours"></p>
        <p class="selected-status" id="selected-status"></p>
        <p class="selected-caption">Designated location</p>
        <p class="selected-location" id="selected-location"></p>
        <p class="selected-note" id="selected-note" hidden></p>
        <p class="selected-meta" id="selected-meta"></p>
        <a class="calendar-button calendar-button-primary" id="selected-edit" href="${partnerPageUrl('/edit-date')}">Edit hours &amp; location</a>
      </section>
      <section class="calendar-panel calendar-regular">
        <h2>Your regular schedule</h2>
        <p class="regular-summary" id="regular-summary">Loading hours…</p>
        <a class="calendar-button" href="/set-operating-hours?${new URLSearchParams({ org })}">Manage weekly hours</a>
      </section>
    </div>
  </div>
`;

const style = document.createElement('style');
style.textContent = `
  ${workspacePageStyles('calendar')}
  ${schedulePanelStyles}

  .calendar-layout { display: grid; grid-template-columns: minmax(0, 2.6fr) minmax(220px, 1fr); gap: 20px; align-items: start; }
  .calendar-card { border-radius: 16px; background: #fff; }
  .calendar-card { padding: 18px 16px 16px; }
  .calendar-card-top { display: flex; justify-content: space-between; align-items: center; gap: 12px; margin: 0 0 16px; }
  .calendar-card h2 { margin: 0; font-size: clamp(16px, 1.4vw, 20px); }
  .calendar-nav { display: flex; align-items: center; gap: 4px; }
  .calendar-nav button {
    min-width: 30px; min-height: 30px; padding: 0 10px; border: 0; border-radius: 8px;
    background: none; color: #1f5c4e; font: inherit; font-weight: 600; cursor: pointer;
  }
  .calendar-nav .calendar-nav-arrow { font-size: 16px; }
  .calendar-nav button:hover { background: #eef3ee; }

  .calendar-weekdays, .calendar-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 5px; }
  .calendar-weekdays { margin-bottom: 8px; color: #405c54; font-size: 10px; font-weight: 600; text-align: center; }
  .calendar-weekdays .short { display: none; }

  .calendar-day {
    display: flex; min-width: 0; min-height: clamp(64px, 7vw, 92px); flex-direction: column; align-items: flex-start; gap: 4px;
    padding: 9px 8px; border: 1px solid #e6e9e1; border-radius: 9px;
    background: #fff; color: #23332e; font: inherit; font-size: 11px; text-align: left; overflow: hidden;
  }
  button.calendar-day { cursor: pointer; }
  button.calendar-day:hover { border-color: #b9cfc2; }
  .calendar-day:focus-visible { outline: 2px solid #265f51; outline-offset: 2px; }
  .calendar-day.is-open { background: #f6f6ef; }
  .calendar-day.is-outside { color: #8a9790; }
  .day-number { font-size: 12px; font-weight: 500; }
  .day-hours { color: #1f6754; font-weight: 500; overflow-wrap: anywhere; white-space: pre-line; }
  .day-closed { color: #6f7f78; }
  .calendar-day.is-selected { border-color: #265f51; background: #265f51; color: #fff; }
  .calendar-day.is-selected .day-hours, .calendar-day.is-selected .day-closed { color: #fff; }
  .calendar-day.is-today:not(.is-selected) { border-color: #265f51; }

  .calendar-legend { display: flex; flex-wrap: wrap; gap: 8px 24px; margin-top: 16px; color: #526961; font-size: 11px; }
  .calendar-legend > span { display: inline-flex; align-items: center; gap: 7px; }
  .legend-dot { width: 8px; height: 8px; border-radius: 50%; background: #5d6d66; }

  .calendar-side { display: grid; gap: 20px; }
  .day-place { color: #6f7f78; overflow-wrap: anywhere; }
  .calendar-day.is-selected .day-place { color: #d6e6dd; }
  .calendar-day { position: relative; }
  .calendar-day.is-changed::after, .legend-changed {
    width: 7px; height: 7px; border-radius: 50%; background: #d9b93a; content: '';
  }
  .calendar-day.is-changed::after { position: absolute; top: 9px; right: 8px; }
  .legend-changed { display: inline-block; }

  @media (max-width: 1000px) {
    .calendar-layout { grid-template-columns: minmax(0, 1fr); }
    .calendar-side { grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); }
  }
  @media (max-width: 760px) {
    .calendar-weekdays .long { display: none; }
    .calendar-weekdays .short { display: inline; }
    .calendar-day { padding: 6px 5px; font-size: 9.5px; }
  }
  @media (max-width: 600px) {
    .calendar-card { padding: 14px 10px; }
    .calendar-weekdays, .calendar-grid { gap: 3px; }
    .day-hours, .day-place { display: none; }
    .calendar-day.is-open .day-number::after { content: ' •'; color: #1f6754; }
    .calendar-day.is-selected .day-number::after { color: #fff; }
  }
`;
document.head.append(style);

const state = {
  schedule: null,
  pendingLabel: 'Loading hours…',
  today: getScheduleDays(defaultTimezone)[0],
  selected: null,
  viewYear: 0,
  viewMonth: 0,
};
// The edit page links back with ?date=YYYY-MM-DD so the changed date stays selected.
const requestedDate = new URLSearchParams(window.location.search).get('date');
const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(requestedDate ?? '') ? new Date(`${requestedDate}T00:00:00Z`) : null;
state.selected = parsedDate && !Number.isNaN(parsedDate.getTime()) ? parsedDate : state.today;
state.viewYear = state.selected.getUTCFullYear();
state.viewMonth = state.selected.getUTCMonth();

const utcDate = (year, month, day) => new Date(Date.UTC(year, month, day));
const sameDay = (a, b) => a.getTime() === b.getTime();

function shortTime(time) {
  const [hour, minute] = time.split(':').map(Number);
  const suffix = hour < 12 ? 'am' : 'pm';
  return `${hour % 12 || 12}${minute ? `:${String(minute).padStart(2, '0')}` : ''} ${suffix}`;
}

// Compact hours for a grid cell: { open, text, city, changed }.
function cellHours(date) {
  if (state.pendingLabel) return { open: false, text: '', city: null, changed: false };
  const plan = getDayPlan(state.schedule, date);
  const changed = Boolean(plan.override);
  if (!plan.configured) return { open: false, text: 'No hours', city: null, changed };
  if (!plan.open) return { open: false, text: 'Closed', city: null, changed };
  return {
    open: true,
    text: plan.ranges.map(({ opens_at, closes_at }) => `${shortTime(opens_at)}–${shortTime(closes_at)}`).join('\n'),
    city: parseLocation(plan.location)?.city ?? null,
    changed,
  };
}

function renderGrid() {
  const { viewYear, viewMonth } = state;
  const first = utcDate(viewYear, viewMonth, 1);
  const daysInMonth = utcDate(viewYear, viewMonth + 1, 0).getUTCDate();
  const leading = first.getUTCDay();
  const totalCells = Math.ceil((leading + daysInMonth) / 7) * 7;

  content.querySelector('#calendar-month').textContent = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC', month: 'long', year: 'numeric',
  }).format(first);

  const selectedInView = state.selected.getUTCFullYear() === viewYear && state.selected.getUTCMonth() === viewMonth;
  const grid = content.querySelector('.calendar-grid');
  grid.replaceChildren();

  for (let i = 0; i < totalCells; i += 1) {
    const date = utcDate(viewYear, viewMonth, i - leading + 1);
    const inMonth = date.getUTCMonth() === viewMonth;

    if (!inMonth) {
      const cell = document.createElement('div');
      cell.className = 'calendar-day is-outside';
      cell.setAttribute('aria-hidden', 'true');
      cell.innerHTML = `<span class="day-number">${date.getUTCDate()}</span>`;
      grid.append(cell);
      continue;
    }

    const hours = cellHours(date);
    const isSelected = sameDay(date, state.selected);
    const isToday = sameDay(date, state.today);
    const cell = document.createElement('button');
    cell.type = 'button';
    cell.dataset.date = isoDate(date);
    cell.className = [
      'calendar-day', hours.open && 'is-open', isSelected && 'is-selected', isToday && 'is-today',
      hours.changed && 'is-changed',
    ].filter(Boolean).join(' ');
    cell.setAttribute('aria-pressed', String(isSelected));
    if (isToday) cell.setAttribute('aria-current', 'date');
    const labelParts = [formatDate(date, true), isToday && 'today', hours.text.replaceAll('\n', ', '), hours.city, hours.changed && 'changed for this date'];
    cell.setAttribute('aria-label', labelParts.filter(Boolean).join(', '));
    // Roving tabindex: one tab stop for the whole grid, arrows move within it.
    cell.tabIndex = (selectedInView ? isSelected : date.getUTCDate() === 1) ? 0 : -1;

    const number = document.createElement('span');
    number.className = 'day-number';
    number.textContent = date.getUTCDate();
    cell.append(number);
    if (hours.text) {
      const label = document.createElement('span');
      label.className = hours.open ? 'day-hours' : 'day-closed';
      label.textContent = hours.text;
      cell.append(label);
    }
    if (hours.city) {
      const place = document.createElement('span');
      place.className = 'day-place';
      place.textContent = hours.city;
      cell.append(place);
    }
    grid.append(cell);
  }
}

function renderSelected() {
  const date = state.selected;
  const isToday = sameDay(date, state.today);
  const label = new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC', weekday: 'long', month: 'short', day: 'numeric',
  }).format(date);
  content.querySelector('#selected-label').textContent = isToday ? `Today · ${label}` : label;

  const hours = getDayHours(state.schedule, date);
  content.querySelector('#selected-hours').textContent = state.pendingLabel ?? hours.label;
  const open = !state.pendingLabel && hours.status === 'Open today';
  content.querySelector('#selected-status').textContent = state.pendingLabel ? ''
    : open ? 'Open on this date'
    : state.schedule?.configured ? 'Closed on this date' : 'Weekly hours not set yet';

  const plan = getDayPlan(state.schedule, date);
  const location = parseLocation(plan.location);
  content.querySelector('#selected-location').textContent = state.pendingLabel ? '…'
    : location ? location.lines.join('\n') : 'Location not set';

  const note = content.querySelector('#selected-note');
  note.textContent = plan.note ?? '';
  note.hidden = !plan.note;

  const timezone = state.schedule?.timezone ?? defaultTimezone;
  const zoneName = timezone === defaultTimezone ? 'Pacific Time' : timezone.replaceAll('_', ' ');
  content.querySelector('#selected-meta').textContent = `${zoneName} · ${plan.override ? 'Changed for this date' : 'Weekly schedule'}`;

  const editUrl = new URL(partnerPageUrl('/edit-date'), window.location.origin);
  editUrl.searchParams.set('date', isoDate(date));
  content.querySelector('#selected-edit').href = `${editUrl.pathname}${editUrl.search}`;
}

// "Mon–Fri · 9:00 am – 5:00 pm" lines, grouping consecutive days (Monday first) with the same hours.
function renderRegularSchedule() {
  const summary = content.querySelector('#regular-summary');
  if (state.pendingLabel) { summary.textContent = state.pendingLabel; return; }
  if (!state.schedule?.configured) { summary.textContent = 'Weekly hours not set yet.'; return; }

  const order = [1, 2, 3, 4, 5, 6, 0];
  const weekly = { ...state.schedule, overrides: [] }; // the usual week, ignoring one-off date changes
  const groups = [];
  for (const dow of order) {
    const hours = getDayHours(weekly, utcDate(2023, 0, 1 + dow)).label; // Jan 1 2023 was a Sunday.
    const last = groups.at(-1);
    if (last?.hours === hours) last.end = dow;
    else groups.push({ start: dow, end: dow, hours });
  }

  const openGroups = groups.filter((g) => g.hours !== 'Closed');
  const closedGroups = groups.filter((g) => g.hours === 'Closed');
  const range = ({ start, end }) => (start === end ? shortWeekdays[start] : `${shortWeekdays[start]}–${shortWeekdays[end]}`);
  const lines = openGroups.map((g) => `${range(g)} · ${g.hours}`);
  if (closedGroups.length) lines.push(`${closedGroups.map(range).join(', ')} closed`);
  summary.textContent = lines.join('\n');
}

function render() {
  const timezone = state.schedule?.timezone ?? defaultTimezone;
  content.querySelector('#calendar-today-label').textContent = formatDate(state.today, true);
  content.querySelector('.calendar-timezone').textContent = formatTimezone(timezone);
  const sidebarTimezone = document.querySelector('#sidebar-timezone');
  if (sidebarTimezone) sidebarTimezone.textContent = formatTimezone(timezone);
  renderGrid();
  renderSelected();
  renderRegularSchedule();
}

function select(date, { focus = false } = {}) {
  state.selected = date;
  state.viewYear = date.getUTCFullYear();
  state.viewMonth = date.getUTCMonth();
  render();
  if (focus) content.querySelector(`.calendar-day[data-date="${isoDate(date)}"]`)?.focus();
}

content.querySelector('.calendar-nav').addEventListener('click', (event) => {
  const step = event.target.closest('button')?.dataset.step;
  if (step === undefined) return;
  if (step === '0') { select(state.today); return; }
  const month = utcDate(state.viewYear, state.viewMonth + Number(step), 1);
  state.viewYear = month.getUTCFullYear();
  state.viewMonth = month.getUTCMonth();
  renderGrid();
});

const grid = content.querySelector('.calendar-grid');
grid.addEventListener('click', (event) => {
  const cell = event.target.closest('button.calendar-day');
  if (cell) select(new Date(`${cell.dataset.date}T00:00:00Z`));
});
grid.addEventListener('keydown', (event) => {
  const cell = event.target.closest('button.calendar-day');
  const offset = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
  if (!cell || offset === undefined) return;
  event.preventDefault();
  const current = new Date(`${cell.dataset.date}T00:00:00Z`);
  select(utcDate(current.getUTCFullYear(), current.getUTCMonth(), current.getUTCDate() + offset), { focus: true });
});

render();
loadSchedule().then(
  (schedule) => {
    state.schedule = schedule;
    state.pendingLabel = null;
    state.today = getScheduleDays(schedule.timezone ?? defaultTimezone)[0];
    render();
  },
  () => {
    state.pendingLabel = 'Hours unavailable';
    render();
  },
);
