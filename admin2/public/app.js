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
const autoTimers = {};
function stopPolling() {
  clearInterval(pollTimer);
  pollTimer = null;
  for (const k of Object.keys(autoTimers)) {
    clearInterval(autoTimers[k]);
    delete autoTimers[k];
  }
}

function renderResources() {
  document.title = 'Resource Manager · VillageHub Admin';
  $('page').innerHTML = `
    <h1>Resource Manager</h1>
    <p class="page-intro">Keep the list of partner websites up to date, find their contact emails, then email them about mobile clinics and process their replies.</p>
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
          <label class="check"><input id="upload" type="checkbox"><span>Also add new emails to the Supabase <b>contacts</b> table</span></label>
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
      <div class="panel-head">
        <h2>Email automation</h2>
        <button class="btn small" id="auto-refresh" type="button">Refresh</button>
      </div>
      <p class="panel-sub" id="auto-summary">Loading…</p>
      <div class="grid">
        <div class="auto-card">
          <h3>Send weekly emails</h3>
          <p class="panel-sub">Emails every active contact asking about mobile clinics next week. Each contact gets it at most once per week. <span class="hint">Runs main.py</span></p>
          <p class="error-text" id="send-missing" hidden></p>
          <label class="check"><input id="send-preview" type="checkbox"> Preview only — don't send anything</label>
          <button class="btn primary" id="send-button" type="button">Send emails</button>
          <div id="send-job" hidden></div>
        </div>
        <div class="auto-card">
          <h3>Process replies</h3>
          <p class="panel-sub">Reads new replies with AI and saves any clinics they mention to the <b>mobile_clinics</b> table for review. <span class="hint">Runs extract.py</span></p>
          <p class="error-text" id="extract-missing" hidden></p>
          <button class="btn primary" id="extract-button" type="button">Process replies</button>
          <div id="extract-job" hidden></div>
        </div>
      </div>
    </section>
    <section class="panel" style="margin-top:16px">
      <div class="panel-head">
        <h2>Clinics to review <span class="count" id="clinic-count"></span></h2>
        <label class="check" style="margin:0"><input id="clinic-all" type="checkbox"><span>Show confirmed and canceled too</span></label>
      </div>
      <p class="panel-sub">Clinics found in replies start as <b>pending review</b>. Check the details, then confirm them.</p>
      <div class="table-wrap" id="clinics"><p class="empty">Loading…</p></div>
    </section>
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

  // ---------- email automation ----------
  let summary = null;
  const AUTO = {
    'send-emails': { box: 'send-job', button: 'send-button', label: () => ($('send-preview').checked ? 'Preview emails' : 'Send emails'), busy: 'Working…' },
    extract: { box: 'extract-job', button: 'extract-button', label: () => 'Process replies', busy: 'Processing…' },
  };
  $('send-preview').onchange = () => {
    if (!autoTimers['send-emails']) $('send-button').textContent = AUTO['send-emails'].label();
  };

  const renderAuto = (kind, job) => {
    const cfg = AUTO[kind];
    const running = job.status === 'running' || job.status === 'queued';
    const button = $(cfg.button);
    const missing = summary?.missing_settings?.[kind] ?? [];
    const blocked = missing.length && !(kind === 'send-emails' && $('send-preview').checked);
    button.disabled = running || Boolean(blocked);
    button.innerHTML = running ? `<span class="spinner"></span> ${cfg.busy}` : cfg.label();
    const box = $(cfg.box);
    if (job.status === 'idle') return void (box.hidden = true);
    const openLog = box.querySelector('details')?.open || job.status === 'failed';
    const when = job.finished_at ? `Finished ${new Date(job.finished_at).toLocaleString()}` : job.started_at ? `Started ${new Date(job.started_at).toLocaleString()}` : '';
    box.hidden = false;
    box.className = `status ${job.status}`;
    box.innerHTML = `${esc(job.message || job.status)}
      ${when ? `<small>${esc(when)}${job.started_by ? ` by ${esc(job.started_by)}` : ''}</small>` : ''}
      ${job.log?.length ? `<details class="log"${openLog ? ' open' : ''}><summary>Script output</summary><pre>${esc(job.log.join('\n'))}</pre></details>` : ''}`;
  };

  const renderSummary = () => {
    if (!summary) return;
    const known = (v) => v !== null && v !== undefined;
    const week = new Date(`${summary.week.monday}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    const parts = [];
    if (known(summary.active_contacts)) parts.push(plural(summary.active_contacts, 'active contact'));
    if (known(summary.sent_for_week)) parts.push(`${summary.sent_for_week} emailed for the week of ${week}`);
    if (known(summary.pending_replies)) parts.push(`${summary.pending_replies} ${summary.pending_replies === 1 ? 'reply' : 'replies'} waiting`);
    if (summary.needs_review) parts.push(`${summary.needs_review} need manual review`);
    $('auto-summary').textContent = parts.join(' · ') || `Next week starts ${week}.`;
    for (const kind of Object.keys(AUTO)) {
      const missing = summary.missing_settings[kind];
      const el = $(kind === 'send-emails' ? 'send-missing' : 'extract-missing');
      el.textContent = missing.length ? `Add ${missing.join(', ')} to admin2/.env and restart admin2 to use this.` : '';
      el.hidden = !missing.length;
    }
  };

  const loadAutomation = async () => {
    try {
      const data = await api('/automation');
      summary = data.summary;
      renderSummary();
      for (const kind of Object.keys(AUTO)) {
        renderAuto(kind, data.jobs[kind]);
        if (data.jobs[kind].status === 'running' && !autoTimers[kind]) pollAuto(kind, data.jobs[kind].job_id);
      }
    } catch (e) {
      if (failed(e)) $('auto-summary').textContent = `Couldn't load email automation: ${e.message}`;
    }
  };

  const pollAuto = (kind, jobId) => {
    clearInterval(autoTimers[kind]);
    autoTimers[kind] = setInterval(async () => {
      try {
        const job = await api(`/automation/job/${encodeURIComponent(jobId)}`);
        renderAuto(kind, job);
        if (job.status !== 'running') {
          clearInterval(autoTimers[kind]);
          delete autoTimers[kind];
          loadAutomation();
          if (kind === 'extract') loadClinics();
        }
      } catch (e) {
        clearInterval(autoTimers[kind]);
        delete autoTimers[kind];
        if (failed(e)) renderAuto(kind, { status: 'failed', message: e.message });
      }
    }, 2000);
  };

  const startAuto = async (kind, body = {}) => {
    renderAuto(kind, { status: 'queued', message: 'Starting…' });
    try {
      const job = await api(`/automation/${kind}`, { method: 'POST', body: JSON.stringify(body) });
      renderAuto(kind, job);
      pollAuto(kind, job.job_id);
    } catch (e) {
      if (failed(e)) renderAuto(kind, { status: 'failed', message: e.message });
    }
  };

  $('send-button').onclick = () => {
    const preview = $('send-preview').checked;
    const count = summary?.active_contacts;
    if (!preview) {
      const who = count === null || count === undefined ? 'every active contact' : plural(count, 'active contact');
      if (!confirm(`Send the weekly mobile clinic email to ${who} now?\n\nReal emails will go out and can't be unsent. Contacts already emailed for this week are skipped.`)) return;
    }
    startAuto('send-emails', { preview });
  };

  $('extract-button').onclick = () => {
    const waiting = summary?.pending_replies;
    if (waiting === 0 && !confirm('There are no new replies waiting. Run it anyway?')) return;
    startAuto('extract');
  };

  $('auto-refresh').onclick = () => {
    loadAutomation();
    loadClinics();
  };

  // ---------- clinics to review ----------
  let clinics = [];
  const STATUS_LABEL = { pending_review: 'pending review', confirmed: 'confirmed', needs_update: 'needs update', canceled: 'canceled' };
  const fmtTime = (t) => (t ? t.slice(0, 5) : '');
  const renderClinics = () => {
    const waiting = clinics.filter((c) => c.status === 'pending_review' || c.status === 'needs_update').length;
    $('clinic-count').textContent = `(${waiting} waiting)`;
    if (!clinics.length) {
      $('clinics').innerHTML = '<p class="empty">Nothing to review. New clinics show up here after you process replies.</p>';
      return;
    }
    $('clinics').innerHTML = `<table><thead><tr><th>Clinic</th><th>Date</th><th>Time</th><th>Location</th><th>Services</th><th>Status</th><th></th></tr></thead><tbody>${clinics
      .map((c) => {
        const time = [fmtTime(c.start_time), fmtTime(c.end_time)].filter(Boolean).join('–');
        const notes = [c.insurance_required === true ? 'Insurance required' : c.insurance_required === false ? 'No insurance needed' : '', c.eligibility_notes]
          .filter(Boolean).join(' · ');
        return `<tr>
          <td>${esc(c.clinic_name || 'Unnamed clinic')}${notes ? `<div class="muted" style="font-size:12px;margin-top:2px">${esc(notes)}</div>` : ''}</td>
          <td>${c.clinic_date ? esc(new Date(`${c.clinic_date}T12:00:00`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })) : '<span class="muted">—</span>'}</td>
          <td>${time ? esc(time) : '<span class="muted">—</span>'}</td>
          <td>${c.location ? esc(c.location) : '<span class="muted">—</span>'}</td>
          <td>${(c.services ?? []).length ? esc(c.services.join(', ')) : '<span class="muted">—</span>'}</td>
          <td><span class="badge ${esc(c.status)}">${esc(STATUS_LABEL[c.status] ?? c.status)}</span></td>
          <td class="actions">${c.status === 'confirmed' ? '' : `<button class="btn small" data-confirm="${esc(c.id)}" type="button">Confirm</button>`}</td>
        </tr>`;
      }).join('')}</tbody></table>`;
  };
  const loadClinics = async () => {
    try {
      clinics = await api(`/clinics${$('clinic-all').checked ? '?all=1' : ''}`);
      renderClinics();
    } catch (e) {
      if (failed(e)) $('clinics').innerHTML = `<p class="empty">Couldn't load clinics: ${esc(e.message)}</p>`;
    }
  };
  $('clinic-all').onchange = loadClinics;
  $('clinics').onclick = async (e) => {
    const b = e.target.closest('[data-confirm]');
    if (!b) return;
    const clinic = clinics.find((c) => String(c.id) === b.dataset.confirm);
    if (!clinic) return;
    b.disabled = true;
    b.innerHTML = '<span class="spinner"></span>';
    try {
      const updated = await api(`/clinics/${encodeURIComponent(clinic.id)}/status`, {
        method: 'POST',
        body: JSON.stringify({ status: 'confirmed' }),
      });
      Object.assign(clinic, updated);
      if (!$('clinic-all').checked) clinics = clinics.filter((c) => c !== clinic);
      renderClinics();
    } catch (err) {
      b.disabled = false;
      b.textContent = 'Confirm';
      if (failed(err)) showError(`Couldn't confirm ${clinic.clinic_name || 'clinic'}: ${err.message}`);
    }
  };

  loadSites();
  loadContacts();
  loadRuns();
  loadAutomation();
  loadClinics();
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
