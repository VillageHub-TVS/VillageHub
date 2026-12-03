import { mountSidebar, partnerPageUrl } from './sidebar.js';
import {
  appendScheduleRows, defaultTimezone, formatTimezone, getScheduleDays,
  loadSchedule, scheduleTableStyles,
} from './calendar-schedule.js';

mountSidebar();

const actions = document.createElement('div');
actions.className = 'calendar-actions';
actions.innerHTML = `
  <a href="${partnerPageUrl('/edit-date')}">Edit hours and location</a>
  <a href="${partnerPageUrl('/weekly-operation-hours')}">Manage weekly hours</a>
`;

const schedule = document.createElement('section');
schedule.className = 'calendar-schedule';
schedule.innerHTML = `
  <h2 id="calendar-schedule-title">Next seven days</h2>
  <table class="schedule-table" aria-labelledby="calendar-schedule-title">
    <thead><tr><th scope="col">Date</th><th scope="col">Operating hours</th><th scope="col">Location</th></tr></thead>
    <tbody></tbody>
  </table>
  <p class="schedule-timezone"></p>
`;

const actionStyles = document.createElement('style');
actionStyles.textContent = `
  ${scheduleTableStyles}
  .calendar-schedule {
    margin-top: 20px; padding: 20px; max-width: 840px; border-radius: 14px;
    background: #fff; color: #143e35; font-size: 13px;
  }
  .calendar-schedule h2 { margin: 0 0 15px; font-size: 16px; }
  .calendar-actions {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    margin-top: 20px;
  }
  .calendar-actions a {
    padding: 9px 12px;
    border: 1px solid #d5e0d8;
    border-radius: 6px;
    color: #126d5e;
    text-decoration: none;
  }
  .calendar-actions a:hover {
    background: #e5eee7;
  }
  @media (max-width: 600px) {
    body[data-page="calendar"] .sidebar { position: static; width: auto; }
    body[data-page="calendar"] .organization-card { display: none; }
    body[data-page="calendar"] .navigation { display: flex; flex-wrap: wrap; margin: 8px 0; }
    body[data-page="calendar"] .sidebar-footer { display: flex; flex-wrap: wrap; }
    body[data-page="calendar"] .page-content { margin-left: 0; }
  }
`;

document.head.append(actionStyles);
document.querySelector('#page-content')?.append(actions, schedule);

function renderSchedule(data, pendingLabel) {
  const timezone = data?.timezone ?? defaultTimezone;
  appendScheduleRows(schedule.querySelector('tbody'), getScheduleDays(timezone), data, pendingLabel);
  schedule.querySelector('.schedule-timezone').textContent = formatTimezone(timezone);
}

renderSchedule(null, 'Loading hours…');
loadSchedule().then(
  (data) => renderSchedule(data),
  () => renderSchedule(null, 'Hours unavailable'),
);
