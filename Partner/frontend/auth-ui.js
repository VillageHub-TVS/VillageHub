// Partner/frontend/auth-ui.js
// Shared layout and form fields for the signed-out pages (log in, create
// account, forgot password). On wide screens the green brand panel sits on
// the left, like set-operating-hours.js; on narrow screens the page matches
// the phone designs: cream background, brand mark on top.

const styles = `
  :root {
    --au-green: #2a5e4f; --au-primary: #03614e; --au-primary-dark: #02503f; --au-ink: #1e3a31;
    --au-muted: #66746d; --au-line: #dfe4dd; --au-tint: #e2ebe2; --au-cream: #f7f7f1; --au-error: #a63d2f;
  }
  * { box-sizing: border-box; }
  body {
    min-width: 320px; margin: 0; background: var(--au-cream); color: var(--au-ink);
    font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
  }
  .au-root { min-height: 100vh; }
  .au { display: grid; grid-template-columns: minmax(300px, 33.5%) 1fr; min-height: 100vh; }
  .au p { margin: 0; }
  .au button, .au input, .au select { font: inherit; color: inherit; }
  .au :focus-visible { outline: 2px solid var(--au-primary); outline-offset: 2px; }

  .au-panel {
    display: flex; flex-direction: column; justify-content: space-between; gap: 32px;
    padding: 40px 45px 28px; background: var(--au-green); color: #fff;
  }
  .au-brand { display: flex; align-items: center; gap: 12px; color: inherit; font-size: 16px; font-weight: 600; text-decoration: none; }
  .au-mark {
    display: grid; width: 24px; height: 36px; place-items: center; border-radius: 6px;
    background: #f7e889; color: var(--au-green); font-size: 14px; font-weight: 800;
  }
  .au-tagline { margin-top: 28px !important; font-size: 11px; opacity: .9; }
  .au-headline { font-size: 34px; font-weight: 600; line-height: 1.35; letter-spacing: -0.01em; }
  .au-sub { margin-top: 18px !important; font-size: 14px; }
  .au-panel-foot { font-size: 11px; }

  .au-main { display: flex; align-items: center; justify-content: center; padding: 48px 32px; }
  .au-form { display: flex; width: 100%; max-width: 420px; flex-direction: column; }
  .au-form > .au-brand { display: none; margin-bottom: 28px; color: var(--au-ink); }
  .au-eyebrow { color: var(--au-primary); font-size: 11px; font-weight: 700; letter-spacing: .04em; text-transform: uppercase; }
  .au-form h1 { margin: 12px 0 10px; font-size: 30px; font-weight: 600; line-height: 1.15; letter-spacing: -0.01em; }
  .au-lede { color: var(--au-muted); font-size: 14px; line-height: 1.5; }
  .au-body { display: grid; gap: 22px; margin-top: 26px; }

  .au-card { display: none; padding: 22px 20px; border-radius: 16px; background: var(--au-tint); }
  .au-card-title { font-size: 21px; font-weight: 600; line-height: 1.45; }
  .au-card-text { margin-top: 14px !important; color: var(--au-muted); font-size: 12px; }

  .au-fields { display: grid; gap: 20px; }
  .au-field { display: grid; gap: 9px; }
  .au-label { font-size: 13px; font-weight: 500; }
  .au-input {
    width: 100%; min-height: 48px; padding: 12px 14px; border: 1px solid var(--au-line); border-radius: 8px;
    background: #fff; font-size: 14px;
  }
  .au-input::placeholder { color: #8a948f; }
  .au-input[aria-invalid="true"] { border-color: var(--au-error); }
  select.au-input {
    appearance: none; -webkit-appearance: none; padding-right: 36px; cursor: pointer;
    background: #fff url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath d='M1 1l4 4 4-4' fill='none' stroke='%231e3a31' stroke-width='1.5'/%3E%3C/svg%3E") no-repeat right 14px center;
  }
  select.au-input:invalid { color: #8a948f; }
  .au-password { position: relative; }
  .au-password .au-input { padding-right: 68px; }
  .au-toggle {
    position: absolute; top: 50%; right: 8px; padding: 6px 8px; border: 0; border-radius: 6px;
    background: transparent; color: var(--au-primary) !important; cursor: pointer; font-size: 12px !important;
    font-weight: 650; transform: translateY(-50%);
  }
  .au-toggle:hover { background: var(--au-tint); }
  .au-hint { color: var(--au-muted); font-size: 11px; }
  .au-field-error { color: var(--au-error); font-size: 12px; }
  .au-field-error:empty { display: none; }

  .au-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; font-size: 13px; }
  .au-check { display: flex; align-items: center; gap: 8px; cursor: pointer; }
  .au-check input { width: 15px; height: 15px; margin: 0; accent-color: var(--au-primary); }
  .au-link { color: var(--au-primary); font-weight: 650; text-decoration: none; }
  .au-link:hover { text-decoration: underline; }
  .au-inline-button {
    margin-left: 6px; padding: 0; border: 0; background: none; color: var(--au-primary) !important;
    cursor: pointer; font-size: inherit !important; font-weight: 650; text-decoration: underline;
  }
  .au-center { text-align: center; font-size: 13px; }

  .au-actions { display: grid; gap: 14px; }
  .au-btn {
    display: flex; width: 100%; min-height: 50px; align-items: center; justify-content: center; gap: 8px;
    padding: 12px 16px; border: 1px solid var(--au-line); border-radius: 10px; background: #fff;
    color: var(--au-primary) !important; cursor: pointer; font-size: 15px !important; font-weight: 600;
    text-align: center; text-decoration: none;
  }
  .au-btn:hover { background: #f1f6f2; }
  .au-btn.primary { border-color: var(--au-primary); background: var(--au-primary); color: #fff !important; }
  .au-btn.primary:hover { background: var(--au-primary-dark); }
  .au-btn[disabled] { cursor: not-allowed; opacity: .6; }
  .au-alert { padding: 10px 12px; border-radius: 8px; background: #fbeeea; color: var(--au-error); font-size: 13px; }
  .au-alert.info { background: var(--au-tint); color: var(--au-ink); }
  .au-alert[hidden] { display: none; }
  .au-foot { display: none; margin-top: 48px !important; color: var(--au-muted); font-size: 11px; }

  @media (max-width: 900px) {
    .au { grid-template-columns: 1fr; }
    .au-panel { display: none; }
    .au-main { align-items: flex-start; padding: 28px 24px 32px; }
    .au-form { max-width: 520px; min-height: calc(100vh - 60px); }
    .au-form > .au-brand, .au-card { display: flex; }
    .au-card { flex-direction: column; }
    .au-foot { display: block; margin-top: auto !important; padding-top: 48px; }
  }
`;

const ARROW = '<svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8h10M9 4l4 4-4 4"/></svg>';

const BRAND_HTML = '<span class="au-mark" aria-hidden="true">P</span><span>Partner portal</span>';
export const HEADLINE = ['A little coordination.', 'A bigger community impact.'];
export const HEADLINE_SUB = 'Your organization workspace, all together.';
export const FOOTNOTE = 'For organizations supporting their communities.';

export function arrowLabel(text) {
  return `<span>${text}</span>${ARROW}`;
}

let fieldCount = 0;

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/**
 * A labelled input, select (when `options` is given), or password field with a
 * Show/Hide toggle (when `type` is "password").
 * Returns { element, input, setError(message) }.
 */
export function createField({ label, name, type = 'text', autocomplete, placeholder, hint, options, required = true }) {
  fieldCount += 1;
  const id = `au-${name}-${fieldCount}`;
  const element = el('div', 'au-field');
  const labelEl = el('label', 'au-label', label);
  labelEl.htmlFor = id;

  let input;
  if (options) {
    input = el('select', 'au-input');
    const prompt = el('option', '', placeholder);
    prompt.value = '';
    prompt.disabled = true;
    prompt.selected = true;
    input.append(prompt, ...options.map((option) => {
      const node = el('option', '', option);
      node.value = option;
      return node;
    }));
  } else {
    input = el('input', 'au-input');
    input.type = type;
    if (placeholder) input.placeholder = placeholder;
  }
  input.id = id;
  input.name = name;
  input.required = required;
  if (autocomplete) input.autocomplete = autocomplete;

  const describedBy = [];
  let control = input;
  if (type === 'password') {
    control = el('div', 'au-password');
    const toggle = el('button', 'au-toggle', 'Show');
    toggle.type = 'button';
    toggle.setAttribute('aria-controls', id);
    toggle.setAttribute('aria-pressed', 'false');
    toggle.setAttribute('aria-label', `Show ${label.toLowerCase()}`);
    toggle.addEventListener('click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      toggle.textContent = show ? 'Hide' : 'Show';
      toggle.setAttribute('aria-pressed', String(show));
      toggle.setAttribute('aria-label', `${show ? 'Hide' : 'Show'} ${label.toLowerCase()}`);
    });
    control.append(input, toggle);
  }

  element.append(labelEl, control);
  let hintEl;
  if (hint) {
    hintEl = el('p', 'au-hint', hint);
    hintEl.id = `${id}-hint`;
    describedBy.push(hintEl.id);
    element.append(hintEl);
  }
  const errorEl = el('p', 'au-field-error');
  errorEl.id = `${id}-error`;
  describedBy.push(errorEl.id);
  element.append(errorEl);
  input.setAttribute('aria-describedby', describedBy.join(' '));

  return {
    element,
    input,
    setHint(text) {
      if (hintEl) hintEl.textContent = text;
    },
    setError(message) {
      errorEl.textContent = message || '';
      if (message) input.setAttribute('aria-invalid', 'true');
      else input.removeAttribute('aria-invalid');
    },
  };
}

export function createAlert() {
  const alert = el('p', 'au-alert');
  alert.setAttribute('role', 'alert');
  alert.hidden = true;
  return {
    element: alert,
    show(message, kind = 'error') {
      alert.textContent = message;
      alert.className = kind === 'info' ? 'au-alert info' : 'au-alert';
      alert.hidden = !message;
    },
    hide() {
      alert.hidden = true;
      alert.textContent = '';
    },
  };
}

// The tinted "A little coordination" card from the phone design. Hidden on
// wide screens, where the brand panel already says it.
export function createHeadlineCard() {
  const card = el('section', 'au-card');
  card.setAttribute('aria-label', 'About the partner portal');
  const title = el('p', 'au-card-title');
  title.append(HEADLINE[0], document.createElement('br'), HEADLINE[1]);
  card.append(title, el('p', 'au-card-text', HEADLINE_SUB));
  return card;
}

/** Renders the page shell and returns the element that holds the page body. */
export function mountAuthPage({ eyebrow, title, lede }) {
  const style = document.createElement('style');
  style.textContent = styles;
  document.head.append(style);

  const content = document.querySelector('#page-content');
  if (!content) throw new Error('Missing #page-content.');
  content.className = 'au-root';

  const root = el('div', 'au');
  root.innerHTML = `
    <aside class="au-panel">
      <div>
        <div class="au-brand">${BRAND_HTML}</div>
        <p class="au-tagline">${FOOTNOTE}</p>
      </div>
      <div>
        <p class="au-headline">A little<br>coordination.<br>A bigger<br>community<br>impact.</p>
        <p class="au-sub">${HEADLINE_SUB}</p>
      </div>
      <p class="au-panel-foot">Hours. Locations. Community connections.</p>
    </aside>
    <section class="au-main">
      <div class="au-form">
        <div class="au-brand">${BRAND_HTML}</div>
        <p class="au-eyebrow"></p>
        <h1></h1>
        <p class="au-lede"></p>
        <div class="au-body"></div>
        <p class="au-foot">${FOOTNOTE}</p>
      </div>
    </section>`;
  root.querySelector('.au-eyebrow').textContent = eyebrow;
  root.querySelector('h1').textContent = title;
  root.querySelector('.au-lede').textContent = lede;
  content.replaceChildren(root);
  return root.querySelector('.au-body');
}
