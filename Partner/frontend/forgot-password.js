import { mountAuthPage } from './auth-ui.js';
import { LOGIN_PAGE } from './portal-api.js';

// There is no password-reset email service yet. A VillageHub admin resets
// partner passwords with set_organization_password (see backend/README.md).
const body = mountAuthPage({
  eyebrow: 'Account help',
  title: 'Forgot your password?',
  lede: 'Password resets are handled by the VillageHub team for now.',
});

body.innerHTML = `
  <section class="au-alert info" aria-label="How to reset your password">
    Contact your VillageHub administrator and tell them the organization email you log in with.
    They will set a new password for you, and you can then log in with it.
  </section>
  <div class="au-actions">
    <a class="au-btn primary" href="${LOGIN_PAGE}">← Back to log in</a>
    <a class="au-btn" href="/create-account">Create an organization account</a>
  </div>`;
