import assert from 'node:assert/strict';
import test from 'node:test';
import {
  ORGANIZATION_TYPES, PASSWORD_HINT, normalizeEmail, passwordError, validateOrganizationDetails,
} from './organization-fields.js';

const valid = {
  name: '  Community Support Network ',
  category: 'Health',
  location: '12345 Whatever St., Richmond, CA 91234',
  phone_number: '+12345678910',
  email: '  HelloParty@Gmail.com ',
  password: 'password1',
};

test('organization types include the values already used in the seed and sample data', () => {
  assert.ok(ORGANIZATION_TYPES.includes('Health'));
  assert.ok(ORGANIZATION_TYPES.includes('Community organization'));
  assert.ok(Object.isFrozen(ORGANIZATION_TYPES));
});

test('valid details are trimmed and the email is normalized into the login username', () => {
  const { values, errors } = validateOrganizationDetails(valid, { includePassword: true });
  assert.deepEqual(errors, {});
  assert.deepEqual(values, {
    name: 'Community Support Network',
    category: 'Health',
    location: '12345 Whatever St., Richmond, CA 91234',
    phone_number: '+12345678910',
    email: 'helloparty@gmail.com',
    password: 'password1',
  });
  assert.equal(normalizeEmail(' A@B.Co '), 'a@b.co');
  assert.equal(normalizeEmail(undefined), '');
});

test('every field reports its own error', () => {
  const { errors } = validateOrganizationDetails(
    { name: ' ', category: 'Bakery', location: '', phone_number: '12', email: 'not-an-email', password: 'short' },
    { includePassword: true },
  );
  assert.deepEqual(Object.keys(errors).sort(), ['category', 'email', 'location', 'name', 'password', 'phone_number']);
  assert.equal(validateOrganizationDetails(null, { includePassword: true }).errors.email, 'Enter your organization email.');
});

test('password needs at least 8 characters including a number, and at most 72 bytes', () => {
  assert.equal(passwordError('password1'), '');
  assert.equal(passwordError('12345678'), '');
  assert.equal(passwordError('pass1'), PASSWORD_HINT);
  assert.equal(passwordError('password'), PASSWORD_HINT);
  assert.equal(passwordError(undefined), PASSWORD_HINT);
  // Characters, not UTF-16 units: matches Postgres length().
  assert.equal(passwordError('ab😀😀😀😀1'), PASSWORD_HINT);
  assert.equal(passwordError('ab😀😀😀😀😀1'), '');
  assert.match(passwordError(`${'a'.repeat(72)}1`), /at most 72 bytes/);
});

test('without includePassword the password is ignored, never validated or returned', () => {
  const { values, errors } = validateOrganizationDetails({ ...valid, password: 'x' }, { includePassword: false });
  assert.deepEqual(errors, {});
  assert.equal('password' in values, false);
});

test('phone numbers allow common punctuation but need 7 to 15 digits', () => {
  const phone = (phone_number) => validateOrganizationDetails({ ...valid, phone_number }, { includePassword: false }).errors;
  assert.deepEqual(phone('(555) 010-0100'), {});
  assert.deepEqual(phone('555-0100'), {});
  assert.ok(phone('555-010').phone_number);
  assert.ok(phone('+1 555 0100 abc').phone_number);
  assert.ok(phone('1234567890123456').phone_number);
});
