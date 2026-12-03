// Runs the email automation scripts in admin2/email-automation:
//   main.py    -> sends the weekly "any mobile clinics next week?" email to active contacts
//   extract.py -> reads new replies with OpenAI and saves clinics to mobile_clinics
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import path from 'node:path';
import { config, db, HttpError, root } from './supabase.js';

const dir = path.join(root, 'email-automation');
const python = process.env.PYTHON?.trim() || (process.platform === 'win32' ? 'python' : 'python3');

const NEEDS = {
  'send-emails': ['RESEND_API_KEY', 'EMAIL_FROM', 'EMAIL_REPLY_TO'],
  extract: ['GPT_API_KEY'],
};

const jobs = new Map();
const latest = {}; // kind -> job id

const view = (job) => job && {
  job_id: job.id,
  kind: job.kind,
  status: job.status,
  message: job.message,
  started_at: job.started_at,
  finished_at: job.finished_at,
  started_by: job.started_by,
  log: job.log,
};

export const getAutomationJob = (id) => view(jobs.get(id));
export const latestAutomationJobs = () => ({
  'send-emails': view(jobs.get(latest['send-emails'])) ?? { status: 'idle' },
  extract: view(jobs.get(latest.extract)) ?? { status: 'idle' },
});

// Monday–Sunday of next week in Los Angeles time, the same week main.py uses.
function nextWeek() {
  const today = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Los_Angeles' }));
  const monday = new Date(today);
  monday.setDate(today.getDate() + (7 - ((today.getDay() + 6) % 7)));
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  return { monday: iso(monday), sunday: iso(sunday) };
}

export async function automationSummary() {
  const week = nextWeek();
  const count = async (table, params) => {
    try {
      return (await db.select(table, { select: 'id', ...params })).length;
    } catch {
      return null; // table missing or not readable
    }
  };
  const [activeContacts, pendingReplies, needsReview, sentForWeek] = await Promise.all([
    count('contacts', { active: 'is.true' }),
    count('incoming_emails', { processing_status: 'eq.pending' }),
    count('incoming_emails', { processing_status: 'eq.needs_review' }),
    count('email_logs', { target_week: `eq.${week.monday}`, status: 'eq.sent' }),
  ]);
  return {
    week,
    active_contacts: activeContacts,
    pending_replies: pendingReplies,
    needs_review: needsReview,
    sent_for_week: sentForWeek,
    missing_settings: {
      'send-emails': NEEDS['send-emails'].filter((k) => !process.env[k]?.trim()),
      extract: NEEDS.extract.filter((k) => !process.env[k]?.trim()),
    },
  };
}

function summarize(kind, log, preview) {
  const count = (re) => log.filter((l) => re.test(l)).length;
  if (kind === 'send-emails') {
    const contacts = log.map((l) => l.match(/^Active contacts: (\d+)/)?.[1]).find(Boolean);
    const week = log.map((l) => l.match(/^Target week: (\S+) to (\S+)/)).find(Boolean);
    const weekText = week ? ` for the week of ${week[1]}` : '';
    if (preview) return `Preview only: ${contacts ?? 0} email${contacts === '1' ? '' : 's'} would be sent${weekText}. Nothing was sent.`;
    const sent = count(/^Accepted by Resend:/);
    const skipped = count(/^Skipping /);
    const failed = count(/^Failed: /);
    return `Sent ${sent} email${sent === 1 ? '' : 's'}${weekText}.` +
      (skipped ? ` Skipped ${skipped} already emailed this week.` : '') +
      (failed ? ` ${failed} failed — see the output below.` : '');
  }
  const found = log.map((l) => l.match(/^Found (\d+) pending emails/)?.[1]).find(Boolean) ?? '0';
  const clinics = log.reduce((n, l) => n + Number(l.match(/^Saved (\d+) clinic record/)?.[1] ?? 0), 0);
  const review = count(/^Email requires manual review|^Needs review/);
  const none = count(/^No clinics reported/);
  const failed = count(/^Failed to process email/);
  if (found === '0') return 'No new replies to process.';
  return `Processed ${found} repl${found === '1' ? 'y' : 'ies'}: ${clinics} clinic${clinics === 1 ? '' : 's'} saved to mobile_clinics` +
    (none ? `, ${none} with no clinics` : '') +
    (review ? `, ${review} need manual review` : '') +
    (failed ? `, ${failed} failed (left to retry)` : '') + '.';
}

function failureMessage(log, code) {
  const text = log.join('\n');
  const mod = text.match(/ModuleNotFoundError: No module named '([^']+)'/);
  if (mod) return `Python package "${mod[1]}" isn't installed. Run: pip install -r admin2/email-automation/requirements.txt`;
  const key = text.match(/KeyError: '([A-Z_]+)'/);
  if (key) return `${key[1]} isn't set. Add it to admin2/.env and restart admin2.`;
  const missing = log.find((l) => l.startsWith('Missing required environment variables'));
  if (missing) return `${missing.replace(/ Set them in .*/, '')} Add them to admin2/.env and restart admin2.`;
  return log.slice(-3).join(' ') || `The script stopped with code ${code}.`;
}

export function startAutomation(kind, { preview = false } = {}, admin) {
  if (!NEEDS[kind]) throw new HttpError(404, 'Unknown automation.');
  const running = jobs.get(latest[kind]);
  if (running?.status === 'running') throw new HttpError(409, 'That is already running.');
  const missing = NEEDS[kind].filter((k) => !process.env[k]?.trim());
  if (missing.length && !(kind === 'send-emails' && preview)) {
    throw new HttpError(400, `Add ${missing.join(', ')} to admin2/.env, then restart admin2.`);
  }

  const script = kind === 'send-emails' ? 'main.py' : 'extract.py';
  const args = [script];
  if (kind === 'send-emails' && !preview) args.push('--send');

  const job = {
    id: crypto.randomUUID(),
    kind,
    status: 'running',
    message: kind === 'send-emails' ? (preview ? 'Building the preview…' : 'Sending emails…') : 'Reading new replies…',
    started_at: new Date().toISOString(),
    finished_at: null,
    started_by: admin.email,
    log: [],
  };
  jobs.set(job.id, job);
  latest[kind] = job.id;

  const env = {
    ...process.env,
    SUPABASE_URL: config.url,
    SUPABASE_SECRET_KEY: config.serviceKey,
    PYTHONUNBUFFERED: '1',
    PYTHONIOENCODING: 'utf-8',
  };
  // main.py stops if these are empty, even when only previewing.
  if (preview) for (const k of NEEDS['send-emails']) env[k] ||= 'preview-only';

  const finish = (status, message) => {
    if (job.finished_at) return;
    Object.assign(job, { status, message, finished_at: new Date().toISOString() });
  };

  const child = spawn(python, args, { cwd: dir, env });
  const onOutput = (chunk) => {
    for (const line of chunk.toString().split(/\r?\n/)) {
      if (!line.trim()) continue;
      job.log.push(line);
      if (job.log.length > 500) job.log.shift();
      if (job.status !== 'running') continue;
      if (/^Accepted by Resend:/.test(line)) {
        const n = job.log.filter((l) => /^Accepted by Resend:/.test(l)).length;
        job.message = `Sent ${n} so far…`;
      } else if (/^Processing: /.test(line)) {
        job.message = `Reading: ${line.slice(12, 80)}…`;
      }
    }
  };
  child.stdout.on('data', onOutput);
  child.stderr.on('data', onOutput);
  child.on('error', (e) =>
    finish('failed', e.code === 'ENOENT'
      ? `Couldn't start "${python}". Install Python 3, or set PYTHON in admin2/.env (for example PYTHON=py).`
      : `Couldn't start ${script}: ${e.message}`)
  );
  child.on('close', (code) => {
    if (code === 0) finish('completed', summarize(kind, job.log, preview));
    else finish('failed', failureMessage(job.log, code));
  });

  return view(job);
}
