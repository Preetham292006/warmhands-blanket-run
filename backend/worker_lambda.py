"""WarmHands (Blanket Run) v5.0 SQS Dispatch Worker Lambda."""

from __future__ import annotations

import json
import os
import urllib.error
import urllib.request
from datetime import datetime, timedelta, timezone
from typing import Any

import boto3
from botocore.exceptions import ClientError

REGION = os.environ.get("AWS_REGION_NAME", "ap-south-1")
DISPATCHES_TABLE = os.environ.get("DISPATCHES_TABLE", "WarmHands-Dispatches")
AUDIT_TABLE = os.environ.get("AUDIT_TABLE", "WarmHands-Audit")
SNS_TOPIC_ARN = os.environ.get("SNS_TOPIC_ARN", "")
TELEGRAM_BOT_TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
TELEGRAM_CHAT_ID = os.environ.get("TELEGRAM_CHAT_ID", "").strip()

IST = timezone(timedelta(hours=5, minutes=30))

dynamodb = boto3.resource("dynamodb", region_name=REGION)
dispatches_table = dynamodb.Table(DISPATCHES_TABLE)
audit_table = dynamodb.Table(AUDIT_TABLE)
sns_client = boto3.client("sns", region_name=REGION)


def now_ist_iso() -> str:
    """Return current ISO timestamp in IST."""
    return datetime.now(IST).isoformat(timespec="milliseconds")


def maybe_send_telegram(subject: str, sns_payload: dict[str, Any]) -> None:
    """Send optional Telegram Bot notification when env vars are set; never raise into SQS retry."""
    if not TELEGRAM_BOT_TOKEN or not TELEGRAM_CHAT_ID:
        return

    event_name = str(sns_payload.get("event", "WARMHANDS_ALERT"))
    landmark = (
        sns_payload.get("landmark")
        or sns_payload.get("recommendedShelter")
        or sns_payload.get("shelterName")
        or sns_payload.get("route")
        or "Hyderabad"
    )
    qty = sns_payload.get("quantity") or sns_payload.get("peopleCount") or ""
    maps_url = str(sns_payload.get("mapsUrl", "")).strip()

    lines = [f"🧣 WarmHands Alert: {subject}", f"• Event: {event_name}", f"• Location: {landmark}"]
    if qty != "":
        lines.append(f"• Count: {qty}")
    if maps_url:
        lines.append(f"• Map: {maps_url}")

    text = "\n".join(lines)[:3800]
    url = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}/sendMessage"
    req_data = json.dumps(
        {
            "chat_id": TELEGRAM_CHAT_ID,
            "text": text,
            "disable_web_page_preview": True,
        }
    ).encode("utf-8")

    try:
        req = urllib.request.Request(
            url,
            data=req_data,
            headers={"Content-Type": "application/json"},
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=4) as resp:
            resp.read()
    except (urllib.error.URLError, TimeoutError, Exception) as exc:
        print(f"Optional Telegram hook skipped/error (non-fatal): {exc}")


def process_record(record: dict[str, Any]) -> None:
    """Process a single SQS dispatch/outreach event, publish to SNS, and write back MessageId."""
    body = json.loads(record.get("body", "{}"))

    if body.get("simulateFailure"):
        raise RuntimeError(
            f"Simulated poison-pill worker failure for DLQ resilience test (testId={body.get('testId', 'unknown')})."
        )

    subject = str(body.get("subject", "WarmHands Dispatch Alert"))[:100]
    sns_payload = body.get("snsPayload") or body
    dispatch_id = str(body.get("dispatchId", "")).strip()
    audit_id = str(body.get("auditId", "")).strip()

    sns_resp = sns_client.publish(
        TopicArn=SNS_TOPIC_ARN,
        Subject=subject,
        Message=json.dumps(sns_payload),
    )
    real_sns_id = str(sns_resp.get("MessageId", ""))
    ts = now_ist_iso()

    # Optional non-blocking Telegram webhook push when env vars are set
    maybe_send_telegram(subject, sns_payload)

    if dispatch_id and not dispatch_id.startswith("outreach#"):
        try:
            dispatches_table.update_item(
                Key={"dispatchId": dispatch_id},
                UpdateExpression="SET snsMessageId = :sid, deliveryStatus = :ds, asyncPublishedAt = :ts",
                ExpressionAttributeValues={
                    ":sid": real_sns_id,
                    ":ds": "SNS_PUBLISHED_ASYNC",
                    ":ts": ts,
                },
            )
        except ClientError:
            pass

    if audit_id:
        try:
            audit_table.update_item(
                Key={"auditId": audit_id},
                UpdateExpression="SET snsMessageId = :sid, deliveryStatus = :ds",
                ExpressionAttributeValues={
                    ":sid": real_sns_id,
                    ":ds": "SNS_PUBLISHED_ASYNC",
                },
            )
        except ClientError:
            pass

    # Record latest worker telemetry for GET /queue-health
    try:
        dispatches_table.update_item(
            Key={"dispatchId": "meta-worker-stats"},
            UpdateExpression=(
                "SET lastAsyncSnsMessageId = :sid, lastProcessedAt = :ts, "
                "lastDispatchId = :did ADD processedCount :one"
            ),
            ExpressionAttributeValues={
                ":sid": real_sns_id,
                ":ts": ts,
                ":did": dispatch_id or audit_id or "event",
                ":one": 1,
            },
        )
    except ClientError:
        pass


def lambda_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    """Handle SQS batch with partial batch item failure reporting for DLQ isolation."""
    failures: list[dict[str, str]] = []
    for record in event.get("Records", []):
        msg_id = str(record.get("messageId", ""))
        try:
            process_record(record)
        except Exception as exc:
            print(f"Worker error processing messageId={msg_id}: {exc}")
            if msg_id:
                failures.append({"itemIdentifier": msg_id})

    return {"batchItemFailures": failures}
