# Backend
- The behind the scenes...

## :React Set up (don't do this if there is already a little villagehub folder): 
# Backend setup (Node.js, NOT Python)
cd backend
npm init -y
npm install express cors dotenv firebase-admin nodemailer node-cron

### Work here only if you need node.js!
##

## Email automation (Python)

Install the Python dependencies:

```sh
python3 -m pip install python-dotenv supabase resend
```

Create `backend/email-automation/.env` with your own credentials and email
addresses. The Supabase secret key must stay private; do not commit this file.

```dotenv
SUPABASE_URL=https://your-project.supabase.co
SUPABASE_SECRET_KEY=your-supabase-secret-key
RESEND_API_KEY=your-resend-api-key
EMAIL_FROM=Your Name <sender@your-verified-domain.com>
EMAIL_REPLY_TO=reply@example.com
```

You can instead export these variables in your shell. The Supabase project must
have the `contacts` and `email_logs` tables expected by the script. Run a
preview with:

```sh
python3 backend/email-automation/main.py
```

Add `--send` to actually send emails through Resend.
