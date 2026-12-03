// Runs scraper/scrape_contacts.py over the websites table and tracks progress.
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { config, db, HttpError, root } from './supabase.js';
import { listWebsites } from './websites.js';

const scraperDir = path.join(root, 'scraper');
const script = path.join(scraperDir, 'scrape_contacts.py');
const dataDir = path.join(root, 'data');
export const contactsCsv = path.join(dataDir, 'contacts.csv');
const python = process.env.PYTHON?.trim() || (process.platform === 'win32' ? 'python' : 'python3');

// ---------- CSV ----------
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let quoted = false;
  text = text.replace(/^﻿/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

const csvCell = (v) => {
  const s = String(v ?? '');
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function readContacts() {
  let text;
  try {
    text = fs.readFileSync(contactsCsv, 'utf8');
  } catch {
    return { rows: [], updated_at: null };
  }
  const [header = [], ...data] = parseCsv(text);
  return {
    rows: data.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? '']))),
    updated_at: fs.statSync(contactsCsv).mtime.toISOString(),
  };
}

// ---------- Jobs ----------
const jobs = new Map();
let current = null;

const view = (job) => job && {
  job_id: job.id,
  status: job.status,
  message: job.message,
  contacts_updated: job.contacts_updated,
  started_at: job.started_at,
  finished_at: job.finished_at,
  started_by: job.started_by_email,
  log: job.log,
};

export const getJob = (id) => view(jobs.get(id));
export const currentJob = () => view(current && jobs.get(current)) ?? { status: 'idle' };

async function recordRun(id, fields, insert = false) {
  try {
    if (insert) await db.insert('scrape_runs', { id, ...fields });
    else await db.update('scrape_runs', { id: `eq.${id}` }, fields);
  } catch (e) {
    console.warn('Could not save scrape run history:', e.message);
  }
}

export async function startScrape({ maxPages, top, upload }, admin) {
  if (current && jobs.get(current)?.status === 'running') throw new HttpError(409, 'A scrape is already running.');
  const sites = await listWebsites({ oldestFirst: true });
  if (!sites.length) throw new HttpError(400, 'Add at least one website before running the scraper.');

  const id = crypto.randomUUID();
  fs.mkdirSync(dataDir, { recursive: true });
  const input = path.join(os.tmpdir(), `admin2-websites-${id}.csv`);
  fs.writeFileSync(input, ['website', ...sites.map((s) => csvCell(s.url))].join('\r\n') + '\r\n', 'utf8');

  const args = [script, input, '-o', contactsCsv];
  const pages = Number.parseInt(maxPages, 10);
  const topN = Number.parseInt(top, 10);
  if (pages >= 0 && pages <= 20) args.push('--max-pages', String(pages));
  if (topN >= 0 && topN <= 50) args.push('--top', String(topN));
  if (upload) args.push('--upload', '--table', 'contacts');

  const job = {
    id,
    status: 'running',
    message: `Scraping ${sites.length} website${sites.length === 1 ? '' : 's'}…`,
    started_at: new Date().toISOString(),
    finished_at: null,
    started_by_email: admin.email,
    log: [],
  };
  jobs.set(id, job);
  current = id;
  recordRun(id, { started_by: admin.user_id, started_by_email: admin.email, websites_count: sites.length, uploaded: Boolean(upload) }, true);

  const finish = (status, message, extra = {}) => {
    if (job.finished_at) return;
    Object.assign(job, { status, message, finished_at: new Date().toISOString(), ...extra });
    fs.rm(input, { force: true }, () => {});
    recordRun(id, { status, message, finished_at: job.finished_at, emails_found: job.contacts_updated ?? null });
  };

  const child = spawn(python, args, {
    cwd: scraperDir,
    env: {
      ...process.env,
      SUPABASE_URL: config.url,
      SUPABASE_KEY: config.serviceKey,
      PYTHONUNBUFFERED: '1',
      PYTHONIOENCODING: 'utf-8',
    },
  });
  const onOutput = (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (!line.trim()) continue;
      job.log.push(line);
      if (job.log.length > 300) job.log.shift();
      const m = line.match(/^\[(\d+)\/(\d+)\]/);
      if (m && job.status === 'running') job.message = `Scraped ${m[1]} of ${m[2]} websites…`;
    }
  };
  child.stdout.on('data', onOutput);
  child.stderr.on('data', onOutput);
  child.on('error', (e) =>
    finish('failed', e.code === 'ENOENT'
      ? `Couldn't start "${python}". Install Python 3, or set PYTHON in admin2/.env (for example PYTHON=py).`
      : `Couldn't start the scraper: ${e.message}`)
  );
  child.on('close', (code) => {
    if (code === 0) {
      const found = readContacts().rows.filter((r) => r.email).length;
      const uploadLine = job.log.find((l) => l.startsWith('Supabase:'));
      finish('completed',
        `Found ${found} email${found === 1 ? '' : 's'} across ${sites.length} website${sites.length === 1 ? '' : 's'}.` +
          (uploadLine ? ` ${uploadLine}` : ''),
        { contacts_updated: found });
    } else {
      const missing = job.log.find((l) => /ModuleNotFoundError/.test(l));
      finish('failed', missing
        ? `${missing.trim()} — run: pip install requests beautifulsoup4 python-dotenv`
        : job.log.slice(-3).join(' ') || `The scraper stopped with code ${code}.`);
    }
  });

  return view(job);
}
