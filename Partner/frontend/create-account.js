// Partner/frontend/create-account.js
// Signup step 1 of 2: organization details. Submitting creates the account and
// signs the partner in, so step 2 (set-operating-hours.js) saves hours for the
// session's organization. When a signed-in partner comes back here ("Back to
// organization details"), the form is filled from the server, the password
// field is removed, and submitting updates the organization instead. The
// password is never kept in the browser.

import { arrowLabel, createAlert, createField, mountAuthPage } from './auth-ui.js';
import { ORGANIZATION_TYPES, PASSWORD_HINT, validateOrganizationDetails } from './organization-fields.js';
import { api, loadSession, logout } from './portal-api.js';

const NEXT_PAGE = '/set-operating-hours';
const DETAIL_FIELDS = ['name', 'category', 'location', 'phone_number', 'email'];
const FIELD_NAMES = [...DETAIL_FIELDS, 'password'];

const body = mountAuthPage({
  eyebrow: 'Step 1 of 2 · Organization details',
  title: 'Let’s get you set up.',
  lede: 'Tell your community who you are and how to reach you.',
});

const fields = {
  name: createField({
    label: 'Organization name', name: 'name', autocomplete: 'organization', placeholder: 'Community Support Network',
  }),
  category: createField({
    label: 'Organization type', name: 'category', placeholder: 'Select organization type', options: ORGANIZATION_TYPES,
  }),
  location: createField({
    label: 'Location', name: 'location', autocomplete: 'street-address',
    placeholder: '12345 Whatever St., Richmond, CA 91234',
  }),
  phone_number: createField({
    label: 'Phone number', name: 'phone_number', type: 'tel', autocomplete: 'tel', placeholder: '+12345678910',
  }),
  email: createField({
    label: 'Organization email', name: 'email', type: 'email', autocomplete: 'email', placeholder: 'helloparty@gmail.com',
  }),
  password: createField({
    label: 'Create password', name: 'password', type: 'password', autocomplete: 'new-password', hint: PASSWORD_HINT,
  }),
};

const form = document.createElement('form');
form.className = 'au-fields';
form.noValidate = true;

const signedInNote = createAlert();
signedInNote.element.setAttribute('role', 'status');
const alert = createAlert();

const submit = document.createElement('button');
submit.type = 'submit';
submit.className = 'au-btn primary';
submit.innerHTML = arrowLabel('Continue to operating hours');
submit.disabled = true;

const loginLink = document.createElement('p');
loginLink.className = 'au-center';
loginLink.innerHTML = '<a class="au-link" href="/login">Already have an account? Log in</a>';

const actions = document.createElement('div');
actions.className = 'au-actions';
actions.append(submit, loginLink);

form.append(signedInNote.element, ...FIELD_NAMES.map((name) => fields[name].element), alert.element, actions);
body.append(form);

let organization = null;
let submitting = false;

function activeFields() {
  return organization ? DETAIL_FIELDS : FIELD_NAMES;
}

function showSignedIn(current) {
  organization = current;
  for (const name of DETAIL_FIELDS) {
    fields[name].input.value = current[name] ?? '';
  }
  // An existing type that is no longer offered stays unselected, so it must be picked again.
  if (!ORGANIZATION_TYPES.includes(current.category)) fields.category.input.value = '';
  fields.password.element.remove();

  signedInNote.show(`You are signed in as ${current.email}. Changes update your organization.`, 'info');
  const switchAccount = document.createElement('button');
  switchAccount.type = 'button';
  switchAccount.className = 'au-inline-button';
  switchAccount.textContent = 'Log out';
  switchAccount.addEventListener('click', async () => {
    switchAccount.disabled = true;
    try {
      await logout();
      window.location.assign('/create-account');
    } catch (error) {
      switchAccount.disabled = false;
      alert.show(error.message);
    }
  });
  signedInNote.element.append(switchAccount);
  loginLink.hidden = true;
}

function showErrors(errors) {
  let first = null;
  for (const name of activeFields()) {
    fields[name].setError(errors[name]);
    if (errors[name] && !first) first = fields[name].input;
  }
  first?.focus();
  return first !== null;
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (submitting) return;
  alert.hide();

  const input = Object.fromEntries(activeFields().map((name) => [name, fields[name].input.value]));
  const { values, errors } = validateOrganizationDetails(input, { includePassword: !organization });
  if (showErrors(errors)) return;

  submitting = true;
  submit.disabled = true;
  submit.innerHTML = arrowLabel(organization ? 'Saving…' : 'Creating account…');
  try {
    await api(organization ? '/api/organization' : '/api/auth/signup', {
      method: organization ? 'PATCH' : 'POST',
      body: values,
    });
    fields.password.input.value = '';
    window.location.assign(NEXT_PAGE);
  } catch (error) {
    submitting = false;
    submit.disabled = false;
    submit.innerHTML = arrowLabel('Continue to operating hours');
    if (!showErrors(error.fields)) alert.show(error.message);
  }
});

try {
  const current = await loadSession();
  if (current) showSignedIn(current);
} catch (error) {
  alert.show(error.message);
}
submit.disabled = false;
