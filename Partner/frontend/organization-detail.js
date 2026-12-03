import { mountSidebar } from './sidebar.js';

mountSidebar();

const sampleOrganization = {
  name: 'Community Support Network',
  category: 'Community organization',
  services: ['Food banks', 'Housing support', 'Resources'],
  about:
    'Our organization follows a new form of assistance for those who need it. Our methodology offers many resources such as food banks, housing support, and more. We are happy to welcome anyone who needs help at our numerous locations.',
  location: '12345 Whatever St., Richmond, CA 91234',
  phone_number: '+12345678910',
  email: 'helloparty@gmail.com',
  hours: ['Mon–Fri · 9:00 am – 5:00 pm', 'Sat–Sun closed'],
  timezone: 'Pacific Time · Los Angeles',
};

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);

const today = new Date().toLocaleDateString('en-US', {
  weekday: 'long',
  month: 'long',
  day: 'numeric',
  year: 'numeric',
});

const arrow = '<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8h10M9 4l4 4-4 4"/></svg>';

const styles = `
  .page-content:has(.org-page) { background: #f8f8f2; padding: 40px 32px; }
  .org-page { max-width: 1040px; color: #1e4035; }
  .org-topbar { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
  .org-breadcrumb, .org-date { margin: 0; color: #667871; font-size: 12px; }
  .org-page .org-title { margin: 26px 0 0; color: #1e4035; font-size: 34px; font-weight: 600; letter-spacing: -0.01em; }
  .org-subtitle { margin: 6px 0 0; color: #6b7c75; font-size: 14px; }
  .org-notice { margin: 16px 0 0; color: #52665d; font-size: 13px; }
  .org-layout {
    display: grid; grid-template-columns: minmax(0, 2.13fr) minmax(0, 1fr);
    align-items: start; gap: 22px; margin-top: 26px;
  }
  .org-column { display: grid; gap: 22px; }
  .org-card { padding: 26px 22px; border-radius: 14px; background: #fff; }
  .org-card.tinted { background: #e2ebe2; }
  .org-card h2 { margin: 0; color: #1e4035; font-size: 20px; font-weight: 600; }
  .org-card p { margin: 0; }
  .org-hero { padding: 28px 22px 26px; }
  .org-hero h2 { font-size: 28px; letter-spacing: -0.01em; }
  .org-card .org-type { margin-top: 28px; color: #03614e; font-size: 14px; font-weight: 500; }
  .org-card .org-services { margin-top: 26px; color: #6b7c75; font-size: 13px; }
  .org-about p { margin-top: 20px; color: #6b7c75; font-size: 14px; line-height: 1.6; }
  .org-details-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
  .org-link {
    display: inline-flex; align-items: center; gap: 6px;
    color: #03614e; font-size: 13px; font-weight: 600; text-decoration: none;
  }
  .org-link:hover { text-decoration: underline; }
  .org-details-list { display: grid; gap: 0; margin: 14px 0 0; }
  .org-details-list div { display: grid; grid-template-columns: 165px 1fr; align-items: center; min-height: 37px; }
  .org-details-list dt { color: #6b7c75; font-size: 13px; }
  .org-details-list dd { margin: 0; color: #1e4035; font-size: 14px; overflow-wrap: anywhere; }
  .org-side h2 { font-size: 18px; }
  .org-card .org-hours { margin-top: 26px; color: #1e4035; font-size: 14px; line-height: 1.5; }
  .org-card .org-timezone { margin-top: 20px; color: #6b7c75; font-size: 12px; }
  .org-button {
    display: flex; align-items: center; justify-content: center; gap: 8px;
    min-height: 44px; margin-top: 16px; border: 1px solid #d9e1db; border-radius: 9px;
    background: #fff; color: #03614e; font-size: 13px; font-weight: 600; text-decoration: none;
  }
  .org-button:hover { background: #f1f6f2; }
  .org-button.primary { border-color: #03614e; background: #03614e; color: #fff; }
  .org-button.primary:hover { background: #02503f; }
  .org-button.standalone { margin-top: 0; color: #1e4035; }
  .org-button svg, .org-link svg {
    width: 13px; height: 13px; fill: none; stroke: currentColor;
    stroke-linecap: round; stroke-linejoin: round; stroke-width: 2;
  }
  .org-side .org-schedule h2 { font-size: 20px; line-height: 1.3; }
  .org-card.org-schedule p { margin-top: 20px; color: #6b7c75; font-size: 13px; line-height: 1.5; }
  .org-schedule .org-button { margin-top: 22px; }
  @media (max-width: 900px) {
    .org-layout { grid-template-columns: minmax(0, 1fr); }
  }
  @media (max-width: 600px) {
    .page-content:has(.org-page) { padding: 24px 18px; }
    .org-details-list div { grid-template-columns: 1fr; padding: 6px 0; }
  }
`;

const style = document.createElement('style');
style.textContent = styles;
document.head.append(style);

const page = document.createElement('div');
page.className = 'org-page';
document.querySelector('#page-content')?.replaceChildren(page);

function displayText(value) {
  if (value == null || (typeof value === 'string' && !value.trim())) return 'Not provided';
  if (typeof value !== 'string') throw new TypeError('Expected organization text to be a string.');
  return value;
}

function displayList(values, separator) {
  if (values == null) return 'Not provided';
  if (!Array.isArray(values)) throw new TypeError('Expected an organization list.');
  const items = values
    .filter((value) => value != null && !(typeof value === 'string' && !value.trim()))
    .map(displayText);
  return items.length ? items.map(escapeHtml).join(separator) : 'Not provided';
}

function renderOrganization(organization) {
  const details = [
    ['Organization type', organization.category],
    ['Default location', organization.location],
    ['Phone number', organization.phone_number],
    ['Organization email', organization.email],
  ];

  page.innerHTML = `
  <div class="org-topbar">
    <p class="org-breadcrumb">Partner workspace &nbsp;/&nbsp; Organization</p>
    <p class="org-date">${escapeHtml(today)}</p>
  </div>
  <h1 class="org-title">Organization details</h1>
  <p class="org-subtitle">The information your community sees.</p>
  <p class="org-notice">Sample data shown. This page is not connected to your organization yet.</p>

  <div class="org-layout">
    <div class="org-column">
      <section class="org-card tinted org-hero" aria-labelledby="org-name">
        <h2 id="org-name">${escapeHtml(displayText(organization.name))}</h2>
        <p class="org-type">${escapeHtml(displayText(organization.category))}</p>
        <p class="org-services">${displayList(organization.services, ' · ')}</p>
      </section>

      <section class="org-card org-about" aria-labelledby="org-about-title">
        <h2 id="org-about-title">About us</h2>
        <p>${escapeHtml(displayText(organization.about))}</p>
      </section>

      <section class="org-card" aria-labelledby="org-details-title">
        <div class="org-details-header">
          <h2 id="org-details-title">Organization details</h2>
          <a class="org-link" href="/edit-organizations">Edit details ${arrow}</a>
        </div>
        <dl class="org-details-list">
          ${details.map(([label, value]) => `<div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(displayText(value))}</dd></div>`).join('')}
        </dl>
      </section>
    </div>

    <aside class="org-column org-side">
      <section class="org-card" aria-labelledby="org-hours-title">
        <h2 id="org-hours-title">Weekly operating hours</h2>
        <p class="org-hours">${displayList(organization.hours, '<br>')}</p>
        <p class="org-timezone">${escapeHtml(displayText(organization.timezone))}</p>
        <a class="org-button" href="/weekly-operation-hours">Manage weekly hours</a>
      </section>

      <section class="org-card tinted org-schedule" aria-labelledby="org-schedule-title">
        <h2 id="org-schedule-title">A different day,<br>a different schedule?</h2>
        <p>Use the calendar to update hours and locations for a designated date.</p>
        <a class="org-button primary" href="/calendar">Open calendar ${arrow}</a>
      </section>

      <a class="org-button standalone" href="/edit-organizations">Edit organization details</a>
    </aside>
  </div>
`;
}

async function loadOrganization() {
  return sampleOrganization;
}

async function showOrganization(load = loadOrganization) {
  page.innerHTML = '<h1 class="org-title">Organization details</h1><p role="status">Loading organization details...</p>';
  try {
    const organization = await load();
    if (!organization) {
      page.innerHTML = '<h1 class="org-title">Organization details</h1><p role="status">No organization details found.</p>';
      return;
    }
    renderOrganization(organization);
  } catch (error) {
    console.error('Unable to load organization details:', error);
    page.innerHTML = '<h1 class="org-title">Organization details</h1><p role="alert">Unable to load organization details. Please try again later.</p>';
  }
}

showOrganization();
