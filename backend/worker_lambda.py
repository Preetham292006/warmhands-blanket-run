"""WarmHands (Blanket Run) v2.5 SQS Dispatch Worker Lambda."""

from __future__ import annotations

import json
import os
from datetime import datetime, timedelta, timezone
from typing import Any

import boto3
from botocore.exceptions import ClientError

REGION = os.environ.get("AWS_REGION_NAME", "ap-south-1")
DISPATCHES_TABLE = os.environ.get("DISPATCHES_TABLE", "WarmHands-Dispatches")
AUDIT_TABLE = os.environ.get("AUDIT_TABLE", "WarmHands-Audit")
SNS_TOPIC_ARN = os.environ.get("SNS_TOPIC_ARN", "")

IST = timezone(timedelta(hours=5, minutes=30))

dynamodb = boto3.resource("dynamodb", region_name=REGION)
dispatches_table = dynamodb.Table(DISPATCHES_TABLE)
audit_table = dynamodb.Table(AUDIT_TABLE)
sns_client = boto3.client("sns", region_name=REGION)


def now_ist_iso() -> str:
    """Return current ISO timestamp in IST."""
    return datetime.now(IST).isoformat(timespec="milliseconds")


def process_record(record: dict[str, Any]) -> None:
    """Process a single SQS dispatch event, publish to SNS, and write back MessageId."""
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

    if dispatch_id:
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
