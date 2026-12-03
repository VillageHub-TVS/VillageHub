// Give someone admin access to admin2 (or take it away).
//
//   npm run make-admin -- someone@example.com                       (they already have a login)
//   npm run make-admin -- someone@example.com --password "Start123!" (creates the login, or resets it)
//   npm run make-admin -- someone@example.com --remove
//
// Use this to add the very first admin; after that, admins can add others from the Admins page.
import { auth, db, grantAdmin, missingConfig } from '../lib/supabase.js';

const args = process.argv.slice(2);
const remove = args.includes('--remove');
const pwIndex = args.indexOf('--password');
const password = pwIndex >= 0 ? args[pwIndex + 1] : undefined;
const email = args.filter((a, i) => !a.startsWith('--') && !(pwIndex >= 0 && i === pwIndex + 1))[0];

if (!email || !email.includes('@') || (pwIndex >= 0 && !password)) {
  console.error('Usage: npm run make-admin -- <email> [--password <password>] [--remove]');
  process.exit(1);
}

const missing = missingConfig();
if (missing.length) {
  console.error(`admin2/.env is missing: ${missing.join(', ')}. Copy .env.example to .env and fill it in.`);
  process.exit(1);
}

try {
  if (remove) {
    const user = await auth.findUserByEmail(email);
    const rows = user ? await db.update('admin_users', { user_id: `eq.${user.id}` }, { active: false }) : [];
    console.log(rows.length ? `${email} no longer has admin access.` : `${email} wasn't an admin.`);
  } else {
    const { created } = await grantAdmin({ email, password });
    if (created) console.log(`Created a login for ${email}.`);
    console.log(`${email} now has admin access. They can sign in at http://localhost:${process.env.PORT || 4000}`);
  }
} catch (e) {
  console.error(e.message);
  process.exit(1);
}
