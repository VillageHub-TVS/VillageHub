// VillageHub Admin (admin2) front end.
const SESSION_KEY = 'admin2.session';
const $ = (id) => document.getElementById(id);
const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

// ---------- session ----------
let session = null;
try {
  session = JSON.parse(localStorage.getItem(SESSION_KEY) || 'null');
} catch {}

function saveSession(s) {
  session = s;
  try {
    if (s) localStorage.setItem(SESSION_KEY, JSON.stringify(s));
    else localStorage.removeItem(SESSION_KEY);
  } catch {}
}

let refreshing = null;
async function refreshSession() {
  if (!session?.refresh_token) throw new Error('signed out');
  refreshing ??= fetch('/api/auth/refresh', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: session.refresh_token }),
  })
    .then(async (res) => {
      if (!res.ok) throw new Error('signed out');
      saveSession(await res.json());
    })
    .finally(() => (refreshing = null));
  return refreshing;
}

class SignedOut extends Error {}

async function api(path, init = {}, retried = false) {
  if (!session) throw new SignedOut();
  if (session.expires_at - 60 < Date.now() / 1000) {
    await refreshSession().catch(() => {
      throw new SignedOut();
    });
  }
  const res = await fetch(`/api${path}`, {
    ...init,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${session.access_token}`, ...(init.headers ?? {}) },
  });
  if (res.status === 401 && !retried) {
    try {
      await refreshSession();
    } catch {
      throw new SignedOut();
    }
    return api(path, init, true);
  }
  if (res.status === 204) return undefined;
  const body = await res.json().catch(() => ({}));
  if (res.status === 401 || res.status === 403) {
    showLogin(body.message);
    throw new SignedOut(body.message);
  }
  if (!res.ok) throw new Error(body.message || `${res.status} ${res.statusText}`);
  return body;
}

// Errors from api(): sign-outs are handled already, everything else is shown.
const failed = (e) => !(e instanceof SignedOut);

// ---------- sign in / out ----------
function showLogin(message) {
  stopPolling();
  saveSession(null);
  $('app-view').hidden = true;
  $('login-view').hidden = false;
  $('login-error').textContent = message || '';
  $('login-error').hidden = !message;
  $('login-email').focus();
}

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = $('login-email').value.trim();
  const password = $('login-password').value;
  if (!email || !password) {
    $('login-error').textContent = 'Enter your email and password.';
    $('login-error').hidden = false;
    return;
  }
  const button = $('login-button');
  button.disabled = true;
  button.innerHTML = '<span class="spinner"></span> Signing in…';
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    const body = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(body.message || 'Sign in failed.');
    saveSession(body);
    $('login-password').value = '';
    showApp();
  } catch (err) {
    $('login-error').textContent = err.message;
    $('login-error').hidden = false;
  } finally {
    button.disabled = false;
    button.textContent = 'Sign in';
  }
});

$('logout').addEventListener('click', async () => {
  const token = session?.access_token;
  showLogin();
  if (token) fetch('/api/auth/logout', { method: 'POST', headers: { Authorization: `Bearer ${token}` } }).catch(() => {});
});

function showApp() {
  $('login-view').hidden = true;
  $('app-view').hidden = false;
  $('who').textContent = session.email;
  route();
}

// ---------- routing ----------
const routes = { resources: renderResources, admins: renderAdmins };

function route() {
  stopPolling();
  let name = location.pathname.replace(/^\/+|\/+$/g, '');
  if (!routes[name]) {
    name = 'resources';
    history.replaceState(null, '', '/resources');
  }
  document.querySelectorAll('.nav-link').forEach((a) => a.classList.toggle('active', a.dataset.route === name));
  routes[name]();
}

document.addEventListener('click', (e) => {
  const a = e.target.closest('a[data-route], a.brand');
  if (!a || e.metaKey || e.ctrlKey || e.shiftKey) return;
  e.preventDefault();
  history.pushState(null, '', a.getAttribute('href'));
  route();
});
window.addEventListener('popstate', () => session && route());

// ---------- Resource Manager ----------
let websites = [];
let pollTimer = null;
function stopPolling() {
  clearInterval(pollTimer);
  pollTimer = null;
}

function renderResources() {
  document.title = 'Resource Manager · VillageHub Admin';
  $('page').innerHTML = `
    <h1>Resource Manager</h1>
    <p class="page-intro">Keep the list of partner websites up to date, then run the scraper to find each one's contact email.</p>
    <div class="banner" id="res-error" hidden></div>
    <div class="grid">
      <div class="stack">
        <section class="panel">
          <h2>Add a website</h2>
          <p class="panel-sub">Saved to the <b>websites</b> table in Supabase.</p>
          <form id="add-form" novalidate>
            <label class="field"><span>Website URL</span>
              <input id="site-url" type="text" placeholder="example.org" autocomplete="off" spellcheck="false"></label>
            <label class="field"><span>Name <span class="hint">(optional)</span></span>
              <input id="site-name" type="text" placeholder="Richmond Food Pantry" autocomplete="off"></label>
            <p class="error-text" id="add-error" hidden></p>
            <button class="btn" id="add-button" type="submit">Add website</button>
          </form>
        </section>
        <section class="panel">
          <h2>Run the email scraper</h2>
          <p class="panel-sub">Checks each website's homepage plus its contact, about and hours pages, and ranks the emails it finds.</p>
          <div class="two">
            <label class="field"><span>Extra pages per site</span><input id="max-pages" type="number" min="0" max="20" value="4"></label>
            <label class="field"><span>Emails per site <span class="hint">(0 = all)</span></span><input id="top-n" type="number" min="0" max="50" value="0"></label>
          </div>
          <label class="check"><input id="upload" type="checkbox"> Also add new emails to the Supabase <b>contacts</b> table</label>
          <button class="btn primary" id="run-button" type="button">Run scraper</button>
          <div id="job" hidden></div>
        </section>
      </div>
      <section class="panel">
        <div class="panel-head">
          <h2>Websites <span class="count" id="site-count"></span></h2>
          <button class="btn small" id="refresh-sites" type="button">Refresh</button>
        </div>
        <div class="table-wrap" id="sites"><p class="empty">Loading…</p></div>
      </section>
    </div>
    <section class="panel" style="margin-top:16px">
      <h2>Contacts found <span class="count" id="contacts-meta"></span></h2>
      <div class="table-wrap" id="contacts" style="margin-top:8px"><p class="empty">Loading…</p></div>
    </section>
    <section class="panel" style="margin-top:16px">
      <h2>Recent runs</h2>
      <div class="table-wrap" id="runs" style="margin-top:8px"><p class="empty">Loading…</p></div>
    </section>`;

  const showError = (msg) => {
    $('res-error').textContent = msg;
    $('res-error').hidden = !msg;
  };

  // websites
  const renderSites = () => {
    $('site-count').textContent = websites.length ? `(${websites.length})` : '';
    $('sites').innerHTML = websites.length
      ? `<table><thead><tr><th>Name</th><th>URL</th><th></th></tr></thead><tbody>${websites
          .map((w) => `<tr>
            <td>${w.name ? esc(w.name) : '<span class="muted">—</span>'}</td>
            <td><a href="${esc(w.url)}" target="_blank" rel="noopener noreferrer">${esc(w.url)}</a></td>
            <td class="actions"><button class="btn danger" data-remove="${esc(w.id)}" type="button">Remove</button></td>
          </tr>`).join('')}</tbody></table>`
      : '<p class="empty">No websites yet. Add one to get started.</p>';
  };
  const loadSites = async () => {
    try {
      websites = await api('/websites');
      renderSites();
    } catch (e) {
      if (failed(e)) $('sites').innerHTML = `<p class="empty">Couldn't load websites: ${esc(e.message)}</p>`;
    }
  };

  $('refresh-sites').onclick = loadSites;
  $('sites').onclick = async (e) => {
    const b = e.target.closest('[data-remove]');
    if (!b) return;
    const site = websites.find((w) => String(w.id) === b.dataset.remove);
    if (!site || !confirm(`Remove ${site.name || site.url} from the websites table?`)) return;
    b.disabled = true;
    try {
      await api(`/websites/${encodeURIComponent(site.id)}`, { method: 'DELETE' });
      websites = websites.filter((w) => w !== site);
      renderSites();
    } catch (err) {
      b.disabled = false;
      if (failed(err)) showError(`Couldn't remove website: ${err.message}`);
    }
  };

  const addError = (msg) => {
    $('add-error').textContent = msg;
    $('add-error').hidden = !msg;
    $('site-url').classList.toggle('invalid', Boolean(msg));
  };
  $('site-url').oninput = () => addError('');
  $('add-form').onsubmit = async (e) => {
    e.preventDefault();
    const raw = $('site-url').value.trim();
    if (!raw) return addError('Enter a website URL.');
    const b = $('add-button');
    b.disabled = true;
    b.innerHTML = '<span class="spinner"></span> Adding…';
    try {
      const created = await api('/websites', {
        method: 'POST',
        body: JSON.stringify({ url: raw, name: $('site-name').value.trim() || null }),
      });
      websites = [created, ...websites];
      renderSites();
      $('add-form').reset();
      $('site-url').focus();
    } catch (err) {
      if (failed(err)) addError(err.message);
    } finally {
      b.disabled = false;
      b.textContent = 'Add website';
    }
  };

  // contacts + runs
  const loadContacts = async () => {
    try {
      const { rows, updated_at } = await api('/contacts');
      const found = rows.filter((r) => r.email).length;
      $('contacts-meta').textContent = updated_at ? `(${plural(found, 'email')} · last run ${new Date(updated_at).toLocaleString()})` : '';
      $('contacts').innerHTML = rows.length
        ? `<table><thead><tr><th>Organization</th><th>Email</th><th>Contact name</th><th>Type</th><th>Found on</th></tr></thead><tbody>${rows
            .map((r) => `<tr>
              <td>${esc(r.organization || r.site)}${r.rank && r.rank !== '1' ? ` <span class="muted">#${esc(r.rank)}</span>` : ''}</td>
              <td>${r.email ? `<a href="mailto:${esc(r.email)}">${esc(r.email)}</a>` : `<span class="muted">${esc(r.notes || 'No email found')}</span>`}</td>
              <td>${r.person_name ? esc(r.person_name) : '<span class="muted">—</span>'}</td>
              <td>${r.kind ? `<span class="badge ${esc(r.kind)}">${esc(r.kind)}</span>` : ''}</td>
              <td>${r.source_page ? `<a href="${esc(r.source_page)}" target="_blank" rel="noopener noreferrer">${esc(r.source_page.replace(/^https?:\/\/(www\.)?/, ''))}</a>` : ''}</td>
            </tr>`).join('')}</tbody></table>`
        : '<p class="empty">No results yet. Run the scraper to fill this in.</p>';
    } catch (e) {
      if (failed(e)) $('contacts').innerHTML = `<p class="empty">Couldn't load contacts: ${esc(e.message)}</p>`;
    }
  };
  const loadRuns = async () => {
    try {
      const runs = await api('/scrape-runs');
      $('runs').innerHTML = runs.length
        ? `<table><thead><tr><th>Started</th><th>By</th><th>Status</th><th>Websites</th><th>Emails</th><th>Result</th></tr></thead><tbody>${runs
            .map((r) => `<tr>
              <td>${esc(new Date(r.started_at).toLocaleString())}</td>
              <td>${esc(r.started_by_email || '—')}</td>
              <td><span class="badge ${esc(r.status)}">${esc(r.status)}</span></td>
              <td>${esc(r.websites_count ?? '')}</td>
              <td>${esc(r.emails_found ?? '')}</td>
              <td class="muted">${esc(r.message || '')}</td>
            </tr>`).join('')}</tbody></table>`
        : '<p class="empty">No runs yet.</p>';
    } catch (e) {
      if (failed(e)) $('runs').innerHTML = `<p class="empty">Couldn't load run history: ${esc(e.message)}</p>`;
    }
  };

  // scraper job
  const renderJob = (job) => {
    const running = job.status === 'running' || job.status === 'queued';
    $('run-button').disabled = running;
    $('run-button').innerHTML = running ? '<span class="spinner"></span> Scraping…' : 'Run scraper';
    if (job.status === 'idle') return void ($('job').hidden = true);
    const openLog = $('job').querySelector('details')?.open || job.status === 'failed';
    const when = job.finished_at ? `Finished ${new Date(job.finished_at).toLocaleString()}` : job.started_at ? `Started ${new Date(job.started_at).toLocaleString()}` : '';
    $('job').hidden = false;
    $('job').className = `status ${job.status}`;
    $('job').innerHTML = `${esc(job.message || job.status)}
      ${when ? `<small>${esc(when)}${job.started_by ? ` by ${esc(job.started_by)}` : ''}</small>` : ''}
      ${job.log?.length ? `<details class="log"${openLog ? ' open' : ''}><summary>Scraper output</summary><pre>${esc(job.log.join('\n'))}</pre></details>` : ''}`;
  };
  const poll = (jobId) => {
    stopPolling();
    pollTimer = setInterval(async () => {
      try {
        const job = await api(`/scrape-contacts/${encodeURIComponent(jobId)}`);
        renderJob(job);
        if (job.status === 'completed' || job.status === 'failed') {
          stopPolling();
          loadContacts();
          loadRuns();
        }
      } catch (e) {
        stopPolling();
        if (failed(e)) renderJob({ status: 'failed', message: e.message });
      }
    }, 2000);
  };

  $('run-button').onclick = async () => {
    if (!websites.length) return showError('Add at least one website before running the scraper.');
    const upload = $('upload').checked;
    if (!confirm(`Scrape ${plural(websites.length, 'website')} for contact emails?` +
      (upload ? '\n\nNew emails will also be added to the Supabase contacts table.' : ''))) return;
    showError('');
    renderJob({ status: 'queued', message: 'Starting the scraper…' });
    try {
      const job = await api('/scrape-contacts', {
        method: 'POST',
        body: JSON.stringify({ maxPages: $('max-pages').value, top: $('top-n').value, upload }),
      });
      renderJob(job);
      poll(job.job_id);
      loadRuns();
    } catch (e) {
      if (failed(e)) renderJob({ status: 'failed', message: e.message });
    }
  };

  loadSites();
  loadContacts();
  loadRuns();
  api('/scrape-contacts')
    .then((job) => {
      renderJob(job);
      if (job.status === 'running') poll(job.job_id);
    })
    .catch(() => {});
}

// ---------- Admins ----------
function renderAdmins() {
  document.title = 'Admins · VillageHub Admin';
  $('page').innerHTML = `
    <h1>Admins</h1>
    <p class="page-intro">People listed here can sign in to this site. Their logins are Supabase accounts; access is stored in the <b>admin_users</b> table.</p>
    <div class="banner" id="adm-error" hidden></div>
    <div class="grid">
      <section class="panel">
        <h2>Add an admin</h2>
        <p class="panel-sub">If they don't have a login yet, give them a starting password and share it with them privately.</p>
        <form id="admin-form" novalidate>
          <label class="field"><span>Email</span><input id="admin-email" type="email" autocomplete="off"></label>
          <label class="field"><span>Starting password <span class="hint">(only for new logins, 8+ characters)</span></span>
            <input id="admin-password" type="password" autocomplete="new-password"></label>
          <p class="error-text" id="admin-form-error" hidden></p>
          <button class="btn primary" id="admin-add" type="submit">Add admin</button>
          <p class="muted" id="admin-ok" hidden style="margin:12px 0 0;font-size:12.5px"></p>
        </form>
      </section>
      <section class="panel">
        <h2>Current admins <span class="count" id="admin-count"></span></h2>
        <div class="table-wrap" id="admins" style="margin-top:8px"><p class="empty">Loading…</p></div>
      </section>
    </div>`;

  let admins = [];
  const me = session.email?.toLowerCase();
  const render = () => {
    $('admin-count').textContent = `(${admins.length})`;
    $('admins').innerHTML = `<table><thead><tr><th>Email</th><th>Added</th><th></th></tr></thead><tbody>${admins
      .map((a) => `<tr>
        <td>${esc(a.email)}${a.email.toLowerCase() === me ? ' <span class="badge you">you</span>' : ''}</td>
        <td class="muted">${esc(new Date(a.created_at).toLocaleDateString())}</td>
        <td class="actions">${a.email.toLowerCase() === me ? '' : `<button class="btn danger" data-remove="${esc(a.id)}" type="button">Remove</button>`}</td>
      </tr>`).join('')}</tbody></table>`;
  };
  const load = async () => {
    try {
      admins = await api('/admins');
      render();
    } catch (e) {
      if (failed(e)) $('admins').innerHTML = `<p class="empty">Couldn't load admins: ${esc(e.message)}</p>`;
    }
  };

  $('admins').onclick = async (e) => {
    const b = e.target.closest('[data-remove]');
    if (!b) return;
    const a = admins.find((x) => String(x.id) === b.dataset.remove);
    if (!a || !confirm(`Remove admin access for ${a.email}? Their login stays, but they won't be able to sign in here.`)) return;
    b.disabled = true;
    try {
      await api(`/admins/${encodeURIComponent(a.id)}`, { method: 'DELETE' });
      admins = admins.filter((x) => x !== a);
      render();
    } catch (err) {
      b.disabled = false;
      if (failed(err)) {
        $('adm-error').textContent = err.message;
        $('adm-error').hidden = false;
      }
    }
  };

  $('admin-form').onsubmit = async (e) => {
    e.preventDefault();
    const err = $('admin-form-error');
    err.hidden = true;
    $('admin-ok').hidden = true;
    const email = $('admin-email').value.trim();
    const password = $('admin-password').value;
    if (!email) {
      err.textContent = 'Enter an email address.';
      err.hidden = false;
      return;
    }
    const b = $('admin-add');
    b.disabled = true;
    b.innerHTML = '<span class="spinner"></span> Adding…';
    try {
      const { created } = await api('/admins', { method: 'POST', body: JSON.stringify({ email, password }) });
      $('admin-form').reset();
      $('admin-ok').textContent = created
        ? `Created a login for ${email} and gave it admin access. Share the starting password with them.`
        : `${email} now has admin access.`;
      $('admin-ok').hidden = false;
      load();
    } catch (ex) {
      if (failed(ex)) {
        err.textContent = ex.message;
        err.hidden = false;
      }
    } finally {
      b.disabled = false;
      b.textContent = 'Add admin';
    }
  };

  load();
}

// ---------- start ----------
if (session) showApp();
else showLogin();
