// Reads and writes the websites table, whatever its columns are called.
//
// admin2 asks Supabase which columns the table has, then picks the one holding the web
// address (url, website, site, link, …) and the one holding the name (name, organization,
// title, …). Set WEBSITES_URL_COLUMN / WEBSITES_NAME_COLUMN in .env to choose them yourself.
import { call, db, HttpError } from './supabase.js';

const TABLE = process.env.WEBSITES_TABLE?.trim() || 'websites';
let cached = null;

async function columns() {
  if (cached) return cached;
  const spec = await call('/rest/v1/');
  const props = spec?.definitions?.[TABLE]?.properties;
  if (!props) {
    throw new HttpError(500, `Supabase has no "${TABLE}" table. Run admin2/supabase/schema.sql in the SQL Editor.`);
  }
  const names = Object.keys(props);
  const pick = (override, exact, pattern, not = []) => {
    if (override) {
      if (!names.includes(override)) throw new HttpError(500, `The "${TABLE}" table has no "${override}" column. Its columns are: ${names.join(', ')}.`);
      return override;
    }
    return (
      names.find((n) => exact.includes(n.toLowerCase()) && !not.includes(n)) ??
      names.find((n) => pattern.test(n) && !not.includes(n)) ??
      null
    );
  };

  const url = pick(process.env.WEBSITES_URL_COLUMN?.trim(), ['url', 'website', 'websites', 'site', 'link'], /url|website|site|link|domain|homepage/i);
  if (!url) {
    throw new HttpError(500,
      `Couldn't tell which column of "${TABLE}" holds the web address. Its columns are: ${names.join(', ')}. ` +
      'Add WEBSITES_URL_COLUMN=<column name> to admin2/.env and restart.');
  }
  const name = pick(process.env.WEBSITES_NAME_COLUMN?.trim(), ['name', 'organization', 'organisation', 'org', 'title'], /name|organi[sz]ation|title/i, [url]);
  const has = (c) => (names.includes(c) ? c : null);
  cached = { url, name, id: has('id'), created: has('created_at'), addedBy: has('added_by'), all: names };
  console.log(`websites table: address column "${url}"${name ? `, name column "${name}"` : ''}`);
  return cached;
}

const toSite = (c) => (row) => ({
  id: c.id ? row[c.id] : row[c.url],
  url: row[c.url],
  name: c.name ? row[c.name] : null,
  created_at: c.created ? row[c.created] : null,
});

export async function listWebsites({ oldestFirst = false } = {}) {
  const c = await columns();
  const params = c.created ? { order: `${c.created}.${oldestFirst ? 'asc' : 'desc'}` } : {};
  const rows = await db.select(TABLE, params);
  const sites = rows.map(toSite(c)).filter((s) => s.url);
  return c.created || oldestFirst ? sites : sites.reverse();
}

export async function addWebsite({ url, name, addedBy }) {
  const c = await columns();
  const existing = await listWebsites();
  const same = (a) => String(a).replace(/\/$/, '').toLowerCase() === url.replace(/\/$/, '').toLowerCase();
  if (existing.some((s) => same(s.url))) throw new HttpError(409, 'That website is already in the table.');

  const row = { [c.url]: url };
  if (c.name && name) row[c.name] = name;
  if (c.addedBy && addedBy) row[c.addedBy] = addedBy;
  try {
    return toSite(c)(await db.insert(TABLE, row));
  } catch (e) {
    if (e.code === '23505') throw new HttpError(409, 'That website is already in the table.');
    throw e;
  }
}

export async function removeWebsite(id) {
  const c = await columns();
  const removed = await db.remove(TABLE, { [c.id ?? c.url]: `eq.${id}` });
  if (!removed.length) throw new HttpError(404, 'Website not found.');
}
