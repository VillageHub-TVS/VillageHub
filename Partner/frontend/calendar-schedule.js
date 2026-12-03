export const defaultTimezone = 'America/Los_Angeles';

export const org = new URLSearchParams(window.location.search).get('org') || '1';

export function getScheduleDays(timezone) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone, year: 'numeric', month: 'numeric', day: 'numeric',
  }).formatToParts(new Date());
  const date = Object.fromEntries(parts.map(({ type, value }) => [type, Number(value)]));

  return Array.from({ length: 7 }, (_, offset) =>
    new Date(Date.UTC(date.year, date.month - 1, date.day + offset)));
}

export function formatDate(date, long = false) {
  return new Intl.DateTimeFormat('en-US', {
    timeZone: 'UTC',
    weekday: long ? 'long' : 'short',
    month: long ? 'long' : 'short',
    day: 'numeric',
    ...(long && { year: 'numeric' }),
  }).format(date);
}

export function formatTime(time) {
  const [hour, minute] = time.split(':').map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`;
}

export const isoDate = (date) => date.toISOString().slice(0, 10);

// Everything the pages need to know about one date. A change saved for that date
// (an "override") wins over the weekly schedule.
export function getDayPlan(schedule, date) {
  const defaultLocation = schedule?.location ?? null;
  const override = schedule?.overrides?.find((item) => item.date === isoDate(date));
  if (override) {
    return {
      configured: true,
      open: !override.is_closed,
      ranges: override.is_closed ? [] : [{ opens_at: override.opens_at, closes_at: override.closes_at }],
      location: override.location ?? defaultLocation,
      note: override.note,
      override,
    };
  }
  const day = schedule?.days?.find(({ day_of_week }) => day_of_week === date.getUTCDay());
  const open = Boolean(schedule?.configured && day?.is_open);
  return {
    configured: Boolean(schedule?.configured),
    open,
    ranges: open ? day.ranges : [],
    location: defaultLocation,
    note: null,
    override: null,
  };
}

export const formatRanges = (ranges) =>
  ranges.map(({ opens_at, closes_at }) => `${formatTime(opens_at)} – ${formatTime(closes_at)}`).join(', ');

export function getDayHours(schedule, date) {
  const plan = getDayPlan(schedule, date);
  if (!plan.configured) return { label: 'Hours not set', status: 'Hours not set' };
  if (!plan.open) return { label: 'Closed', status: 'Closed today' };
  return { label: formatRanges(plan.ranges), status: 'Open today' };
}

// Splits "Place, 123 Main St, City, CA 94702" into display lines and a short city name.
export function parseLocation(location) {
  if (!location) return null;
  const parts = location.split(',').map((part) => part.trim()).filter(Boolean);
  if (parts.length < 3) return { lines: [location], city: null };
  return { lines: [...parts.slice(0, -2), parts.slice(-2).join(', ')], city: parts.at(-2) };
}

// Shared look for the calendar-style workspace pages (sidebar width, page background).
export function workspacePageStyles(page) {
  const body = `body[data-page="${page}"]`;
  return `
  ${body} { --workspace-sidebar: clamp(176px, 16vw, 230px); }
  ${body} .sidebar { width: var(--workspace-sidebar); padding: 20px; }
  ${body} .page-content {
    margin-left: var(--workspace-sidebar); padding: clamp(24px, 2.8vw, 44px);
    background: #f6f7f1; color: #143e35; font-size: 13px;
  }
  ${body} h1 { color: inherit; font-size: clamp(28px, 2.5vw, 38px); line-height: 1.15; }
  .workspace-header { display: flex; justify-content: space-between; gap: 12px; margin-bottom: 26px; color: #526961; font-size: 11px; }
  .workspace-header a { color: inherit; text-decoration: none; }
  .workspace-header a:hover { color: #1f5c4e; text-decoration: underline; }
  .workspace-intro { margin: 8px 0 23px; color: #526961; }
  @media (max-width: 600px) {
    ${body} .sidebar { position: static; width: auto; padding: 14px 18px; }
    ${body} .organization-card { display: none; }
    ${body} .navigation { display: flex; flex-wrap: wrap; margin-top: 8px; }
    ${body} .sidebar-footer { display: flex; flex-wrap: wrap; margin-top: 10px; }
    ${body} .page-content { margin-left: 0; }
    .workspace-header { flex-wrap: wrap; margin-bottom: 18px; }
  }
`;
}

// Side panels and buttons shared by the Calendar and Edit date pages.
export const schedulePanelStyles = `
  .calendar-panel { padding: 22px 20px 20px; border-radius: 16px; background: #fff; overflow-wrap: anywhere; }
  .calendar-panel p { margin: 0; }
  .calendar-selected { background: #e6eee7; }
  .selected-label { color: #1f5c4e; font-size: 10px; font-weight: 750; letter-spacing: 0.02em; text-transform: uppercase; }
  .selected-hours { margin-top: 18px !important; font-size: clamp(20px, 1.9vw, 27px); font-weight: 650; line-height: 1.2; }
  .selected-status { margin-top: 18px !important; color: #1f6754; font-weight: 500; }
  .selected-caption { margin-top: 18px !important; color: #526961; font-size: 11px; }
  .selected-location { margin-top: 14px !important; line-height: 1.45; white-space: pre-line; }
  .selected-note { margin-top: 14px !important; padding: 9px 11px; border-radius: 8px; background: #f7f0c9; color: #4d4317; line-height: 1.45; }
  .selected-meta { margin-top: 16px !important; color: #6f7f78; font-size: 10px; }
  .calendar-regular h2 { margin: 0; font-size: 16px; }
  .regular-summary { margin-top: 16px !important; color: #526961; line-height: 1.6; white-space: pre-line; }
  .calendar-button {
    display: block; width: 100%; margin-top: 20px; padding: 12px 14px; border: 1px solid #d8e3db; border-radius: 8px;
    background: #fff; color: #1f5c4e; font: inherit; font-weight: 650; text-align: center; text-decoration: none; cursor: pointer;
  }
  .calendar-button:hover { background: #f3f7f3; }
  .calendar-button:focus-visible { outline: 2px solid #265f51; outline-offset: 2px; }
  .calendar-button-primary { border-color: #265f51; background: #265f51; color: #fff; }
  .calendar-button-primary:hover { background: #1d4c41; }
  .calendar-button:disabled { opacity: 0.55; cursor: not-allowed; }
`;

export async function loadSchedule() {
  const response = await fetch(`/api/operating-hours?${new URLSearchParams({ org })}`);
  if (!response.ok) throw new Error('Unable to load operating hours.');
  return response.json();
}

export function appendScheduleRows(body, dates, schedule, missingLabel) {
  body.replaceChildren();
  for (const date of dates) {
    const row = body.insertRow();
    const dateCell = document.createElement('th');
    dateCell.scope = 'row';
    dateCell.textContent = formatDate(date);
    row.append(dateCell);
    row.insertCell().textContent = missingLabel ?? getDayHours(schedule, date).label;
    const location = row.insertCell();
    location.className = 'schedule-location';
    const plan = getDayPlan(schedule, date);
    const place = !missingLabel && plan.open ? parseLocation(plan.location) : null;
    location.textContent = place ? (place.city ?? place.lines[0]) : '—';
    if (!place) location.setAttribute('aria-label', 'No location');
  }
}

export function formatTimezone(timezone) {
  return timezone === defaultTimezone ? 'Pacific Time · Los Angeles' : timezone.replaceAll('_', ' ');
}

export const scheduleTableStyles = `
  .schedule-table { width: 100%; border-spacing: 0; table-layout: fixed; text-align: left; }
  .schedule-table th, .schedule-table td { padding: 10px; overflow-wrap: anywhere; }
  .schedule-table thead th { background: #f6f7ef; color: #405c54; font-size: 0.8em; font-weight: 500; }
  .schedule-table thead th:first-child { border-radius: 6px 0 0 6px; }
  .schedule-table thead th:last-child { border-radius: 0 6px 6px 0; }
  .schedule-table tbody th { font-weight: 600; }
  .schedule-location { color: #526961; }
  .schedule-timezone { margin: 12px 0 0; color: #526961; }
`;
