"""WarmHands (Blanket Run) AWS Lambda API handler for ap-south-1."""

from __future__ import annotations

import json
import os
import re
import time
import uuid
from datetime import datetime, timezone, timedelta
from decimal import Decimal
from typing import Any

import boto3
from boto3.dynamodb.conditions import Attr
from botocore.config import Config
from botocore.exceptions import ClientError

REGION = os.environ.get("AWS_REGION_NAME", "ap-south-1")
BUCKET_NAME = os.environ.get("BUCKET_NAME", "warmhands-uploads-677132534042-ap-south-1")
PLEDGES_TABLE = os.environ.get("PLEDGES_TABLE", "WarmHands-Pledges")
SHELTERS_TABLE = os.environ.get("SHELTERS_TABLE", "WarmHands-Shelters")
DISPATCHES_TABLE = os.environ.get("DISPATCHES_TABLE", "WarmHands-Dispatches")
SNS_TOPIC_ARN = os.environ.get("SNS_TOPIC_ARN", "")

IST = timezone(timedelta(hours=5, minutes=30))

s3_client = boto3.client(
    "s3",
    region_name=REGION,
    endpoint_url=f"https://s3.{REGION}.amazonaws.com",
    config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}),
)
dynamodb = boto3.resource("dynamodb", region_name=REGION)
pledges_table = dynamodb.Table(PLEDGES_TABLE)
shelters_table = dynamodb.Table(SHELTERS_TABLE)
dispatches_table = dynamodb.Table(DISPATCHES_TABLE)
rekognition_client = boto3.client("rekognition", region_name=REGION)
sns_client = boto3.client("sns", region_name=REGION)

TIER1_LABELS = {
    "coat",
    "jacket",
    "overcoat",
    "parka",
    "blanket",
    "quilt",
    "duvet",
    "comforter",
    "wool",
    "fleece",
    "trench coat",
}
TIER2_LABELS = {
    "sweater",
    "hoodie",
    "cardigan",
    "pullover",
    "sweatshirt",
    "vest",
    "scarf",
    "beanie",
    "glove",
    "gloves",
    "mitten",
    "knitwear",
}
TIER3_LABELS = {
    "outerwear",
    "clothing",
    "apparel",
    "garment",
    "textile",
    "sleeve",
    "long sleeve",
}

POSITIVE_NOTE_KEYWORDS = {
    "heavy",
    "quilted",
    "wool",
    "fleece",
    "parka",
    "thermal",
    "blanket",
    "clean",
    "intact",
    "new",
    "good",
    "thick",
    "insulated",
    "winter",
    "warm",
    "jacket",
    "coat",
    "hoodie",
    "sweater",
}
NEGATIVE_NOTE_KEYWORDS = {
    "torn",
    "ripped",
    "light",
    "summer",
    "stained",
    "damaged",
    "thin",
    "worn",
    "broken",
    "hole",
}
URGENCY_WEIGHTS = {"CRITICAL": 3, "HIGH": 2, "MEDIUM": 1, "LOW": 0}


class DecimalEncoder(json.JSONEncoder):
    """JSON encoder supporting DynamoDB Decimal objects."""

    def default(self, o: Any) -> Any:
        if isinstance(o, Decimal):
            if o % 1 == 0:
                return int(o)
            return float(o)
        return super().default(o)


def json_response(status_code: int, body: dict[str, Any]) -> dict[str, Any]:
    """Return an API Gateway HTTP v2 JSON response."""
    return {
        "statusCode": status_code,
        "headers": {
            "Content-Type": "application/json",
            "Cache-Control": "no-store",
        },
        "body": json.dumps(body, cls=DecimalEncoder),
    }


def now_ist_iso() -> str:
    """Return current ISO timestamp in IST."""
    return datetime.now(IST).isoformat(timespec="milliseconds")


def now_ist_clock() -> str:
    """Return compact HH:MM:SS.mmm IST timestamp for audit display."""
    return datetime.now(IST).strftime("%H:%M:%S.%f")[:-3]


def parse_body(event: dict[str, Any]) -> dict[str, Any]:
    """Parse JSON request body from API Gateway event."""
    raw = event.get("body")
    if not raw:
        return {}
    if event.get("isBase64Encoded"):
        import base64

        raw = base64.b64decode(raw).decode("utf-8")
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else {}
    except json.JSONDecodeError:
        return {}


def scan_all(table: Any) -> list[dict[str, Any]]:
    """Scan all items from a DynamoDB table using pagination."""
    items: list[dict[str, Any]] = []
    kwargs: dict[str, Any] = {}
    while True:
        resp = table.scan(**kwargs)
        items.extend(resp.get("Items", []))
        last_key = resp.get("LastEvaluatedKey")
        if not last_key:
            break
        kwargs["ExclusiveStartKey"] = last_key
    return items


def recommend_top_shelter(shelters: list[dict[str, Any]]) -> dict[str, Any] | None:
    """Pick the highest-urgency open shelter with remaining need."""
    open_shelters = [
        s
        for s in shelters
        if s.get("status") == "OPEN" and int(s.get("remainingNeed", 0)) > 0
    ]
    if not open_shelters:
        return None
    open_shelters.sort(
        key=lambda s: (
            URGENCY_WEIGHTS.get(str(s.get("urgency", "MEDIUM")).upper(), 1),
            int(s.get("remainingNeed", 0)),
        ),
        reverse=True,
    )
    return open_shelters[0]


def run_thermal_triage(
    detected_labels: list[dict[str, Any]],
    item_category: str,
    condition_notes: str,
    quantity: int,
    image_provided: bool,
) -> dict[str, Any]:
    """Score warmth grade (Grade A/B/C) from Rekognition labels and donor context."""
    score = 22.0
    matched_tier1: list[tuple[str, float]] = []
    matched_tier2: list[tuple[str, float]] = []
    matched_tier3: list[tuple[str, float]] = []

    for lbl in detected_labels:
        name = str(lbl.get("Name", "")).strip()
        lower = name.lower()
        conf = float(lbl.get("Confidence", 0.0))
        if lower in TIER1_LABELS:
            matched_tier1.append((name, conf))
        elif lower in TIER2_LABELS:
            matched_tier2.append((name, conf))
        elif lower in TIER3_LABELS:
            matched_tier3.append((name, conf))

    if matched_tier1:
        top_conf = max(c for _, c in matched_tier1)
        score += 36.0 + (top_conf / 100.0) * 20.0
    elif matched_tier2:
        top_conf = max(c for _, c in matched_tier2)
        score += 26.0 + (top_conf / 100.0) * 16.0
    elif matched_tier3:
        top_conf = max(c for _, c in matched_tier3)
        score += 16.0 + (top_conf / 100.0) * 12.0
    elif not image_provided:
        # Base score from declared category when photo is intentionally omitted.
        cat_lower = item_category.lower()
        if any(k in cat_lower for k in ("coat", "jacket", "parka", "blanket", "quilt")):
            score += 36.0
        elif any(k in cat_lower for k in ("sweater", "hoodie", "fleece", "wool")):
            score += 28.0
        else:
            score += 16.0

    combined_text = f"{item_category} {condition_notes}".lower()
    tokens = set(re.findall(r"[a-z]+", combined_text))
    pos_hits = len(tokens & POSITIVE_NOTE_KEYWORDS)
    neg_hits = len(tokens & NEGATIVE_NOTE_KEYWORDS)

    score += min(pos_hits * 6.0, 24.0)
    score -= min(neg_hits * 12.0, 30.0)

    if quantity >= 5:
        score += 6.0
    elif quantity >= 3:
        score += 3.0

    bounded_score = max(15, min(99, round(score)))

    if bounded_score >= 78:
        warmth_grade = "Grade A"
        warmth_rating = "Heavy"
        thermal_rating = "5/5"
    elif bounded_score >= 55:
        warmth_grade = "Grade B"
        warmth_rating = "Medium"
        thermal_rating = "4/5"
    else:
        warmth_grade = "Grade C"
        warmth_rating = "Light"
        thermal_rating = "3/5"

    if matched_tier1:
        inferred_item = matched_tier1[0][0]
        top_confidence = round(matched_tier1[0][1] / 100.0, 2)
    elif matched_tier2:
        inferred_item = matched_tier2[0][0]
        top_confidence = round(matched_tier2[0][1] / 100.0, 2)
    elif matched_tier3:
        inferred_item = matched_tier3[0][0]
        top_confidence = round(matched_tier3[0][1] / 100.0, 2)
    else:
        inferred_item = item_category or "Winter Garment"
        top_confidence = round(bounded_score / 100.0, 2)

    formatted_labels = [
        {"name": str(l.get("Name", "")), "confidence": round(float(l.get("Confidence", 0.0)), 1)}
        for l in detected_labels[:8]
    ]

    return {
        "warmthGrade": warmth_grade,
        "warmthRating": warmth_rating,
        "thermalRating": thermal_rating,
        "thermalScore": bounded_score,
        "inferredItemType": item_category or inferred_item,
        "confidence": top_confidence,
        "detectedLabels": formatted_labels,
        "visionEngine": (
            "Amazon Rekognition DetectLabels + Thermal Triage Engine"
            if image_provided
            else "Thermal Triage Engine (Photo Optional Mode)"
        ),
    }


def publish_sns(subject: str, payload: dict[str, Any]) -> str:
    """Publish structured alert to SNS and return MessageId."""
    if not SNS_TOPIC_ARN:
        return f"local-{uuid.uuid4().hex[:8]}"
    resp = sns_client.publish(
        TopicArn=SNS_TOPIC_ARN,
        Subject=subject[:100],
        Message=json.dumps(payload, cls=DecimalEncoder),
    )
    return str(resp.get("MessageId", ""))


def write_audit_record(
    event_type: str,
    route: str,
    delivery_status: str,
    sns_message_id: str,
    extra: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Persist an audit log entry in WarmHands-Dispatches."""
    audit_id = f"AUD-{uuid.uuid4().hex[:8].upper()}"
    item: dict[str, Any] = {
        "dispatchId": audit_id,
        "recordType": "AUDIT",
        "eventType": event_type,
        "route": route,
        "deliveryStatus": delivery_status,
        "snsMessageId": sns_message_id,
        "timestamp": now_ist_iso(),
        "clockIst": now_ist_clock(),
    }
    if extra:
        item.update(extra)
    dispatches_table.put_item(Item=item)
    return item


def handle_upload_url(event: dict[str, Any]) -> dict[str, Any]:
    """POST /upload-url: Generate S3 presigned PUT URL for donation photos."""
    body = parse_body(event)
    raw_name = str(body.get("fileName", "donation.jpg")).strip()
    content_type = str(body.get("contentType", "image/jpeg")).strip().lower()

    allowed_types = {"image/jpeg", "image/jpg", "image/png"}
    if content_type not in allowed_types:
        return json_response(
            400,
            {"error": "BAD_REQUEST", "message": "Only image/jpeg and image/png are supported."},
        )
    if content_type == "image/jpg":
        content_type = "image/jpeg"

    safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", raw_name) or "donation.jpg"
    s3_key = f"pledges/{uuid.uuid4().hex[:12]}-{safe_name}"

    upload_url = s3_client.generate_presigned_url(
        "put_object",
        Params={
            "Bucket": BUCKET_NAME,
            "Key": s3_key,
            "ContentType": content_type,
        },
        ExpiresIn=900,
    )

    return json_response(
        200,
        {
            "uploadUrl": upload_url,
            "s3Key": s3_key,
            "bucket": BUCKET_NAME,
            "contentType": content_type,
            "expiresIn": 900,
        },
    )


def handle_create_pledge(event: dict[str, Any]) -> dict[str, Any]:
    """POST /pledges: Inspect S3 photo via Rekognition, grade warmth, and store pledge."""
    started = time.perf_counter()
    body = parse_body(event)

    donor_name = str(body.get("donorName", "Anonymous Hostel Donor")).strip() or "Anonymous Hostel Donor"
    hostel_zone = str(body.get("hostelZone", "MVSR Hostel-B")).strip() or "MVSR Hostel-B"
    item_category = str(body.get("itemCategory", "")).strip()
    condition_notes = str(body.get("conditionNotes", "")).strip()
    s3_key = str(body.get("s3Key", "")).strip()

    try:
        quantity = int(body.get("quantity", 1))
    except (TypeError, ValueError):
        quantity = 1
    quantity = max(1, min(500, quantity))

    detected_labels: list[dict[str, Any]] = []
    image_provided = bool(s3_key)

    if s3_key:
        try:
            rek_resp = rekognition_client.detect_labels(
                Image={"S3Object": {"Bucket": BUCKET_NAME, "Name": s3_key}},
                MaxLabels=15,
                MinConfidence=55.0,
            )
            detected_labels = rek_resp.get("Labels", [])
        except (
            rekognition_client.exceptions.InvalidS3ObjectException,
            rekognition_client.exceptions.InvalidImageFormatException,
        ) as exc:
            return json_response(
                400,
                {
                    "error": "INVALID_IMAGE",
                    "message": f"Rekognition could not inspect uploaded S3 image: {exc}",
                },
            )

    triage = run_thermal_triage(
        detected_labels=detected_labels,
        item_category=item_category,
        condition_notes=condition_notes,
        quantity=quantity,
        image_provided=image_provided,
    )

    shelters = scan_all(shelters_table)
    top_shelter = recommend_top_shelter(shelters)
    rec_shelter_id = top_shelter["shelterId"] if top_shelter else "shelter-nampally"
    rec_shelter_name = (
        top_shelter["name"] if top_shelter else "Nampally Night Shelter"
    )

    pledge_id = f"DON-{uuid.uuid4().hex[:6].upper()}"
    created_at = now_ist_iso()

    pledge_item: dict[str, Any] = {
        "pledgeId": pledge_id,
        "donorName": donor_name,
        "hostelZone": hostel_zone,
        "itemType": triage["inferredItemType"],
        "quantity": quantity,
        "conditionNotes": condition_notes or "Verified winter gear donation",
        "s3Key": s3_key,
        "warmthGrade": triage["warmthGrade"],
        "warmthRating": triage["warmthRating"],
        "thermalRating": triage["thermalRating"],
        "thermalScore": triage["thermalScore"],
        "confidence": Decimal(str(triage["confidence"])),
        "detectedLabels": [
            {"name": l["name"], "confidence": Decimal(str(l["confidence"]))}
            for l in triage["detectedLabels"]
        ],
        "visionEngine": triage["visionEngine"],
        "recommendedShelterId": rec_shelter_id,
        "recommendedShelter": rec_shelter_name,
        "status": "PLEDGED",
        "createdAt": created_at,
    }

    pledges_table.put_item(Item=pledge_item)

    sns_msg_id = publish_sns(
        f"WarmHands Intake: {pledge_id} ({triage['warmthGrade']})",
        {
            "event": "REKOGNITION_VERIFIED",
            "pledgeId": pledge_id,
            "hostelZone": hostel_zone,
            "warmthGrade": triage["warmthGrade"],
            "recommendedShelter": rec_shelter_name,
            "quantity": quantity,
        },
    )

    write_audit_record(
        event_type="REKOGNITION_VERIFIED",
        route=f"{pledge_id} ({hostel_zone} -> {rec_shelter_name})",
        delivery_status="SNS_PUBLISHED",
        sns_message_id=sns_msg_id,
        extra={
            "pledgeId": pledge_id,
            "shelterId": rec_shelter_id,
            "shelterName": rec_shelter_name,
            "warmthGrade": triage["warmthGrade"],
        },
    )

    image_url = ""
    if s3_key:
        image_url = s3_client.generate_presigned_url(
            "get_object",
            Params={"Bucket": BUCKET_NAME, "Key": s3_key},
            ExpiresIn=3600,
        )

    latency_ms = round((time.perf_counter() - started) * 1000)
    response_pledge = dict(pledge_item)
    response_pledge["imageUrl"] = image_url
    response_pledge["latencyMs"] = latency_ms

    return json_response(201, {"pledge": response_pledge, "latencyMs": latency_ms})


def handle_claim_batch(event: dict[str, Any]) -> dict[str, Any]:
    """POST /claims: Atomically claim shelter batch with DynamoDB ConditionExpression."""
    started = time.perf_counter()
    body = parse_body(event)

    shelter_id = str(body.get("shelterId", "")).strip()
    volunteer_name = str(body.get("volunteerName", "Ravi K.")).strip() or "Ravi K."
    pledge_id = str(body.get("pledgeId", "")).strip()
    request_tag = str(body.get("requestTag", "")).strip()

    if not shelter_id:
        return json_response(
            400, {"error": "BAD_REQUEST", "message": "shelterId is required."}
        )

    try:
        qty = int(body.get("quantity", 1))
    except (TypeError, ValueError):
        return json_response(
            400, {"error": "BAD_REQUEST", "message": "quantity must be an integer."}
        )

    if qty < 1:
        return json_response(
            400, {"error": "BAD_REQUEST", "message": "quantity must be at least 1."}
        )

    ts = now_ist_iso()

    try:
        update_resp = shelters_table.update_item(
            Key={"shelterId": shelter_id},
            UpdateExpression="SET remainingNeed = remainingNeed - :qty, updatedAt = :ts, lastClaimedBy = :vol",
            ConditionExpression="#status = :open AND remainingNeed >= :qty",
            ExpressionAttributeNames={"#status": "status"},
            ExpressionAttributeValues={
                ":open": "OPEN",
                ":qty": qty,
                ":ts": ts,
                ":vol": volunteer_name,
            },
            ReturnValues="ALL_NEW",
        )
    except shelters_table.meta.client.exceptions.ConditionalCheckFailedException:
        latency_ms = round((time.perf_counter() - started) * 1000)
        conflict_msg = (
            f"ConditionalCheckFailedException: Shelter {shelter_id} is already FULFILLED "
            f"or has remainingNeed < {qty}. Double-claim prevented."
        )
        write_audit_record(
            event_type="LOCK_CONFLICT_REJECTED",
            route=f"{shelter_id} ({volunteer_name} 409)",
            delivery_status="409_PREVENTED",
            sns_message_id="none-rejected",
            extra={
                "shelterId": shelter_id,
                "volunteerName": volunteer_name,
                "quantity": qty,
                "requestTag": request_tag,
                "latencyMs": latency_ms,
            },
        )
        return json_response(
            409,
            {
                "error": "CONFLICT",
                "statusCode": 409,
                "message": conflict_msg,
                "shelterId": shelter_id,
                "volunteerName": volunteer_name,
                "quantity": qty,
                "latencyMs": latency_ms,
            },
        )

    updated_shelter = update_resp["Attributes"]
    new_remaining = int(updated_shelter.get("remainingNeed", 0))

    if new_remaining == 0:
        try:
            fulfilled_resp = shelters_table.update_item(
                Key={"shelterId": shelter_id},
                UpdateExpression="SET #status = :fulfilled, updatedAt = :ts",
                ConditionExpression="remainingNeed = :zero",
                ExpressionAttributeNames={"#status": "status"},
                ExpressionAttributeValues={
                    ":fulfilled": "FULFILLED",
                    ":zero": 0,
                    ":ts": now_ist_iso(),
                },
                ReturnValues="ALL_NEW",
            )
            updated_shelter = fulfilled_resp["Attributes"]
        except shelters_table.meta.client.exceptions.ConditionalCheckFailedException:
            pass

    if pledge_id:
        try:
            pledges_table.update_item(
                Key={"pledgeId": pledge_id},
                UpdateExpression="SET #status = :claimed, claimedBy = :vol, assignedShelterId = :sid",
                ConditionExpression=Attr("pledgeId").exists() & Attr("status").eq("PLEDGED"),
                ExpressionAttributeNames={"#status": "status"},
                ExpressionAttributeValues={
                    ":claimed": "CLAIMED",
                    ":vol": volunteer_name,
                    ":sid": shelter_id,
                },
            )
        except pledges_table.meta.client.exceptions.ConditionalCheckFailedException:
            pass

    shelter_name = str(updated_shelter.get("name", shelter_id))
    origin_hostel = str(updated_shelter.get("nearestHostel", "MVSR Hostel-B"))
    route_str = f"{origin_hostel} -> {shelter_name}"

    dispatch_id = f"DSP-{uuid.uuid4().hex[:6].upper()}"
    sns_payload = {
        "event": "BATCH_LOCK_ACQUIRED",
        "dispatchId": dispatch_id,
        "shelterId": shelter_id,
        "shelterName": shelter_name,
        "volunteerName": volunteer_name,
        "quantityClaimed": qty,
        "remainingNeed": new_remaining,
        "shelterStatus": updated_shelter.get("status", "OPEN"),
        "timestamp": ts,
    }
    sns_msg_id = publish_sns(
        f"WarmHands Dispatch {dispatch_id}: {qty} items -> {shelter_name}",
        sns_payload,
    )

    dispatch_item: dict[str, Any] = {
        "dispatchId": dispatch_id,
        "recordType": "DISPATCH",
        "eventType": "BATCH_LOCK_ACQUIRED",
        "shelterId": shelter_id,
        "shelterName": shelter_name,
        "originHostel": origin_hostel,
        "route": route_str,
        "volunteerName": volunteer_name,
        "quantity": qty,
        "remainingNeedAfter": new_remaining,
        "stage": 1,
        "status": "BATCH_CLAIMED",
        "deliveryStatus": "SNS_PUBLISHED",
        "snsMessageId": sns_msg_id,
        "pledgeId": pledge_id,
        "requestTag": request_tag,
        "timestamp": ts,
        "clockIst": now_ist_clock(),
    }
    dispatches_table.put_item(Item=dispatch_item)

    latency_ms = round((time.perf_counter() - started) * 1000)
    return json_response(
        200,
        {
            "statusCode": 200,
            "status": "CLAIMED",
            "message": f"Atomically claimed {qty} items for {shelter_name}.",
            "dispatch": dispatch_item,
            "shelter": updated_shelter,
            "snsMessageId": sns_msg_id,
            "latencyMs": latency_ms,
        },
    )


def handle_dispatch_action(event: dict[str, Any]) -> dict[str, Any]:
    """POST /dispatches/action: Advance dispatch stage or trigger mid-route reroute with SNS."""
    body = parse_body(event)
    dispatch_id = str(body.get("dispatchId", "")).strip()
    action = str(body.get("action", "")).strip().upper()
    target_shelter_id = str(body.get("targetShelterId", "")).strip()

    if not dispatch_id or action not in {"ADVANCE_STAGE", "REROUTE"}:
        return json_response(
            400,
            {
                "error": "BAD_REQUEST",
                "message": "dispatchId and action (ADVANCE_STAGE or REROUTE) are required.",
            },
        )

    existing = dispatches_table.get_item(Key={"dispatchId": dispatch_id}).get("Item")
    if not existing:
        return json_response(404, {"error": "NOT_FOUND", "message": "Dispatch not found."})

    ts = now_ist_iso()

    if action == "ADVANCE_STAGE":
        current_stage = int(existing.get("stage", 1))
        next_stage = min(3, current_stage + 1)
        stage_status_map = {
            1: ("BATCH_CLAIMED", "SNS_PUBLISHED", "BATCH_LOCK_ACQUIRED"),
            2: ("PICKED_UP", "IN_TRANSIT", "DISPATCH_PICKED_UP"),
            3: ("DELIVERED", "DELIVERED", "DISPATCH_DELIVERED"),
        }
        new_status, delivery_status, event_type = stage_status_map[next_stage]
        resp = dispatches_table.update_item(
            Key={"dispatchId": dispatch_id},
            UpdateExpression="SET stage = :st, #status = :status, deliveryStatus = :ds, updatedAt = :ts",
            ExpressionAttributeNames={"#status": "status"},
            ExpressionAttributeValues={
                ":st": next_stage,
                ":status": new_status,
                ":ds": delivery_status,
                ":ts": ts,
            },
            ReturnValues="ALL_NEW",
        )
        updated_dispatch = resp["Attributes"]
        sns_msg_id = publish_sns(
            f"WarmHands {event_type}: {dispatch_id}",
            {
                "event": event_type,
                "dispatchId": dispatch_id,
                "stage": next_stage,
                "status": new_status,
                "route": updated_dispatch.get("route", ""),
            },
        )
        audit = write_audit_record(
            event_type=event_type,
            route=str(updated_dispatch.get("route", dispatch_id)),
            delivery_status=delivery_status,
            sns_message_id=sns_msg_id,
            extra={"targetDispatchId": dispatch_id},
        )
        return json_response(200, {"dispatch": updated_dispatch, "audit": audit, "snsMessageId": sns_msg_id})

    previous_shelter_name = str(existing.get("shelterName") or existing.get("shelterId") or "Previous Shelter")
    current_sid = existing.get("shelterId")

    # REROUTE action: always pick a different shelter from the current destination
    shelters = scan_all(shelters_table)
    target_shelter = None
    if target_shelter_id and target_shelter_id != current_sid:
        for s in shelters:
            if s.get("shelterId") == target_shelter_id:
                target_shelter = s
                break
    if not target_shelter:
        candidates = [s for s in shelters if s.get("shelterId") != current_sid]
        target_shelter = recommend_top_shelter(candidates)
        if not target_shelter and candidates:
            target_shelter = candidates[0]
        if not target_shelter:
            target_shelter = recommend_top_shelter(shelters)

    new_shelter_name = (
        target_shelter["name"] if target_shelter else "Secunderabad Railway Shelter"
    )
    new_shelter_id = (
        target_shelter["shelterId"] if target_shelter else "shelter-secunderabad"
    )
    origin = str(existing.get("originHostel", "MVSR Hostel-B"))
    new_route = f"{origin} -> {new_shelter_name} (RE-ROUTED)"

    resp = dispatches_table.update_item(
        Key={"dispatchId": dispatch_id},
        UpdateExpression="SET shelterId = :sid, shelterName = :sname, #route = :rt, deliveryStatus = :ds, updatedAt = :ts",
        ExpressionAttributeNames={"#route": "route"},
        ExpressionAttributeValues={
            ":sid": new_shelter_id,
            ":sname": new_shelter_name,
            ":rt": new_route,
            ":ds": "REROUTED_SNS",
            ":ts": ts,
        },
        ReturnValues="ALL_NEW",
    )
    updated_dispatch = resp["Attributes"]
    sns_msg_id = publish_sns(
        f"WarmHands MID_ROUTE_REROUTE: {previous_shelter_name} -> {new_shelter_name}",
        {
            "event": "MID_ROUTE_REROUTE_ALERT",
            "dispatchId": dispatch_id,
            "previousShelterName": previous_shelter_name,
            "newShelterId": new_shelter_id,
            "newShelterName": new_shelter_name,
            "route": f"{previous_shelter_name} -> {new_shelter_name}",
        },
    )
    audit = write_audit_record(
        event_type="MID_ROUTE_REROUTE_ALERT",
        route=f"{previous_shelter_name} -> {new_shelter_name}",
        delivery_status="REROUTED_SNS",
        sns_message_id=sns_msg_id,
        extra={
            "targetDispatchId": dispatch_id,
            "previousShelterName": previous_shelter_name,
            "shelterId": new_shelter_id,
            "shelterName": new_shelter_name,
        },
    )
    return json_response(200, {"dispatch": updated_dispatch, "audit": audit, "snsMessageId": sns_msg_id})


def clear_table_items(table: Any, pk_name: str) -> None:
    """Delete all existing items from a DynamoDB table idempotently."""
    items = scan_all(table)
    if not items:
        return
    with table.batch_writer() as batch:
        for item in items:
            batch.delete_item(Key={pk_name: item[pk_name]})


def handle_reset() -> dict[str, Any]:
    """POST /reset: Restore clean 5 Hyderabad shelters, 3 pledges, and 2 dispatches."""
    clear_table_items(shelters_table, "shelterId")
    clear_table_items(pledges_table, "pledgeId")
    clear_table_items(dispatches_table, "dispatchId")

    now = datetime.now(IST)
    ts_now = now.isoformat(timespec="milliseconds")

    shelters = [
        {
            "shelterId": "shelter-nampally",
            "name": "Nampally Night Shelter",
            "area": "Nampally",
            "zone": "South-Central",
            "distanceKm": Decimal("4.2"),
            "warden": "A. Rehman",
            "nearestHostel": "MVSR Hostel-B",
            "prioritySummary": "6 Heavy Quilted Jackets, 4 Thermal Blankets",
            "itemNeedLabel": "Heavy Jackets (Size L / XL)",
            "totalCapacity": 22,
            "remainingNeed": 10,
            "urgency": "CRITICAL",
            "status": "OPEN",
            "batchCode": "BATCH-08",
            "updatedAt": ts_now,
        },
        {
            "shelterId": "shelter-secunderabad",
            "name": "Secunderabad Railway Shelter",
            "area": "Secunderabad",
            "zone": "North-Rail",
            "distanceKm": Decimal("6.8"),
            "warden": "K. Padma",
            "nearestHostel": "Hostel-A",
            "prioritySummary": "5 Wool Blankets, 3 Insulated Parkas",
            "itemNeedLabel": "Thermal Wool Blankets & Parkas",
            "totalCapacity": 18,
            "remainingNeed": 8,
            "urgency": "CRITICAL",
            "status": "OPEN",
            "batchCode": "BATCH-09",
            "updatedAt": ts_now,
        },
        {
            "shelterId": "shelter-koti",
            "name": "Koti Night Shelter",
            "area": "Koti",
            "zone": "Central-Market",
            "distanceKm": Decimal("3.1"),
            "warden": "M. Srinivas",
            "nearestHostel": "Hostel-C",
            "prioritySummary": "4 Fleece Blankets, 2 Heavy Coats",
            "itemNeedLabel": "Insulated Parkas & Blankets",
            "totalCapacity": 16,
            "remainingNeed": 6,
            "urgency": "HIGH",
            "status": "OPEN",
            "batchCode": "BATCH-10",
            "updatedAt": ts_now,
        },
        {
            "shelterId": "shelter-charminar",
            "name": "Charminar Heritage Shelter",
            "area": "Charminar",
            "zone": "Old-City",
            "distanceKm": Decimal("5.4"),
            "warden": "F. Begum",
            "nearestHostel": "MVSR Hostel-B",
            "prioritySummary": "5 Thermal Blankets, 2 Knit Sweaters",
            "itemNeedLabel": "Thermal Blankets & Knitwear",
            "totalCapacity": 15,
            "remainingNeed": 7,
            "urgency": "HIGH",
            "status": "OPEN",
            "batchCode": "BATCH-11",
            "updatedAt": ts_now,
        },
        {
            "shelterId": "shelter-begumpet",
            "name": "Begumpet Transit Shelter",
            "area": "Begumpet",
            "zone": "North-West",
            "distanceKm": Decimal("8.1"),
            "warden": "R. Venkatesh",
            "nearestHostel": "Hostel-A",
            "prioritySummary": "3 Hoodies, 2 Wool Scarves",
            "itemNeedLabel": "Outerwear & Winter Hoodies",
            "totalCapacity": 14,
            "remainingNeed": 5,
            "urgency": "MEDIUM",
            "status": "OPEN",
            "batchCode": "BATCH-12",
            "updatedAt": ts_now,
        },
    ]

    with shelters_table.batch_writer() as batch:
        for s in shelters:
            batch.put_item(Item=s)

    pledges = [
        {
            "pledgeId": "DON-1042",
            "donorName": "Ananya Reddy",
            "hostelZone": "MVSR Hostel-B",
            "itemType": "Heavy Quilted Jacket",
            "quantity": 6,
            "conditionNotes": "Clean heavy quilted winter jackets, Size L",
            "s3Key": "",
            "warmthGrade": "Grade A",
            "warmthRating": "Heavy",
            "thermalRating": "5/5",
            "thermalScore": 94,
            "confidence": Decimal("0.98"),
            "detectedLabels": [
                {"name": "Coat", "confidence": Decimal("98.2")},
                {"name": "Jacket", "confidence": Decimal("96.8")},
                {"name": "Outerwear", "confidence": Decimal("95.1")},
            ],
            "visionEngine": "Amazon Rekognition DetectLabels + Thermal Triage Engine",
            "recommendedShelterId": "shelter-nampally",
            "recommendedShelter": "Nampally Night Shelter",
            "status": "PLEDGED",
            "createdAt": (now - timedelta(minutes=8)).isoformat(timespec="milliseconds"),
        },
        {
            "pledgeId": "DON-1041",
            "donorName": "Karthik Rao",
            "hostelZone": "Hostel-A",
            "itemType": "Thermal Wool Blanket",
            "quantity": 5,
            "conditionNotes": "Heavy wool winter blankets, clean and folded",
            "s3Key": "",
            "warmthGrade": "Grade A",
            "warmthRating": "Heavy",
            "thermalRating": "5/5",
            "thermalScore": 92,
            "confidence": Decimal("0.96"),
            "detectedLabels": [
                {"name": "Blanket", "confidence": Decimal("96.4")},
                {"name": "Wool", "confidence": Decimal("91.5")},
                {"name": "Textile", "confidence": Decimal("89.0")},
            ],
            "visionEngine": "Amazon Rekognition DetectLabels + Thermal Triage Engine",
            "recommendedShelterId": "shelter-secunderabad",
            "recommendedShelter": "Secunderabad Railway Shelter",
            "status": "CLAIMED",
            "createdAt": (now - timedelta(minutes=22)).isoformat(timespec="milliseconds"),
        },
        {
            "pledgeId": "DON-1040",
            "donorName": "Meera Nair",
            "hostelZone": "Hostel-C",
            "itemType": "Fleece Pullover Hoodie",
            "quantity": 4,
            "conditionNotes": "Warm fleece hoodies and sweaters, good condition",
            "s3Key": "",
            "warmthGrade": "Grade B",
            "warmthRating": "Medium",
            "thermalRating": "4/5",
            "thermalScore": 74,
            "confidence": Decimal("0.91"),
            "detectedLabels": [
                {"name": "Hoodie", "confidence": Decimal("91.2")},
                {"name": "Sweater", "confidence": Decimal("88.4")},
                {"name": "Clothing", "confidence": Decimal("97.0")},
            ],
            "visionEngine": "Amazon Rekognition DetectLabels + Thermal Triage Engine",
            "recommendedShelterId": "shelter-koti",
            "recommendedShelter": "Koti Night Shelter",
            "status": "PLEDGED",
            "createdAt": (now - timedelta(minutes=35)).isoformat(timespec="milliseconds"),
        },
    ]

    with pledges_table.batch_writer() as batch:
        for p in pledges:
            batch.put_item(Item=p)

    dispatches = [
        {
            "dispatchId": "DSP-SEED01",
            "recordType": "DISPATCH",
            "eventType": "DISPATCH_PICKED_UP",
            "shelterId": "shelter-secunderabad",
            "shelterName": "Secunderabad Railway Shelter",
            "originHostel": "Hostel-A",
            "route": "Hostel-A -> Secunderabad Railway Shelter",
            "volunteerName": "Ravi K.",
            "quantity": 5,
            "remainingNeedAfter": 8,
            "stage": 2,
            "status": "PICKED_UP",
            "deliveryStatus": "IN_TRANSIT",
            "snsMessageId": "seed-sns-882a-491c",
            "timestamp": (now - timedelta(minutes=12)).isoformat(timespec="milliseconds"),
            "clockIst": (now - timedelta(minutes=12)).strftime("%H:%M:%S.%f")[:-3],
        },
        {
            "dispatchId": "DSP-SEED02",
            "recordType": "DISPATCH",
            "eventType": "WARDEN_HANDOFF_CONFIRMED",
            "shelterId": "shelter-koti",
            "shelterName": "Koti Night Shelter",
            "originHostel": "Hostel-C",
            "route": "Hostel-C -> Koti Night Shelter",
            "volunteerName": "Sneha M.",
            "quantity": 4,
            "remainingNeedAfter": 6,
            "stage": 3,
            "status": "DELIVERED",
            "deliveryStatus": "DELIVERED",
            "snsMessageId": "seed-sns-880f-112d",
            "timestamp": (now - timedelta(minutes=45)).isoformat(timespec="milliseconds"),
            "clockIst": (now - timedelta(minutes=45)).strftime("%H:%M:%S.%f")[:-3],
        },
    ]

    with dispatches_table.batch_writer() as batch:
        for d in dispatches:
            batch.put_item(Item=d)

    return json_response(
        200,
        {
            "status": "RESET",
            "message": "Demo state reset to 5 open Hyderabad shelters, 3 pledges, and 2 dispatches.",
            "counts": {
                "shelters": len(shelters),
                "pledges": len(pledges),
                "dispatches": len(dispatches),
            },
        },
    )


def handle_get_dashboard() -> dict[str, Any]:
    """GET /dashboard: Return live pledges, shelters, dispatches, and audit logs."""
    pledges = scan_all(pledges_table)
    shelters = scan_all(shelters_table)
    all_events = scan_all(dispatches_table)

    for p in pledges:
        s3_key = p.get("s3Key")
        if s3_key and not p.get("imageUrl"):
            p["imageUrl"] = s3_client.generate_presigned_url(
                "get_object",
                Params={"Bucket": BUCKET_NAME, "Key": s3_key},
                ExpiresIn=3600,
            )

    pledges.sort(key=lambda x: str(x.get("createdAt", "")), reverse=True)
    shelters.sort(
        key=lambda s: (
            1 if s.get("status") == "OPEN" else 0,
            URGENCY_WEIGHTS.get(str(s.get("urgency", "MEDIUM")).upper(), 1),
            int(s.get("remainingNeed", 0)),
        ),
        reverse=True,
    )

    dispatches = [e for e in all_events if e.get("recordType") == "DISPATCH"]
    dispatches.sort(key=lambda x: str(x.get("timestamp", "")), reverse=True)

    audit_logs = list(all_events)
    audit_logs.sort(key=lambda x: str(x.get("timestamp", "")), reverse=True)

    total_pledged_items = sum(int(p.get("quantity", 1)) for p in pledges)
    total_remaining_need = sum(
        int(s.get("remainingNeed", 0)) for s in shelters if s.get("status") == "OPEN"
    )
    open_shelters_count = sum(1 for s in shelters if s.get("status") == "OPEN")
    conflicts_prevented = sum(
        1 for e in all_events if e.get("eventType") == "LOCK_CONFLICT_REJECTED"
    )

    return json_response(
        200,
        {
            "region": REGION,
            "bucketName": BUCKET_NAME,
            "snsTopicArn": SNS_TOPIC_ARN,
            "summary": {
                "totalPledgedItems": total_pledged_items,
                "pledgesCount": len(pledges),
                "totalRemainingNeed": total_remaining_need,
                "openSheltersCount": open_shelters_count,
                "totalSheltersCount": len(shelters),
                "dispatchesCount": len(dispatches),
                "conflictsPrevented": conflicts_prevented,
            },
            "pledges": pledges,
            "shelters": shelters,
            "dispatches": dispatches,
            "auditLogs": audit_logs,
        },
    )


def lambda_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    """Entry point for API Gateway HTTP API v2 proxy integration."""
    method = (
        event.get("requestContext", {})
        .get("http", {})
        .get("method", event.get("httpMethod", "GET"))
        .upper()
    )
    path = event.get("rawPath", event.get("path", "/"))

    if method == "OPTIONS":
        return json_response(200, {"ok": True})

    try:
        if method == "POST" and path.endswith("/upload-url"):
            return handle_upload_url(event)
        if method == "POST" and path.endswith("/pledges"):
            return handle_create_pledge(event)
        if method == "POST" and path.endswith("/claims"):
            return handle_claim_batch(event)
        if method == "POST" and path.endswith("/dispatches/action"):
            return handle_dispatch_action(event)
        if method == "POST" and path.endswith("/reset"):
            return handle_reset()
        if method == "GET" and path.endswith("/dashboard"):
            return handle_get_dashboard()

        return json_response(
            404,
            {"error": "NOT_FOUND", "message": f"Route {method} {path} not found."},
        )
    except ClientError as exc:
        return json_response(
            500,
            {"error": "AWS_CLIENT_ERROR", "message": str(exc)},
        )
    except Exception as exc:
        return json_response(
            500,
            {"error": "INTERNAL_ERROR", "message": str(exc)},
        )
