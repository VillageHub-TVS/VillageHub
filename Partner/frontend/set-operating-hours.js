// Partner/frontend/set-operating-hours.js
// Signup step 2 of 2: "Set your open hours."
// This is a standalone page (app.js omits the sidebar for it), so it does not use sidebar.js.
// Step 1 (create-account.js) creates the account and signs the partner in; the
// hours API saves for the session's organization.

import { ApiError, HOME_PAGE, api, loadSession, loginPath } from './portal-api.js';

/* ------------------------------------------------------------------
   Config
------------------------------------------------------------------- */
const API_URL = '/api/operating-hours';
const DRAFT_KEY_PREFIX = 'partnerHoursDraft:'; // + organization id; keeps edits if the user goes back to step 1
const NEXT_PAGE = HOME_PAGE;
const BACK_PAGE = '/create-account';
const MAX_RANGES_PER_DAY = 3;
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const SAVE_FAILED = 'Couldn’t save your hours. Check your connection and try again.';

const DEFAULT_STATE = {
  timezone: 'America/Los_Angeles',
  days: DAYS.map((_, i) => ({
    day_of_week: i,
    is_open: i >= 1 && i <= 5,
    ranges: i >= 1 && i <= 5 ? [{ opens_at: '09:00', closes_at: '17:00' }] : [],
  })),
};

const clone = (o) => JSON.parse(JSON.stringify(o));

function store(action, key, value) {
  // sessionStorage can be unavailable (private modes), so never let it break the page.
  try {
    if (action === 'get') return sessionStorage.getItem(key);
    if (action === 'set') sessionStorage.setItem(key, value);
    if (action === 'remove') sessionStorage.removeItem(key);
  } catch {
    /* ignore */
  }
  return null;
}

function readDraft(key) {
  try {
    const draft = JSON.parse(store('get', key));
    return draft && Array.isArray(draft.days) && draft.days.length === 7 ? draft : null;
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------------
   Styles
------------------------------------------------------------------- */
const styles = `
  :root { --green: #2a5e4f; --green-dark: #224e41; --primary: #03614e; --ink: #1e3a31; --muted: #66746d; --line: #dfe4dd; --tint: #e4eee6; --field: #f6f7f1; --cream: #f7f7f1; --error: #a63d2f; }
  * { box-sizing: border-box; }
  body { min-width: 320px; margin: 0; background: #fff; color: var(--ink); font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  .sh-root { min-height: 100vh; margin: 0; padding: 0; }
  .sh { display: grid; grid-template-columns: minmax(300px, 33.5%) 1fr; min-height: 100vh; }
  .sh button, .sh select { font: inherit; color: inherit; }
  .sh :focus-visible { outline: 2px solid var(--green); outline-offset: 2px; }
  .sh p { margin: 0; }

  /* Left brand panel */
  .sh-panel { display: flex; flex-direction: column; justify-content: space-between; gap: 32px; padding: 40px 45px 28px; background: var(--green); color: #fff; }
  .sh-brand { display: flex; align-items: center; gap: 12px; font-size: 16px; font-weight: 600; }
  .sh-mark { display: grid; width: 24px; height: 36px; place-items: center; border-radius: 6px; background: #f7e889; color: var(--green); font-size: 14px; font-weight: 800; }
  .sh-tagline { margin-top: 28px !important; font-size: 11px; opacity: .9; }
  .sh-headline { font-size: 34px; font-weight: 600; line-height: 1.35; letter-spacing: -0.01em; }
  .sh-sub { margin: 18px 0 16px !important; font-size: 14px; }
  .sh-glance { max-width: 292px; padding: 18px 19px 20px; border-radius: 16px; background: #fff; color: var(--ink); }
  .sh-eyebrow { color: var(--green); font-size: 9px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
  .sh-glance-hours { margin: 14px 0 12px !important; font-size: 22px; font-weight: 600; line-height: 1.25; }
  .sh-glance-hours.long { font-size: 15px; }
  .sh-glance address { color: var(--muted); font-size: 12px; font-style: normal; line-height: 1.55; }
  .sh-open { display: flex; align-items: center; gap: 8px; margin-top: 16px !important; font-size: 11px; font-weight: 650; }
  .sh-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--green); }
  .sh-dot.off { background: #b8c0bb; }
  .sh-foot { font-size: 11px; }

  /* Right form */
  .sh-main { display: flex; align-items: center; justify-content: center; padding: 48px 32px; }
  .sh-form { width: 100%; max-width: 516px; }
  .sh-step { color: var(--green); font-size: 9px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; }
  .sh-form h1 { margin: 12px 0 8px; font-size: 28px; font-weight: 600; line-height: 1.15; letter-spacing: -0.01em; }
  .sh-lede { margin-bottom: 20px !important; color: var(--muted); font-size: 12px; }
  .sh-notice { margin-bottom: 14px !important; padding: 10px 12px; border-radius: 8px; background: #fbeeea; color: var(--error); font-size: 12px; }
  .sh-notice a { color: inherit; font-weight: 650; }
  .sh-notice[hidden] { display: none; }

  .sh-tz {
    width: 100%; margin-bottom: 14px; padding: 12px 36px 12px 10px; border: 0; border-radius: 6px;
    appearance: none; -webkit-appearance: none; cursor: pointer; font-size: 12px;
    background: var(--tint) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%231e3a31' stroke-width='1.5'/%3E%3C/svg%3E") no-repeat right 14px center;
  }

  .sh-week { margin: 0; padding: 6px 12px; border: 1px solid var(--line); border-radius: 14px; list-style: none; }
  .sh-day { display: grid; grid-template-columns: 120px 1fr; gap: 8px; align-items: start; padding: 10px 0; }
  .sh-day-head { display: flex; align-items: center; gap: 10px; min-height: 36px; }
  .sh-day-name { font-size: 12px; font-weight: 650; }

  .sh-switch { position: relative; width: 24px; height: 15px; flex: none; }
  .sh-switch input { position: absolute; inset: 0; z-index: 1; margin: 0; opacity: 0; cursor: pointer; }
  .sh-switch .track { position: absolute; inset: 0; border-radius: 999px; background: #d5dad6; transition: background .15s; }
  .sh-switch .track::after { content: ""; position: absolute; top: 2px; left: 2px; width: 11px; height: 11px; border-radius: 50%; background: #fff; transition: transform .15s; }
  .sh-switch input:checked + .track { background: var(--green); }
  .sh-switch input:checked + .track::after { transform: translateX(9px); }
  .sh-switch input:focus-visible + .track { outline: 2px solid var(--green); outline-offset: 2px; }

  .sh-ranges { display: grid; gap: 8px; }
  .sh-closed { display: flex; min-height: 36px; align-items: center; color: var(--muted); font-size: 12px; }
  .sh-range { display: grid; grid-template-columns: 1fr 12px 1fr 58px; gap: 8px; align-items: center; }
  .sh-dash { color: var(--muted); text-align: center; }
  .sh-time { width: 100%; padding: 10px; border: 1px solid transparent; border-radius: 6px; appearance: none; -webkit-appearance: none; background: var(--field); cursor: pointer; font-size: 12px; }
  .sh-time[aria-invalid="true"] { border-color: var(--error); }
  .sh-actions-col { display: flex; gap: 2px; }
  .sh-icon-btn { width: 28px; height: 28px; border: 0; border-radius: 6px; background: transparent; color: var(--green); cursor: pointer; font-size: 17px; line-height: 1; }
  .sh-icon-btn:hover { background: var(--tint); }
  .sh-icon-btn[disabled] { color: #d5dad6; cursor: not-allowed; background: transparent; }
  .sh-error { grid-column: 1 / -1; margin: -2px 0 0 !important; color: var(--error); font-size: 12px; }

  .sh-note { margin: 12px 0 14px !important; color: var(--muted); font-size: 11px; }
  .sh-buttons { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .sh .sh-btn { display: flex; align-items: center; justify-content: center; padding: 13px 10px; border: 1px solid var(--line); border-radius: 8px; background: #fff; color: var(--ink); cursor: pointer; font-size: 12px; font-weight: 650; text-align: center; text-decoration: none; }
  .sh-btn:hover { background: var(--field); }
  .sh-btn.primary { border-color: var(--green); background: var(--green); color: #fff; }
  .sh-btn.primary:hover { background: var(--green-dark); }
  .sh-btn[disabled] { opacity: .5; cursor: not-allowed; }
  .sh-status { min-height: 18px; margin-top: 10px !important; font-size: 12px; }
  .sh-status.bad { color: var(--error); }

  .sh-day-short { display: none; }

  /* Narrow screens follow the phone design: cream page, white schedule card,
     short day names, full-width primary button with a text link under it. */
  @media (max-width: 900px) {
    body { background: var(--cream); }
    .sh { grid-template-columns: 1fr; }
    .sh-panel { display: none; }
    .sh-main { align-items: flex-start; padding: 28px 24px 40px; }
    .sh-form { display: flex; max-width: 520px; min-height: calc(100vh - 68px); flex-direction: column; }
    .sh-step { font-size: 11px; }
    .sh-form h1 { font-size: 30px; }
    .sh-lede { font-size: 14px; line-height: 1.5; }
    .sh-tz { padding: 14px 36px 14px 12px; border-radius: 8px; font-size: 13px; }
    .sh-week { padding: 10px 16px; border: 0; background: #fff; }
    .sh-day { grid-template-columns: 82px 1fr; }
    .sh-day-name { font-size: 13px; }
    .sh-day-long { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
    .sh-day-short { display: inline; }
    .sh-time { background: var(--cream); font-size: 13px; }
    .sh-range { grid-template-columns: 1fr 10px 1fr auto; gap: 6px; }
    .sh-closed { font-size: 13px; }
    .sh-buttons { display: flex; flex-direction: column; gap: 10px; margin-top: auto; padding-top: 32px; }
    .sh .sh-btn.primary { order: 1; min-height: 50px; border-color: var(--primary); border-radius: 10px; background: var(--primary); font-size: 15px; }
    .sh-step { color: var(--primary); }
    .sh .sh-back { order: 2; padding: 6px; border: 0; background: none; color: var(--green-dark); font-size: 13px; }
    .sh .sh-back:hover { background: none; text-decoration: underline; }
  }
  @media (max-width: 360px) {
    .sh-day { grid-template-columns: 1fr; }
  }
  @media (prefers-reduced-motion: reduce) {
    .sh-switch .track, .sh-switch .track::after { transition: none; }
  }
`;

const styleEl = document.createElement('style');
styleEl.textContent = styles;
document.head.append(styleEl);

/* ------------------------------------------------------------------
   Markup
------------------------------------------------------------------- */
const content = document.querySelector('#page-content');
if (content) {
  content.className = 'sh-root';

  const root = document.createElement('div');
  root.className = 'sh';
  root.innerHTML = `
    <aside class="sh-panel">
      <div>
        <div class="sh-brand"><span class="sh-mark" aria-hidden="true">P</span><span>Partner portal</span></div>
        <p class="sh-tagline">For organizations supporting their communities.</p>
      </div>
      <div class="sh-mid">
        <p class="sh-headline">A little<br>coordination.<br>A bigger<br>community<br>impact.</p>
        <p class="sh-sub">Your organization workspace, all together.</p>
        <section class="sh-glance" aria-label="Today at a glance">
          <p class="sh-eyebrow">Today at a glance</p>
          <p class="sh-glance-hours" data-glance-hours></p>
          <address data-glance-location></address>
          <p class="sh-open"><span class="sh-dot" data-glance-dot></span><span data-glance-status></span></p>
        </section>
      </div>
      <p class="sh-foot">Hours. Locations. Community connections.</p>
    </aside>

    <section class="sh-main">
      <div class="sh-form">
        <p class="sh-step">Step 2 of 2 · Availability</p>
        <h1>Set your open hours.</h1>
        <p class="sh-lede">A weekly schedule your community can count on. You can adjust any date later.</p>
        <p class="sh-notice" role="alert" data-notice hidden></p>
        <select class="sh-tz" aria-label="Time zone">
          <option value="America/Los_Angeles">Pacific Time · Los Angeles</option>
          <option value="America/Denver">Mountain Time · Denver</option>
          <option value="America/Chicago">Central Time · Chicago</option>
          <option value="America/New_York">Eastern Time · New York</option>
        </select>
        <ul class="sh-week"></ul>
        <p class="sh-note">These hours apply at your organization’s default location. Date-specific changes won’t affect this schedule.</p>
        <div class="sh-buttons">
          <a class="sh-btn sh-back" href="${BACK_PAGE}">← Back to organization details</a>
          <button type="button" class="sh-btn primary" data-create disabled>Create organization account →</button>
        </div>
        <p class="sh-status" role="status" aria-live="polite"></p>
      </div>
    </section>`;
  content.replaceChildren(root);
  start(root);
}

// The hours belong to the signed-in organization, so nothing is editable
// until the session is confirmed.
async function start(root) {
  let organization;
  try {
    organization = await loadSession();
  } catch (error) {
    const notice = root.querySelector('[data-notice]');
    notice.textContent = `Couldn’t load your organization. ${error.message}`;
    notice.hidden = false;
    return;
  }
  if (!organization) {
    window.location.assign(loginPath());
    return;
  }
  initEditor(root, organization);
}

/* ------------------------------------------------------------------
   Editor
------------------------------------------------------------------- */
function initEditor(root, organization) {
  const draftKey = `${DRAFT_KEY_PREFIX}${organization.id}`;
  const draft = readDraft(draftKey);
  let state = clone(draft || DEFAULT_STATE);
  let saving = false;
  let ready = false; // don't write a draft until the user (or a restore) has actually set state

  const weekEl = root.querySelector('.sh-week');
  const tzEl = root.querySelector('.sh-tz');
  const statusEl = root.querySelector('.sh-status');
  const createBtn = root.querySelector('[data-create]');
  const glanceHours = root.querySelector('[data-glance-hours]');
  const glanceStatus = root.querySelector('[data-glance-status]');
  const glanceDot = root.querySelector('[data-glance-dot]');
  root.querySelector('[data-glance-location]').textContent =
    organization.location?.trim() || 'Add your location in organization details.';

  /* ---------- Time helpers ---------- */
  const pad = (n) => String(n).padStart(2, '0');
  const toMinutes = (hhmm) => {
    const [h, m] = hhmm.split(':').map(Number);
    return h * 60 + m;
  };
  const fromMinutes = (m) => `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
  function label(hhmm) {
    const [h, m] = hhmm.split(':').map(Number);
    return `${h % 12 || 12}:${pad(m)} ${h >= 12 ? 'pm' : 'am'}`;
  }
  // Every 30 minutes, plus 11:59 pm for end-of-day closing.
  const TIME_OPTIONS = [...Array.from({ length: 48 }, (_, i) => fromMinutes(i * 30)), '23:59'];

  /* ---------- Validation ---------- */
  function validate(s) {
    const errors = {};
    s.days.forEach((d, di) => {
      if (!d.is_open) return;
      const sorted = d.ranges
        .map((r, ri) => ({ ...r, ri }))
        .sort((a, b) => toMinutes(a.opens_at) - toMinutes(b.opens_at));
      sorted.forEach((r, i) => {
        if (toMinutes(r.closes_at) <= toMinutes(r.opens_at)) {
          errors[`${di}-${r.ri}`] = 'Closing time must be after opening time.';
        } else if (i > 0 && toMinutes(r.opens_at) < toMinutes(sorted[i - 1].closes_at)) {
          errors[`${di}-${r.ri}`] = 'This overlaps another time range.';
        }
      });
    });
    return errors;
  }

  /* ---------- "Today at a glance" card ---------- */
  function updateGlance() {
    let todayName;
    try {
      todayName = new Date().toLocaleDateString('en-US', { weekday: 'long', timeZone: state.timezone });
    } catch {
      todayName = new Date().toLocaleDateString('en-US', { weekday: 'long' });
    }
    const day = state.days[Math.max(DAYS.indexOf(todayName), 0)];
    const open = day.is_open && day.ranges.length > 0;
    const ranges = [...day.ranges].sort((a, b) => toMinutes(a.opens_at) - toMinutes(b.opens_at));
    glanceHours.textContent = open
      ? ranges.map((r) => `${label(r.opens_at)} – ${label(r.closes_at)}`).join(', ')
      : 'Closed';
    glanceHours.classList.toggle('long', ranges.length > 1);
    glanceStatus.textContent = open ? 'Open today' : 'Closed today';
    glanceDot.classList.toggle('off', !open);
  }

  /* ---------- Rendering ---------- */
  function timeSelect(value, onChange, aria, invalid) {
    const sel = document.createElement('select');
    sel.className = 'sh-time';
    sel.setAttribute('aria-label', aria);
    if (invalid) sel.setAttribute('aria-invalid', 'true');
    const values = TIME_OPTIONS.includes(value) ? TIME_OPTIONS : [...TIME_OPTIONS, value].sort();
    for (const t of values) {
      const o = document.createElement('option');
      o.value = t;
      o.textContent = label(t);
      o.selected = t === value;
      sel.append(o);
    }
    sel.addEventListener('change', () => onChange(sel.value));
    return sel;
  }

  function iconButton(text, ariaLabel, onClick, disabled = false) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'sh-icon-btn';
    b.textContent = text;
    b.setAttribute('aria-label', ariaLabel);
    b.disabled = disabled;
    b.addEventListener('click', onClick);
    return b;
  }

  function render() {
    const errors = validate(state);
    weekEl.replaceChildren();

    state.days.forEach((day, di) => {
      const name = DAYS[day.day_of_week];
      const li = document.createElement('li');
      li.className = 'sh-day';

      const head = document.createElement('div');
      head.className = 'sh-day-head';
      const sw = document.createElement('label');
      sw.className = 'sh-switch';
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = day.is_open;
      cb.setAttribute('aria-label', `${name} open`);
      cb.addEventListener('change', () => {
        ready = true;
        day.is_open = cb.checked;
        if (day.is_open && day.ranges.length === 0) day.ranges.push({ opens_at: '09:00', closes_at: '17:00' });
        render();
      });
      const track = document.createElement('span');
      track.className = 'track';
      sw.append(cb, track);
      const nm = document.createElement('span');
      nm.className = 'sh-day-name';
      const longName = document.createElement('span');
      longName.className = 'sh-day-long';
      longName.textContent = name;
      const shortName = document.createElement('span');
      shortName.className = 'sh-day-short';
      shortName.setAttribute('aria-hidden', 'true');
      shortName.textContent = name.slice(0, 3);
      nm.append(longName, shortName);
      head.append(sw, nm);

      const right = document.createElement('div');
      if (!day.is_open) {
        right.className = 'sh-closed';
        right.textContent = 'Closed';
      } else {
        right.className = 'sh-ranges';
        day.ranges.forEach((r, ri) => {
          const row = document.createElement('div');
          row.className = 'sh-range';
          const msg = errors[`${di}-${ri}`];

          const dash = document.createElement('span');
          dash.className = 'sh-dash';
          dash.textContent = '–';

          const actions = document.createElement('div');
          actions.className = 'sh-actions-col';
          if (day.ranges.length > 1) {
            actions.append(
              iconButton('−', `Remove time range ${ri + 1} on ${name}`, () => {
                ready = true;
                day.ranges.splice(ri, 1);
                render();
              })
            );
          }
          if (ri === day.ranges.length - 1) {
            actions.append(
              iconButton(
                '+',
                `Add another time range on ${name}`,
                () => {
                  ready = true;
                  const prev = day.ranges[day.ranges.length - 1];
                  const start = toMinutes(prev.closes_at) + 60;
                  day.ranges.push(
                    start >= 22 * 60
                      ? { opens_at: '18:00', closes_at: '20:00' }
                      : { opens_at: fromMinutes(start), closes_at: fromMinutes(Math.min(start + 120, 23 * 60 + 30)) }
                  );
                  render();
                },
                day.ranges.length >= MAX_RANGES_PER_DAY
              )
            );
          }

          row.append(
            timeSelect(r.opens_at, (v) => { ready = true; r.opens_at = v; render(); }, `${name} opens`, !!msg),
            dash,
            timeSelect(r.closes_at, (v) => { ready = true; r.closes_at = v; render(); }, `${name} closes`, !!msg),
            actions
          );
          if (msg) {
            const p = document.createElement('p');
            p.className = 'sh-error';
            p.textContent = msg;
            row.append(p);
          }
          right.append(row);
        });
      }

      li.append(head, right);
      weekEl.append(li);
    });

    tzEl.value = state.timezone;
    createBtn.disabled = saving || Object.keys(errors).length > 0;
    createBtn.textContent = saving ? 'Creating…' : 'Create organization account →';
    updateGlance();
    if (ready) store('set', draftKey, JSON.stringify(state));
  }

  function setStatus(msg, kind = '') {
    statusEl.textContent = msg;
    statusEl.className = 'sh-status' + (kind ? ` ${kind}` : '');
  }

  /* ---------- Server calls ---------- */
  function signInAgain(error) {
    if (!(error instanceof ApiError) || error.status !== 401) return false;
    window.location.assign(loginPath());
    return true;
  }

  function normalize(data) {
    const byDay = new Map((data.days || []).map((d) => [d.day_of_week, d]));
    return {
      timezone: data.timezone || DEFAULT_STATE.timezone,
      days: DAYS.map((_, i) => {
        const d = byDay.get(i);
        const open = !!(d && d.is_open && d.ranges && d.ranges.length);
        return { day_of_week: i, is_open: open, ranges: open ? clone(d.ranges) : [] };
      }),
    };
  }

  // If this organization already has saved hours (and there's no unsaved draft), show them.
  async function load() {
    if (draft) return;
    try {
      const data = await api(API_URL);
      if (data.configured === false) return; // brand-new organization: keep the default schedule
      state = normalize(data);
      render();
    } catch (error) {
      if (signInAgain(error)) return;
      setStatus(`Couldn’t load your saved hours, so a default schedule is shown. ${error.message}`, 'bad');
    }
  }

  async function createAccount() {
    if (saving || Object.keys(validate(state)).length) return;
    saving = true;
    setStatus('');
    render();
    try {
      await api(API_URL, { method: 'PUT', body: state });
      store('remove', draftKey);
      window.location.assign(NEXT_PAGE);
    } catch (error) {
      if (signInAgain(error)) return;
      saving = false;
      setStatus(error.status > 0 && error.status < 500 ? error.message : SAVE_FAILED, 'bad');
      render();
    }
  }

  /* ---------- Wire up ---------- */
  tzEl.addEventListener('change', () => {
    ready = true;
    state.timezone = tzEl.value;
    render();
  });
  createBtn.addEventListener('click', createAccount);

  render();
  load();
}