import { HOME_PAGE, LOGIN_PAGE, loadSession, loginPath, logout } from './portal-api.js';

const styles = `
  :root {
    color: #23332e;
    background: #fff;
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
    font-synthesis: none;
    text-rendering: optimizeLegibility;
  }
  * { box-sizing: border-box; }
  body { min-width: 320px; min-height: 100vh; margin: 0; }
  .app-shell { min-height: 100vh; }
  .sidebar {
    position: fixed; inset: 0 auto 0 0; display: flex; width: 256px;
    flex-direction: column; padding: 18px 16px 14px;
    border-right: 1px solid #e8ece8; background: #fff;
  }
  .brand {
    display: flex; align-items: center; gap: 9px; min-height: 28px;
    color: #173a32; font-size: 13px; font-weight: 700; text-decoration: none;
  }
  .organization-card {
    display: flex; flex-direction: column; gap: 5px; margin-top: 20px;
    padding: 11px 9px; border-radius: 9px; background: #f5f7f1;
  }
  .sidebar-logo { width: 28px; height: 28px; flex: none; object-fit: contain; }
  .organization-card strong { max-width: 185px; color: #263d36; font-size: 11px; line-height: 1.35; }
  .organization-card span { color: #7a8982; font-size: 10px; }
  .navigation { display: grid; gap: 3px; margin-top: 19px; }
  .nav-link {
    display: flex; min-height: 36px; align-items: center; gap: 10px;
    padding: 0 9px; border-radius: 7px; color: #586b64;
    font-size: 12px; text-decoration: none;
  }
  .nav-link svg {
    width: 15px; height: 15px; flex: none; fill: none; stroke: currentColor;
    stroke-linecap: round; stroke-linejoin: round; stroke-width: 1.8;
  }
  .nav-link:hover, .nav-link.active { background: #e5eee7; color: #126d5e; }
  .nav-link.active { font-weight: 650; }
  .sidebar-footer { display: grid; gap: 10px; margin-top: auto; color: #718078; font-size: 9px; }
  .sidebar-footer strong { color: #28443a; font-size: 10px; }
  .sidebar-footer span { overflow-wrap: anywhere; }
  .logout-link {
    width: fit-content; padding: 0; border: 0; background: none; color: #087762; cursor: pointer;
    font: inherit; font-size: 10px; font-weight: 700; text-decoration: none;
  }
  .logout-link:hover { text-decoration: underline; }
  .logout-link[disabled] { cursor: wait; opacity: .6; }
  .sidebar-error { color: #a63d2f; }
  .page-content { min-height: 100vh; margin-left: 256px; padding: 32px; background: #fbfcfa; }
  .page-content h1 { margin: 0; color: #20362e; font-size: 24px; }
  @media (max-width: 600px) {
    .sidebar { width: 210px; padding-right: 12px; padding-left: 12px; }
    .page-content { margin-left: 210px; padding: 24px 18px; }
  }
`;

const icons = {
  overview: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 10.5 12 4l8 6.5v9a.5.5 0 0 1-.5.5H4.5a.5.5 0 0 1-.5-.5z"/><path d="M9 20v-6h6v6"/></svg>',
  calendar: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="6" width="16" height="14" rx="2"/><path d="M8 4v4m8-4v4M4 10h16"/></svg>',
  inbox: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5h16v14H4z"/><path d="M4 13h4l2 3h4l2-3h4M8 9l3 2 5-4"/></svg>',
  organization: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2.2"/></svg>',
};

const links = [
  { page: 'overview', label: 'Overview', href: '/overview' },
  { page: 'calendar', label: 'Calendar', href: '/calendar' },
  { page: 'inbox', label: 'Inbox', href: '/inbox' },
  { page: 'organization-detail', label: 'Organization', href: '/organization-detail' },
];

const pageTitles = {
  'edit-date': 'Edit hours and location',
  'weekly-operation-hours': 'Weekly operating hours',
  'edit-organizations': 'Edit organization detail',
};

function addStyles() {
  const style = document.createElement('style');
  style.textContent = styles;
  document.head.append(style);
}

const TIMEZONE_PAGES = ['overview', 'calendar', 'edit-date'];

/** Renders the sidebar and resolves to the signed-in organization (null when unavailable). */
export function mountSidebar() {
  addStyles();
  const sidebar = document.querySelector('#sidebar');
  const content = document.querySelector('#page-content');
  if (!sidebar || !content) return Promise.resolve(null);

  const currentPage = document.body.dataset.page;
  const activePage = {
    'edit-date': 'calendar',
    'weekly-operation-hours': 'calendar',
    'edit-organizations': 'organization-detail',
  }[currentPage] ?? currentPage;
  const navigation = links
    .map(({ page, label, href }) => {
      const active = page === activePage;
      const icon = page === 'organization-detail' ? icons.organization : icons[page];
      return `<a class="nav-link${active ? ' active' : ''}" href="${href}"${active ? ' aria-current="page"' : ''}>
        ${icon}<span>${label}</span>
      </a>`;
    })
    .join('');

  sidebar.innerHTML = `
    <a class="brand" href="${HOME_PAGE}">
      <img class="sidebar-logo" src="/images/TVS_logo.png" alt=""><span>Partner portal</span>
    </a>
    <section class="organization-card" aria-label="Current organization" aria-busy="true">
      <strong data-org-name>Loading…</strong><span data-org-category></span>
    </section>
    <nav class="navigation" aria-label="Main navigation">${navigation}</nav>
    <footer class="sidebar-footer">
      ${TIMEZONE_PAGES.includes(currentPage) ? '<span id="sidebar-timezone"></span>' : ''}
      <strong data-org-name></strong>
      <span data-org-email></span>
      <button type="button" class="logout-link" data-logout>Log out</button>
      <span class="sidebar-error" role="alert" data-logout-error></span>
    </footer>
  `;
  const title = pageTitles[currentPage] ?? links.find((link) => link.page === currentPage)?.label ?? 'Overview';
  content.innerHTML = `<h1>${title}</h1>`;

  sidebar.querySelector('[data-logout]').addEventListener('click', () => handleLogout(sidebar));
  return showOrganization(sidebar);
}

async function showOrganization(sidebar) {
  const card = sidebar.querySelector('.organization-card');
  const setText = (selector, text) => {
    for (const node of sidebar.querySelectorAll(selector)) node.textContent = text;
  };
  try {
    const organization = await loadSession();
    if (!organization) {
      window.location.assign(loginPath());
      return null;
    }
    setText('[data-org-name]', organization.name);
    setText('[data-org-category]', organization.category ?? '');
    setText('[data-org-email]', organization.email ?? '');
    return organization;
  } catch (error) {
    console.error('Unable to load the signed-in organization:', error);
    setText('[data-org-name]', '');
    const message = sidebar.querySelector('[data-org-category]');
    message.className = 'sidebar-error';
    message.textContent = 'Couldn’t load your organization. Refresh to try again.';
    return null;
  } finally {
    card.removeAttribute('aria-busy');
  }
}

async function handleLogout(sidebar) {
  const button = sidebar.querySelector('[data-logout]');
  const message = sidebar.querySelector('[data-logout-error]');
  button.disabled = true;
  message.textContent = '';
  try {
    await logout();
    window.location.assign(LOGIN_PAGE);
  } catch (error) {
    button.disabled = false;
    message.textContent = `Couldn’t log out. ${error.message}`;
  }
}
