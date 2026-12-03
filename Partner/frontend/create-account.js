import { partnerPageUrl } from './sidebar.js';
import { mountPartnerEntry } from './partner-entry.js';

const page = mountPartnerEntry(`
  <p class="login-eyebrow">Step 1 of 2 · Organization details</p>
  <h1 id="login-title">Let’s get you set up.</h1>
  <p class="login-description">Tell your community who you are and how to reach you.</p>
  <form class="login-fields signup-fields" action="${partnerPageUrl('/set-operating-hours')}">
    <div>
      <label for="signup-name">Organization name</label>
      <input id="signup-name" autocomplete="organization" placeholder="Community Support Network" required>
    </div>
    <div>
      <label for="signup-type">Organization type</label>
      <select id="signup-type" required>
        <option value="" disabled selected>Select organization type</option>
        <option>Community organization</option>
        <option>Nonprofit</option>
        <option>Government agency</option>
        <option>Other</option>
      </select>
    </div>
    <div class="signup-wide">
      <label for="signup-location">Location</label>
      <input id="signup-location" autocomplete="street-address" placeholder="12345 Whatever St., Richmond, CA 91234" required>
    </div>
    <div>
      <label for="signup-phone">Phone number</label>
      <input id="signup-phone" type="tel" autocomplete="tel" placeholder="+12345678910" required>
    </div>
    <div>
      <label for="signup-email">Organization email</label>
      <input id="signup-email" type="email" autocomplete="email" placeholder="partner@example.com" required>
    </div>
    <div class="signup-wide">
      <label for="login-password">Create password</label>
      <div class="login-password-field">
        <input id="login-password" type="password" autocomplete="new-password" minlength="8" pattern=".*[0-9].{0,}" aria-describedby="signup-password-hint" required>
        <button type="button" id="login-toggle-password" aria-controls="login-password" aria-label="Show password">Show</button>
      </div>
      <p id="signup-password-hint">Use at least 8 characters, including a number.</p>
    </div>
    <button class="signup-continue signup-wide" type="submit">Continue to operating hours <span aria-hidden="true">→</span></button>
  </form>
  <p class="signup-back"><a href="${partnerPageUrl('/login')}">Already have an account? Log in</a></p>
`, { signup: true });

page.querySelector('form').addEventListener('submit', (event) => {
  event.preventDefault();
  window.location.assign(event.currentTarget.action);
});
