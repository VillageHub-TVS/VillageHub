import { mountSidebar } from './sidebar.js';
import {
  appendScheduleRows, defaultTimezone, formatDate, formatTimezone,
  getDayHours, getDayPlan, getScheduleDays, loadSchedule, parseLocation, scheduleTableStyles,
} from './calendar-schedule.js';

const organizationLoaded = mountSidebar();

const calendarUrl = '/calendar';
const arrow = '<span aria-hidden="true"> →</span>';
const content = document.querySelector('#page-content');
content.innerHTML = `
  <div class="overview-header"><span>Partner workspace / Overview</span><span id="overview-date"></span></div>
  <h1>Your community, connected.</h1>
  <p class="overview-intro">Manage your hours, locations, and community connections in one place.</p>
  <div class="overview-grid">
    <div class="overview-stack">
      <section class="overview-card overview-today" aria-labelledby="today-title">
        <div class="overview-card-top">
          <h2 id="today-title">Today at a glance</h2>
          <span id="today-status" class="overview-status" hidden></span>
        </div>
        <p id="today-hours" aria-live="polite">Loading hours…</p>
        <p id="today-date"></p>
        <p id="today-location" hidden></p>
        <a class="overview-button" href="${calendarUrl}">Manage today’s schedule${arrow}</a>
      </section>
      <section class="overview-card">
        <div class="overview-card-top">
          <h2 id="coming-up-title">Coming up</h2>
          <a href="${calendarUrl}">View calendar${arrow}</a>
        </div>
        <table class="schedule-table" aria-labelledby="coming-up-title">
          <thead><tr><th scope="col">Date</th><th scope="col">Operating hours</th><th scope="col">Location</th></tr></thead>
          <tbody></tbody>
        </table>
        <p class="schedule-timezone"></p>
      </section>
    </div>
    <div class="overview-stack">
      <section class="overview-card">
        <h2>Hours &amp; locations</h2>
        <p class="overview-muted">Keep your community informed about where and when you’re open.</p>
        <a class="overview-button" href="${calendarUrl}">Open calendar${arrow}</a>
      </section>
      <section class="overview-card overview-inbox">
        <h2>Your community inbox</h2>
        <p id="overview-org-email"></p>
        <p class="overview-muted">Go to your inbox to view and reply to messages.</p>
        <a class="overview-button" href="/inbox">Go to inbox${arrow}</a>
      </section>
      <section class="overview-card">
        <h2 id="overview-org-name">Loading…</h2>
        <p class="overview-type" id="overview-org-category"></p>
        <a href="/organization-detail">View organization details${arrow}</a>
      </section>
    </div>
  </div>
`;

const style = document.createElement('style');
style.textContent = `
  ${scheduleTableStyles}
  body[data-page="overview"] { --overview-sidebar: clamp(176px, 16vw, 230px); }
  body[data-page="overview"] .sidebar { width: var(--overview-sidebar); padding: 20px; }
  body[data-page="overview"] .page-content {
    margin-left: var(--overview-sidebar); padding: clamp(24px, 2.8vw, 44px);
    background: #f6f7ef; color: #143e35; font-size: 13px;
  }
  .overview-header, .overview-card-top { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
  .overview-header { margin-bottom: 26px; color: #526961; font-size: 11px; }
  body[data-page="overview"] h1 { color: inherit; font-size: clamp(28px, 2.5vw, 38px); line-height: 1.15; }
  .overview-intro { color: #526961; margin: 8px 0 23px; }
  .overview-grid { display: grid; grid-template-columns: minmax(0, 2.13fr) minmax(0, 1fr); gap: 20px; }
  .overview-stack { display: grid; align-content: start; gap: 20px; min-width: 0; }
  .overview-card { padding: 20px; border-radius: 14px; background: #fff; overflow-wrap: anywhere; }
  .overview-card h2 { margin: 0; font-size: 16px; line-height: 1.25; }
  .overview-card p { line-height: 1.45; }
  .overview-card a { color: #005f50; font-size: 12px; font-weight: 650; text-decoration: none; }
  .overview-card a:hover { text-decoration: underline; }
  .overview-card-top { margin-bottom: 15px; }
  .overview-card .overview-button {
    display: block; padding: 11px 14px; border: 1px solid #d8e3db; border-radius: 8px;
    background: #fff; text-align: center;
  }
  .overview-today { padding: 23px; background: #005d4e; color: #fff; }
  .overview-today h2, .overview-status { font-size: 10px; font-weight: 750; text-transform: uppercase; }
  .overview-status { padding: 6px 8px; border-radius: 5px; background: #f4e58b; color: #15483d; }
  #today-hours { margin: 18px 0 14px; font-size: clamp(25px, 2.55vw, 38px); font-weight: 650; line-height: 1.2; }
  #today-location { white-space: pre-line; }
  .overview-today .overview-button { margin-top: 15px; }
  .overview-muted { color: #526961; }
  .overview-type { color: #005f50; }
  .overview-inbox { background: #e3eee6; }
  .overview-inbox .overview-button { background: #005d4e; border-color: #005d4e; color: #fff; }
  .overview-card .schedule-table tbody th, .overview-card .schedule-table td { padding-block: 16px; }
  .overview-card .schedule-timezone { font-size: 11px; }
  @media (max-width: 860px) { .overview-grid { grid-template-columns: 1fr; } }
  @media (max-width: 600px) {
    body[data-page="overview"] .sidebar { position: static; width: auto; padding: 14px 18px; }
    body[data-page="overview"] .organization-card { display: none; }
    body[data-page="overview"] .sidebar-footer { display: flex; flex-wrap: wrap; margin-top: 10px; }
    body[data-page="overview"] .navigation { display: flex; flex-wrap: wrap; margin-top: 8px; }
    body[data-page="overview"] .page-content { margin-left: 0; }
    .overview-header { flex-wrap: wrap; margin-bottom: 18px; }
  }
`;
document.head.append(style);

function renderSchedule(schedule, pendingLabel) {
  const timezone = schedule?.timezone ?? defaultTimezone;
  const [today, ...upcoming] = getScheduleDays(timezone);
  const dateLabel = formatDate(today, true);
  content.querySelector('#overview-date').textContent = dateLabel;
  content.querySelector('#today-date').textContent = dateLabel;
  const hours = getDayHours(schedule, today);
  content.querySelector('#today-hours').textContent = pendingLabel ?? hours.label;
  const status = content.querySelector('#today-status');
  status.textContent = hours.status;
  status.hidden = Boolean(pendingLabel) || hours.label === hours.status;
  const plan = getDayPlan(schedule, today);
  const location = content.querySelector('#today-location');
  location.textContent = plan.open ? (parseLocation(plan.location)?.lines.join('\n') ?? 'Location unavailable') : '';
  location.hidden = !plan.open;
  appendScheduleRows(content.querySelector('tbody'), upcoming.slice(0, 2), schedule, pendingLabel);
  const timezoneLabel = formatTimezone(timezone);
  content.querySelector('.schedule-timezone').textContent = timezoneLabel;
  document.querySelector('#sidebar-timezone').textContent = timezoneLabel;
}

function renderOrganization(organization) {
  content.querySelector('#overview-org-name').textContent = organization?.name ?? 'Organization unavailable';
  content.querySelector('#overview-org-category').textContent = organization?.category ?? '';
  content.querySelector('#overview-org-email').textContent = organization?.email ?? '';
}

organizationLoaded.then(renderOrganization);
renderSchedule(null, 'Loading hours…');
loadSchedule().then(
  (schedule) => renderSchedule(schedule),
  () => renderSchedule(null, 'Hours unavailable'),
);
