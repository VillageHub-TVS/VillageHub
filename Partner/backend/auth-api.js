// Partner/backend/auth-api.js
// Server-side only. Partner accounts and sessions:
//
//   POST  /api/auth/signup   { name, category, location, phone_number, email, password } -> 201 { organization }
//   POST  /api/auth/login    { email, password, remember }                               -> 200 { organization }
//   POST  /api/auth/logout                                                               -> 204
//   GET   /api/auth/session                                                              -> 200 { organization } | 401
//   PATCH /api/organization  same fields as signup, without password                     -> 200 { organization }
//
// Signup and login set the session cookie. The organization email is the login
// username; the database keeps organizations.username equal to it. Passwords
// cannot be changed through the portal yet (see backend/README.md).

import { HttpError, allowMethods, assertSameOrigin, readJson, sendApiError, sendJson, sendNoContent } from './http.js';
import { SupabaseError } from './supabase.js';
import { normalizeEmail, validateOrganizationDetails } from '../frontend/organization-fields.js';

export const ORGANIZATION_COLUMNS = 'id,name,email,phone_number,category,location';

const PG_UNIQUE_VIOLATION = '23505';
const PG_INVALID_PARAMETER = '22023';
const MAX_PASSWORD_INPUT = 1024;

const EMAIL_TAKEN = 'An account with this email already exists.';
const BAD_CREDENTIALS = 'Incorrect email or password.';

// Behind a reverse proxy every request comes from the proxy, so with
// `trustProxy` the address the proxy appended to X-Forwarded-For is used.
// Only enable it when a proxy you control always sets that header.
export function clientAddress(req, trustProxy = false) {
  if (trustProxy) {
    const forwarded = String(req.headers['x-forwarded-for'] ?? '').split(',').map((hop) => hop.trim()).filter(Boolean);
    if (forwarded.length) return forwarded[forwarded.length - 1];
  }
  return req.socket?.remoteAddress ?? 'unknown';
}

function tooManyAttempts(retryAfter) {
  return new HttpError(429, 'Too many attempts. Please wait a few minutes and try again.', {
    headers: { 'Retry-After': String(retryAfter) },
  });
}

function invalidDetails(errors) {
  return new HttpError(400, Object.values(errors)[0], { fields: errors });
}

// Turns expected database errors into messages the form can show.
function mapAccountError(error) {
  if (error instanceof SupabaseError) {
    if (error.code === PG_UNIQUE_VIOLATION) return new HttpError(409, EMAIL_TAKEN, { fields: { email: EMAIL_TAKEN } });
    if (error.code === PG_INVALID_PARAMETER) return new HttpError(400, error.detail);
  }
  return error;
}

function toOrganizationId(value) {
  const id = typeof value === 'string' ? Number(value) : value;
  if (!Number.isSafeInteger(id) || id <= 0) throw new HttpError(502, 'The database returned an invalid organization.');
  return id;
}

export function createAuthApi({ db, sessions, loginLimiter, signupLimiter, trustProxy = false }) {
  async function findOrganization(id) {
    const rows = await db.request(`organizations?id=eq.${id}&select=${ORGANIZATION_COLUMNS}`);
    return rows?.[0] ?? null;
  }

  // The signed-in organization, or null. A valid cookie for a deleted
  // organization counts as signed out.
  async function currentOrganization(req) {
    const session = sessions.read(req);
    if (!session) return null;
    return findOrganization(session.organizationId);
  }

  async function requireOrganization(req) {
    const organization = await currentOrganization(req);
    if (!organization) throw new HttpError(401, 'Please log in to continue.');
    return organization;
  }

  async function login(req, res) {
    assertSameOrigin(req);
    const body = await readJson(req);
    const email = normalizeEmail(body?.email);
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!email || !password) throw new HttpError(400, 'Enter your organization email and password.');
    if (password.length > MAX_PASSWORD_INPUT) throw new HttpError(401, BAD_CREDENTIALS);

    const addressKey = `address:${clientAddress(req, trustProxy)}`;
    const emailKey = `email:${email}`;
    const retryAfter = Math.max(loginLimiter.retryAfterSeconds(addressKey), loginLimiter.retryAfterSeconds(emailKey));
    if (retryAfter) throw tooManyAttempts(retryAfter);

    const id = await db.rpc('verify_organization_login', { p_username: email, p_password: password });
    if (id == null) {
      loginLimiter.hit(addressKey);
      loginLimiter.hit(emailKey);
      throw new HttpError(401, BAD_CREDENTIALS);
    }
    loginLimiter.reset(emailKey);

    const organizationId = toOrganizationId(id);
    const organization = await findOrganization(organizationId);
    if (!organization) throw new HttpError(401, BAD_CREDENTIALS);

    const cookie = sessions.issue(organizationId, { remember: body.remember === true });
    sendJson(res, 200, { organization }, { 'Set-Cookie': cookie });
  }

  async function signup(req, res) {
    assertSameOrigin(req);
    if (await currentOrganization(req)) {
      throw new HttpError(409, 'You are already signed in. Log out to create another organization account.');
    }

    const addressKey = `address:${clientAddress(req, trustProxy)}`;
    const retryAfter = signupLimiter.retryAfterSeconds(addressKey);
    if (retryAfter) throw tooManyAttempts(retryAfter);

    const { values, errors } = validateOrganizationDetails(await readJson(req), { includePassword: true });
    if (Object.keys(errors).length) throw invalidDetails(errors);
    signupLimiter.hit(addressKey);

    let id;
    try {
      id = await db.rpc('create_organization_account', {
        p_email: values.email,
        p_password: values.password,
        p_name: values.name,
        p_phone_number: values.phone_number,
        p_category: values.category,
        p_location: values.location,
      });
    } catch (error) {
      throw mapAccountError(error);
    }

    const organizationId = toOrganizationId(id);
    const organization = await findOrganization(organizationId);
    if (!organization) throw new HttpError(502, 'The new organization could not be loaded.');
    sendJson(res, 201, { organization }, { 'Set-Cookie': sessions.issue(organizationId) });
  }

  function logout(req, res) {
    assertSameOrigin(req);
    sendNoContent(res, { 'Set-Cookie': sessions.clear() });
  }

  async function session(req, res) {
    const organization = await currentOrganization(req);
    if (!organization) {
      sendJson(res, 401, { error: 'Not signed in.' }, { 'Set-Cookie': sessions.clear() });
      return;
    }
    sendJson(res, 200, { organization });
  }

  async function updateOrganization(req, res) {
    assertSameOrigin(req);
    const current = await requireOrganization(req);
    const { values, errors } = validateOrganizationDetails(await readJson(req), { includePassword: false });
    if (Object.keys(errors).length) throw invalidDetails(errors);

    let rows;
    try {
      rows = await db.request(`organizations?id=eq.${current.id}&select=${ORGANIZATION_COLUMNS}`, {
        method: 'PATCH',
        body: values,
        prefer: 'return=representation',
      });
    } catch (error) {
      throw mapAccountError(error);
    }
    const organization = rows?.[0];
    if (!organization) throw new HttpError(401, 'Please log in to continue.');
    sendJson(res, 200, { organization });
  }

  const routes = {
    '/api/auth/login': { POST: login },
    '/api/auth/signup': { POST: signup },
    '/api/auth/logout': { POST: logout },
    '/api/auth/session': { GET: session },
    '/api/organization': { PATCH: updateOrganization },
  };

  return {
    handles: (pathname) => Object.hasOwn(routes, pathname),
    async handle(req, res, pathname) {
      try {
        const methods = routes[pathname];
        allowMethods(req, Object.keys(methods));
        await methods[req.method](req, res);
      } catch (error) {
        sendApiError(res, error, 'Auth API error');
      }
    },
  };
}
