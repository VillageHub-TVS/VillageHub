import os
import argparse
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

import resend
from dotenv import load_dotenv
from supabase import create_client

load_dotenv()

required_settings = (
    "SUPABASE_URL",
    "SUPABASE_SECRET_KEY",
    "RESEND_API_KEY",
    "EMAIL_FROM",
    "EMAIL_REPLY_TO",
)
missing_settings = [name for name in required_settings if not os.environ.get(name, "").strip()]
if missing_settings:
    raise SystemExit(
        "Missing required environment variables: "
        + ", ".join(missing_settings)
        + ". Set them in backend/email-automation/.env or in your environment."
    )

supabase = create_client(
    os.environ["SUPABASE_URL"],
    os.environ["SUPABASE_SECRET_KEY"]
)

resend.api_key = os.environ["RESEND_API_KEY"]

EMAIL_FROM = os.environ["EMAIL_FROM"]
EMAIL_REPLY_TO = os.environ["EMAIL_REPLY_TO"]

LOCAL_TZ = ZoneInfo("America/Los_Angeles")


def get_next_week():
    today = datetime.now(LOCAL_TZ).date()

    # Monday of next week
    monday = today + timedelta(days=7 - today.weekday())
    sunday = monday + timedelta(days=6)

    return monday, sunday


def get_contacts():
    response = (
        supabase.table("contacts")
        .select("id,name,email")
        .eq("active", True)
        .execute()
    )

    return response.data


def build_email(name, monday, sunday):
    subject = (
        f"Mobile clinic information: "
        f"{monday:%B %d} - {sunday:%B %d}"
    )

    body = f"""Hi {name},

I'm reaching out on behalf of VillageHub, a project
helping local residents find accessible healthcare
resources.

We're collecting information about mobile clinics
scheduled for {monday:%B %d} through {sunday:%B %d}
in the Berkeley area.

Would you happen to know about any upcoming clinics?

If so, we'd appreciate:
- Clinic name
- Date and time
- Location
- Services offered
- Eligibility or insurance requirements, if known

You can simply reply directly to this email.

If there aren't any upcoming clinics you're aware of,
a quick reply letting us know would also be helpful.

If you'd prefer not to receive these weekly requests,
just reply "unsubscribe."

Thank you for your help!

Best,
VillageHub Team
"""

    return subject, body


def retry_failed_log(contact_id, monday):
    """If this week's log for the contact failed, reset it to pending and return its id."""
    try:
        existing = (
            supabase.table("email_logs")
            .select("id,status")
            .eq("contact_id", contact_id)
            .eq("target_week", monday.isoformat())
            .limit(1)
            .execute()
        )
        if not existing.data or existing.data[0]["status"] != "failed":
            return None

        log_id = existing.data[0]["id"]
        # Only claim it if it is still "failed", so two runs can't both retry it.
        claimed = (
            supabase.table("email_logs")
            .update({"status": "pending", "error_message": None})
            .eq("id", log_id)
            .eq("status", "failed")
            .execute()
        )
        return log_id if claimed.data else None
    except Exception:
        return None


def send_weekly_emails(dry_run=True):
    monday, sunday = get_next_week()
    contacts = get_contacts()

    print(f"Target week: {monday} to {sunday}")
    print(f"Active contacts: {len(contacts)}")

    for contact in contacts:
        subject, body = build_email(
            contact["name"], monday, sunday
        )

        if dry_run:
            print(f"\n--- Preview: {contact['email']} ---")
            print(subject)
            print(body)
            continue

        # Reserve the send before calling the email API.
        # The unique DB constraint blocks duplicate attempts.
        try:
            log = (
                supabase.table("email_logs")
                .insert({
                    "contact_id": contact["id"],
                    "target_week": monday.isoformat(),
                    "status": "pending"
                })
                .execute()
            )
            log_id = log.data[0]["id"]
        except Exception as error:
            # A failed attempt earlier this week may be retried;
            # anything already sent (or in progress) is skipped.
            log_id = retry_failed_log(contact["id"], monday)
            if log_id is None:
                print(
                    f"Skipping {contact['email']}: "
                    f"already logged or DB error: {error}"
                )
                continue
            print(f"Retrying {contact['email']} (last attempt this week failed)")

        try:
            result = resend.Emails.send({
                "from": EMAIL_FROM,
                "to": [contact["email"]],
                "reply_to": EMAIL_REPLY_TO,
                "subject": subject,
                "text": body
            })

            message_id = result["id"]

        except Exception as error:
            supabase.table("email_logs").update({
                "status": "failed",
                "error_message": str(error)
            }).eq("id", log_id).execute()

            print(f"Failed: {contact['email']}: {error}")
            continue

        # Email API accepted the request.
        supabase.table("email_logs").update({
            "status": "sent",
            "provider_message_id": message_id,
            "sent_at": datetime.now(
                timezone.utc
            ).isoformat()
        }).eq("id", log_id).execute()

        print(f"Accepted by Resend: {contact['email']}")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--send",
        action="store_true",
        help="Actually send emails (default: preview only)"
    )
    args = parser.parse_args()

    send_weekly_emails(dry_run=not args.send)
