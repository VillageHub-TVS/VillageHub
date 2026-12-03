export const defaultTimezone = 'America/Los_Angeles';

const org = new URLSearchParams(window.location.search).get('org') || '1';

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

function formatTime(time) {
  const [hour, minute] = time.split(':').map(Number);
  return `${hour % 12 || 12}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`;
}

export function getDayHours(schedule, date) {
  if (!schedule?.configured) return { label: 'Hours not set', status: 'Hours not set' };

  const day = schedule.days.find(({ day_of_week }) => day_of_week === date.getUTCDay());
  if (!day?.is_open) return { label: 'Closed', status: 'Closed today' };

  return {
    label: day.ranges.map(({ opens_at, closes_at }) =>
      `${formatTime(opens_at)} – ${formatTime(closes_at)}`).join(', '),
    status: 'Open today',
  };
}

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
    location.textContent = '—';
    location.setAttribute('aria-label', 'Location unavailable');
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
