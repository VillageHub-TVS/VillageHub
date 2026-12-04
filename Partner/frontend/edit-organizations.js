import { mountSidebar, partnerPageUrl } from './sidebar.js';
import { defaultTimezone, formatDate, getScheduleDays, org, workspacePageStyles } from './calendar-schedule.js';

mountSidebar();

const page = document.querySelector('#page-content');
const detailsUrl = partnerPageUrl('/organization-detail');
const hoursUrl = `/set-operating-hours?${new URLSearchParams({ org })}`;
page.innerHTML = `
  <div class="workspace-header">
    <span>Partner workspace / <a href="${detailsUrl}">Organization</a> / Edit details</span>
    <span>${formatDate(getScheduleDays(defaultTimezone)[0], true)}</span>
  </div>
  <h1>Edit organization details</h1>
  <p class="workspace-intro">Update your organization information, contact details, and account password.</p>
  <div class="edit-org-layout">
    <form class="edit-org-card edit-org-form" aria-labelledby="public-info-title">
      <h2 id="public-info-title">Public organization information</h2>
      <div class="edit-org-fields">
        <label>Organization name
          <input id="edit-org-name" autocomplete="organization" value="Community Support Network" required>
        </label>
        <label>Organization type
          <select id="edit-org-type" required>
            <option>Community organization</option><option>Nonprofit</option>
            <option>Government agency</option><option>Other</option>
          </select>
        </label>
        <label class="edit-org-wide">Location
          <input autocomplete="street-address" value="12345 Whatever St., Richmond, CA 91234">
        </label>
        <label>Phone number
          <input type="tel" autocomplete="tel" value="+12345678910">
        </label>
        <label>Organization email
          <input type="email" autocomplete="email" value="helloparty@gmail.com" required>
        </label>
      </div>
      <h2 id="edit-password-title">Change password (optional)</h2>
      <p class="edit-org-hint">Leave these fields blank to keep your current password.</p>
      <div class="edit-org-fields">
        <label class="edit-org-wide">Current password
          <input type="password" autocomplete="current-password" placeholder="Enter current password">
        </label>
        <label>New password
          <input type="password" autocomplete="new-password" placeholder="Enter new password" aria-describedby="edit-password-hint">
        </label>
        <label>Confirm new password
          <input type="password" autocomplete="new-password" placeholder="Re-enter new password">
        </label>
      </div>
      <p id="edit-password-hint" class="edit-org-hint">Use at least 8 characters, including a number.</p>
      <div class="edit-org-actions">
        <a class="edit-org-button" href="${detailsUrl}">Cancel</a>
        <button class="edit-org-button edit-org-primary" type="submit">Save organization details</button>
      </div>
      <p id="edit-org-status" role="status"></p>
    </form>
    <aside class="edit-org-aside">
      <section class="edit-org-card edit-org-preview" aria-labelledby="edit-preview-title">
        <h2 id="edit-preview-title">Your public details</h2>
        <p>Preview of the information your community sees.</p>
        <h3 id="edit-preview-name"></h3>
        <p id="edit-preview-type"></p>
        <p>Food banks · Housing support · Resources</p>
      </section>
      <section class="edit-org-card" aria-labelledby="edit-hours-title">
        <h2 id="edit-hours-title">Operating hours</h2>
        <p>Manage your regular hours separately from your contact information.</p>
        <a class="edit-org-button" href="${hoursUrl}">Manage weekly hours</a>
      </section>
    </aside>
  </div>
`;

const style = document.createElement('style');
style.textContent = `
  ${workspacePageStyles('edit-organizations')}
  .edit-org-layout { display: grid; grid-template-columns: minmax(0, 2.32fr) minmax(0, 1fr); align-items: start; gap: 20px; }
  .edit-org-aside { display: grid; gap: 18px; }
  .edit-org-card { padding: 21px; border-radius: 14px; background: #fff; overflow-wrap: anywhere; }
  .edit-org-card h2 { margin: 0; font-size: 17px; font-weight: 650; }
  .edit-org-fields, .edit-org-actions { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px 16px; }
  .edit-org-fields { margin-top: 16px; }
  .edit-org-wide { grid-column: 1 / -1; }
  .edit-org-fields label { display: grid; gap: 6px; font-size: 12px; }
  .edit-org-fields input, .edit-org-fields select {
    width: 100%; min-width: 0; min-height: 40px; padding: 9px 11px; border: 1px solid #d6e1da;
    border-radius: 8px; background: #fff; color: #405c54; font: inherit;
  }
  .edit-org-fields input::placeholder { color: #526961; }
  #edit-password-title { margin-top: 22px; }
  .edit-org-hint { margin: 6px 0 0; color: #526961; font-size: 11px; }
  .edit-org-actions { margin-top: 16px; }
  .edit-org-button {
    display: flex; align-items: center; justify-content: center; min-height: 40px; padding: 8px 10px;
    border: 1px solid #d6e1da; border-radius: 8px; background: #fff; color: #005d4e;
    font: inherit; font-size: 12px; font-weight: 650; text-align: center; text-decoration: none; cursor: pointer;
  }
  .edit-org-button:hover { background: #f0f6f2; }
  .edit-org-primary { border-color: #005d4e; background: #005d4e; color: #fff; }
  .edit-org-primary:hover { background: #004e42; }
  .edit-org-preview { background: #e3eee6; }
  .edit-org-aside p { margin: 16px 0; color: #526961; line-height: 1.5; }
  .edit-org-preview h3 { margin: 16px 0 0; font-size: 15px; }
  .edit-org-preview p:last-child { margin-bottom: 0; font-size: 11px; }
  #edit-preview-type { color: #005d4e; }
  #edit-org-status { margin: 12px 0 0; color: #526961; }
  #edit-org-status:empty { display: none; }
  @media (max-width: 880px) { .edit-org-layout { grid-template-columns: minmax(0, 1fr); } }
  @media (max-width: 480px) { .edit-org-fields, .edit-org-actions { grid-template-columns: 1fr; } }
`;
document.head.append(style);

const name = page.querySelector('#edit-org-name');
const type = page.querySelector('#edit-org-type');
const previewName = page.querySelector('#edit-preview-name');
const previewType = page.querySelector('#edit-preview-type');

function updatePreview() {
  previewName.textContent = name.value.trim() || 'Organization name';
  previewType.textContent = type.value;
}

name.addEventListener('input', updatePreview);
type.addEventListener('change', updatePreview);
updatePreview();

page.querySelector('form').addEventListener('submit', (event) => {
  event.preventDefault();
  page.querySelector('#edit-org-status').textContent = 'Saving organization details and changing passwords are unavailable in the demo.';
});
