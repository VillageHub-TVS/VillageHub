export function mountPartnerEntry(panel, { signup = false } = {}) {
  const page = document.querySelector('#page-content');
  page.className = signup ? 'partner-login partner-signup' : 'partner-login';
  page.innerHTML = `
  <aside class="login-intro" aria-label="About the partner portal">
    <header>
      <div class="login-brand"><span aria-hidden="true">P</span>Partner portal</div>
      <p>For organizations supporting their communities.</p>
    </header>
    <div class="login-intro-content">
      <h2>A little coordination.<br>A bigger community impact.</h2>
      <p>Your organization workspace, all together.</p>
    </div>
    <p class="login-intro-footer">Hours. Locations. Community connections.</p>
  </aside>
  <section class="login-main" aria-labelledby="login-title">
    <div class="login-panel">${panel}</div>
  </section>
`;

  const password = page.querySelector('#login-password');
  const toggle = page.querySelector('#login-toggle-password');
  toggle.addEventListener('click', () => {
    const showPassword = password.type === 'password';
    password.type = showPassword ? 'text' : 'password';
    toggle.textContent = showPassword ? 'Hide' : 'Show';
    toggle.setAttribute('aria-label', showPassword ? 'Hide password' : 'Show password');
  });

  const style = document.createElement('style');
  style.textContent = `
  :root { color: #173f36; background: #fff; font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif; }
  * { box-sizing: border-box; }
  body { margin: 0; }
  .partner-login { display: grid; grid-template-columns: 1fr 2fr; min-height: 100vh; }
  .login-intro {
    display: flex; flex-direction: column; justify-content: space-between; gap: 36px;
    padding: clamp(24px, 4vw, 64px); background: #055d4e; color: #fff;
  }
  .login-brand { display: flex; align-items: center; gap: 10px; font-size: 16px; font-weight: 700; }
  .login-brand span {
    display: grid; width: 24px; height: 36px; place-items: center;
    border-radius: 6px; background: #f5e58a; color: #055d4e;
  }
  .login-intro header p { margin: 25px 0 0; }
  .login-intro header p, .login-intro-footer { color: #e6f3ef; font-size: 11px; }
  .login-intro-content h2 { max-width: 12ch; margin: 0; font-size: clamp(28px, 3vw, 48px); line-height: 1.32; }
  .login-intro-content > p { margin: 22px 0 18px; color: #e6f3ef; font-size: 14px; }
  .login-eyebrow { margin: 0; color: #005d4e; font-size: 10px; font-weight: 750; text-transform: uppercase; }
  .login-intro-footer { margin: 0; }
  .login-main { display: grid; place-items: center; padding: 40px 24px; }
  .login-panel { width: min(100%, clamp(360px, 33.3vw, 460px)); }
  .login-panel h1 { margin: 10px 0 8px; font-size: clamp(26px, 2.4vw, 36px); line-height: 1.15; }
  .login-description { margin: 0 0 22px; color: #526961; font-size: 13px; line-height: 1.5; }
  .login-fields, .login-actions { display: grid; gap: 18px; }
  .login-fields label { display: block; margin-bottom: 7px; font-size: 12px; font-weight: 550; }
  .login-fields input:not([type="checkbox"]), .login-fields select {
    width: 100%; min-height: 42px; padding: 10px 12px; border: 1px solid #d6e1da;
    border-radius: 8px; background: #fff; color: inherit; font: inherit; font-size: 13px;
  }
  .login-fields input::placeholder { color: #526961; }
  .login-password-field { position: relative; }
  .login-password-field input:not([type="checkbox"]) { padding-right: 64px; }
  .login-panel button { padding: 0; border: 0; background: transparent; color: #005d4e; font: inherit; font-size: 11px; font-weight: 650; }
  #login-toggle-password { position: absolute; inset: 0 0 0 auto; padding: 0 12px; cursor: pointer; }
  .login-options { display: flex; justify-content: space-between; align-items: center; gap: 12px; color: #526961; }
  .login-options label { display: flex; align-items: center; gap: 6px; margin: 0; }
  .login-options input { margin: 0; }
  .login-options button:disabled { color: inherit; }
  .login-actions { margin-top: 18px; }
  .login-actions a {
    display: flex; min-height: 42px; align-items: center; justify-content: center; gap: 7px;
    padding: 10px; border: 1px solid #d6e1da; border-radius: 8px; color: #005d4e;
    font-size: 12px; font-weight: 650; text-align: center; text-decoration: none;
  }
  .login-actions a:hover { background: #f0f6f2; }
  .login-actions .login-primary { border-color: #005d4e; background: #005d4e; color: #fff; }
  .login-actions .login-primary:hover { background: #004e42; }
  .login-note { margin: 20px 0 0; color: #526961; font-size: 11px; }
  .partner-signup .login-panel { width: min(100%, clamp(390px, 45vw, 540px)); }
  .signup-fields { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 16px; }
  .signup-wide { grid-column: 1 / -1; }
  .signup-fields select:invalid { color: #526961; }
  #signup-password-hint { margin: 12px 0 0; color: #526961; font-size: 11px; }
  .login-panel .signup-continue {
    min-height: 42px; padding: 10px; border-radius: 8px; background: #005d4e;
    color: #fff; cursor: pointer; font-size: 12px;
  }
  .login-panel .signup-continue:hover { background: #004e42; }
  .signup-back { margin: 16px 0 0; text-align: center; font-size: 12px; }
  .signup-back a { color: #005d4e; text-decoration: none; }
  .signup-back a:hover { text-decoration: underline; }
  @media (max-width: 480px) { .signup-fields { grid-template-columns: 1fr; } }
  @media (max-width: 680px) {
    .partner-login { grid-template-columns: 1fr; }
    .login-intro { gap: 0; padding: 20px 24px; }
    .login-intro header p { margin-top: 10px; }
    .login-intro-content, .login-intro-footer { display: none; }
    .login-main { align-items: start; padding-top: 32px; }
  }
`;
  document.head.append(style);
  return page;
}
