import { arrowLabel, createAlert, createField, createHeadlineCard, mountAuthPage } from './auth-ui.js';
import { api, safeNextPath } from './portal-api.js';

const body = mountAuthPage({
  eyebrow: 'Welcome back',
  title: 'Good to see you.',
  lede: 'Manage your hours, locations, and community connections in one place.',
});

const form = document.createElement('form');
form.className = 'au-fields';
form.noValidate = true;

const email = createField({
  label: 'Organization email',
  name: 'email',
  type: 'email',
  autocomplete: 'username',
  placeholder: 'helloparty@gmail.com',
});
const password = createField({
  label: 'Password',
  name: 'password',
  type: 'password',
  autocomplete: 'current-password',
});

const options = document.createElement('div');
options.className = 'au-row';
options.innerHTML = `
  <label class="au-check"><input type="checkbox" name="remember" checked> Remember me</label>
  <a class="au-link" href="/forgot-password">Forgot password?</a>`;
const remember = options.querySelector('input[name="remember"]');

const alert = createAlert();

const actions = document.createElement('div');
actions.className = 'au-actions';
const submit = document.createElement('button');
submit.type = 'submit';
submit.className = 'au-btn primary';
submit.innerHTML = arrowLabel('Log in');
const createAccount = document.createElement('a');
createAccount.className = 'au-btn';
createAccount.href = '/create-account';
createAccount.textContent = 'Create an organization account';
actions.append(submit, createAccount);

form.append(email.element, password.element, options, alert.element, actions);
body.append(createHeadlineCard(), form);

const nextPath = safeNextPath(new URLSearchParams(window.location.search).get('next'));
let submitting = false;

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  if (submitting) return;

  alert.hide();
  email.setError(email.input.value.trim() ? '' : 'Enter your organization email.');
  password.setError(password.input.value ? '' : 'Enter your password.');
  if (!email.input.value.trim()) return email.input.focus();
  if (!password.input.value) return password.input.focus();

  submitting = true;
  submit.disabled = true;
  submit.innerHTML = arrowLabel('Logging in…');
  try {
    await api('/api/auth/login', {
      method: 'POST',
      body: { email: email.input.value, password: password.input.value, remember: remember.checked },
    });
    window.location.assign(nextPath);
  } catch (error) {
    submitting = false;
    submit.disabled = false;
    submit.innerHTML = arrowLabel('Log in');
    alert.show(error.message);
    password.input.select();
  }
});
