import os
from email.utils import parseaddr

import resend
from dotenv import load_dotenv
from fastapi import FastAPI, Request, HTTPException
from svix.webhooks import Webhook, WebhookVerificationError
from supabase import create_client

import json

load_dotenv()

app = FastAPI()

resend.api_key = os.environ["RESEND_API_KEY"]

supabase = create_client(
    os.environ["SUPABASE_URL"],
    os.environ["SUPABASE_SECRET_KEY"]
)

webhook = Webhook(os.environ["RESEND_WEBHOOK_SECRET"])


@app.get("/")
def home():
    return {"status": "VillageHub email receiver running"}


@app.post("/webhooks/resend")
async def receive_email(request: Request):
    # Verify Resend's signature using the raw request body.
    payload = await request.body()

    try:
        webhook.verify(payload, dict(request.headers))
        event = json.loads(payload)
    except WebhookVerificationError:
        raise HTTPException(
            status_code=400,
            detail="Invalid webhook signature"
        )

    if event.get("type") != "email.received":
        return {"status": "ignored"}

    email_id = event["data"]["email_id"]

    # Fetch complete email content from Resend.
    try:
        email = resend.Emails.Receiving.get(
            email_id=email_id
        )
    except Exception as error:
        print(f"Could not retrieve email: {error}")
        raise HTTPException(
            status_code=503,
            detail="Email retrieval failed"
        )

    sender = parseaddr(email["from"])[1].lower()
    subject = email.get("subject")
    body = email.get("text")
    received_at = email.get("created_at")

    # Match the sender to an existing contact.
    try:
        contacts = (
            supabase.table("contacts")
            .select("id")
            .eq("email", sender)
            .limit(1)
            .execute()
        )

        contact_id = (
            contacts.data[0]["id"]
            if contacts.data else None
        )

        # Avoid processing duplicate webhook deliveries.
        existing = (
            supabase.table("incoming_emails")
            .select("id")
            .eq("resend_email_id", email_id)
            .limit(1)
            .execute()
        )

        if existing.data:
            return {"status": "already_processed"}

        supabase.table("incoming_emails").insert({
            "resend_email_id": email_id,
            "sender_email": sender,
            "subject": subject,
            "body": body,
            "contact_id": contact_id,
            "processing_status": "pending",
            "received_at": received_at
        }).execute()

    except Exception as error:
        print(f"Database error: {error}")
        raise HTTPException(
            status_code=503,
            detail="Database operation failed"
        )

    print(f"Saved incoming email from {sender}")

    return {"status": "saved"}
