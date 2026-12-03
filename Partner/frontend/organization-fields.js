// Partner/frontend/organization-fields.js
// Signup and account rules shared by the browser pages and the server, so both
// check exactly the same thing. The database enforces the password rule again
// in public.assert_organization_password (backend/migrations/001_villagehub_schema.sql).

export const ORGANIZATION_TYPES = Object.freeze([
  'Community organization',
  'Health',
  'Food assistance',
  'Housing support',
  'Social services',
  'Education',
  'Faith-based',
  'Other',
]);

export const PASSWORD_MIN_LENGTH = 8;
// bcrypt ignores everything after 72 bytes.
export const PASSWORD_MAX_BYTES = 72;
export const PASSWORD_HINT = `Use at least ${PASSWORD_MIN_LENGTH} characters, including a number.`;

export const FIELD_MAX_LENGTH = Object.freeze({
  name: 120,
  location: 200,
  phone_number: 30,
  email: 254,
});

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^\+?[0-9 ().-]+$/;
const PHONE_MIN_DIGITS = 7;
const PHONE_MAX_DIGITS = 15;

// The email is also the login username, stored trimmed and lowercased.
export function normalizeEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}

// Counts characters the way Postgres length() does, so "at least 8" means the
// same thing here and in assert_organization_password.
export function passwordError(password) {
  if (typeof password !== 'string' || [...password].length < PASSWORD_MIN_LENGTH || !/[0-9]/.test(password)) {
    return PASSWORD_HINT;
  }
  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
    return `Use a shorter password (at most ${PASSWORD_MAX_BYTES} bytes).`;
  }
  return '';
}

function emailError(email) {
  if (!email) return 'Enter your organization email.';
  if (email.length > FIELD_MAX_LENGTH.email || !EMAIL_PATTERN.test(email)) return 'Enter a valid email address.';
  return '';
}

function phoneError(phone) {
  if (!phone) return 'Enter a phone number.';
  const digits = phone.replace(/\D/g, '').length;
  if (
    phone.length > FIELD_MAX_LENGTH.phone_number ||
    !PHONE_PATTERN.test(phone) ||
    digits < PHONE_MIN_DIGITS ||
    digits > PHONE_MAX_DIGITS
  ) {
    return 'Enter a valid phone number, like +12345678910.';
  }
  return '';
}

/**
 * Cleans and checks the "organization details" form.
 * With `includePassword` the password is required and checked; without it any
 * password in `input` is ignored and left out of `values`.
 * Returns { values, errors }; `errors` maps field names to messages and is empty when valid.
 */
export function validateOrganizationDetails(input, { includePassword }) {
  const source = input && typeof input === 'object' ? input : {};
  const text = (key) => (typeof source[key] === 'string' ? source[key].trim() : '');

  const values = {
    name: text('name'),
    category: text('category'),
    location: text('location'),
    phone_number: text('phone_number'),
    email: normalizeEmail(source.email),
  };
  const errors = {};

  if (!values.name) errors.name = 'Enter your organization’s name.';
  else if (values.name.length > FIELD_MAX_LENGTH.name) errors.name = `Use at most ${FIELD_MAX_LENGTH.name} characters.`;

  if (!ORGANIZATION_TYPES.includes(values.category)) errors.category = 'Select an organization type.';

  if (!values.location) errors.location = 'Enter your organization’s location.';
  else if (values.location.length > FIELD_MAX_LENGTH.location) {
    errors.location = `Use at most ${FIELD_MAX_LENGTH.location} characters.`;
  }

  const phone = phoneError(values.phone_number);
  if (phone) errors.phone_number = phone;

  const email = emailError(values.email);
  if (email) errors.email = email;

  if (includePassword) {
    const message = passwordError(source.password);
    if (message) errors.password = message;
    else values.password = source.password;
  }

  return { values, errors };
}
