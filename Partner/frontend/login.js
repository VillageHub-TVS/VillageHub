import { partnerPageUrl } from './sidebar.js';
import { mountPartnerEntry } from './partner-entry.js';

mountPartnerEntry(`
      <p class="login-eyebrow">Welcome back</p>
      <h1 id="login-title">Good to see you.</h1>
      <p class="login-description">Manage your hours, locations, and community connections in one place.</p>
      <div class="login-fields">
        <div>
          <label for="login-email">Organization email</label>
          <input id="login-email" type="email" autocomplete="username" placeholder="partner@example.com">
        </div>
        <div>
          <label for="login-password">Password</label>
          <div class="login-password-field">
            <input id="login-password" type="password" autocomplete="current-password">
            <button type="button" id="login-toggle-password" aria-controls="login-password" aria-label="Show password">Show</button>
          </div>
        </div>
        <div class="login-options">
          <label><input type="checkbox" disabled> Remember me</label>
          <button type="button" disabled>Forgot password?</button>
        </div>
      </div>
      <div class="login-actions">
        <a class="login-primary" href="${partnerPageUrl('/overview')}">Log in <span aria-hidden="true">→</span></a>
        <a href="${partnerPageUrl('/create-account')}">Create an organization account</a>
      </div>
      <p class="login-note">For organizations supporting their communities.</p>
`);
