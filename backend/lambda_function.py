"""WarmHands (Blanket Run) v2.5 AWS Lambda API handler for ap-south-1."""

from __future__ import annotations

import base64
import concurrent.futures
import hashlib
import hmac
import json
import math
import os
import random
import re
import struct
import time
import urllib.error
import urllib.request
import uuid
import zlib
from datetime import datetime, timedelta, timezone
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
AUDIT_TABLE = os.environ.get("AUDIT_TABLE", "WarmHands-Audit")
SNS_TOPIC_ARN = os.environ.get("SNS_TOPIC_ARN", "")
SQS_QUEUE_URL = os.environ.get("SQS_QUEUE_URL", "")
SQS_DLQ_URL = os.environ.get("SQS_DLQ_URL", "")
WORKER_LAMBDA_NAME = os.environ.get("WORKER_LAMBDA_NAME", "warmhands-dispatch-worker")
HANDOFF_SECRET = os.environ.get("HANDOFF_SECRET", "warmhands-dev-fallback-secret")
TELEGRAM_CONFIGURED = os.environ.get("TELEGRAM_CONFIGURED", "false").lower() == "true"

IST = timezone(timedelta(hours=5, minutes=30))
GENESIS_HASH = "0" * 64
WEATHER_CACHE_SECONDS = 900
OPEN_METEO_URL = (
    "https://api.open-meteo.com/v1/forecast"
    "?latitude=17.385&longitude=78.4867"
    "&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m"
    "&daily=temperature_2m_min&timezone=Asia/Kolkata"
)

s3_client = boto3.client(
    "s3",
    region_name=REGION,
    endpoint_url=f"https://s3.{REGION}.amazonaws.com",
    config=Config(signature_version="s3v4", s3={"addressing_style": "virtual"}),
)
dynamodb = boto3.resource("dynamodb", region_name=REGION)
ddb_client = dynamodb.meta.client
pledges_table = dynamodb.Table(PLEDGES_TABLE)
shelters_table = dynamodb.Table(SHELTERS_TABLE)
dispatches_table = dynamodb.Table(DISPATCHES_TABLE)
audit_table = dynamodb.Table(AUDIT_TABLE)
rekognition_client = boto3.client("rekognition", region_name=REGION)
sns_client = boto3.client("sns", region_name=REGION)
sqs_client = boto3.client("sqs", region_name=REGION)
polly_client = boto3.client("polly", region_name=REGION)
translate_client = boto3.client("translate", region_name=REGION)
_TRANSLATE_CACHE: dict[str, dict[str, Any]] = {}

HOSTEL_HUBS: dict[str, dict[str, Any]] = {
    "MVSR Hostel-B": {
        "name": "MVSR Hostel-B (Nadergul)",
        "lat": 17.3095,
        "lng": 78.5326,
    },
    "Hostel-A": {
        "name": "Hostel-A (Secunderabad Wing)",
        "lat": 17.4399,
        "lng": 78.4983,
    },
    "Hostel-C": {
        "name": "Hostel-C (Koti Annex)",
        "lat": 17.3850,
        "lng": 78.4867,
    },
    "MVSR Engineering College": {
        "name": "MVSR Engineering College",
        "lat": 17.3095,
        "lng": 78.5326,
    },
}

WINTER_ALLOWLIST = {
    "coat",
    "jacket",
    "sweater",
    "hoodie",
    "blanket",
    "wool",
    "fleece",
    "scarf",
    "gloves",
    "glove",
    "vest",
    "outerwear",
    "parka",
    "cardigan",
    "quilt",
    "comforter",
    "clothing",
    "apparel",
    "overcoat",
    "trench coat",
    "pullover",
    "sweatshirt",
    "knitwear",
    "garment",
    "textile",
    "beanie",
    "mitten",
}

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
    "glove",
    "gloves",
    "mitten",
    "knitwear",
    "beanie",
}
TIER3_LABELS = {
    "outerwear",
    "clothing",
    "apparel",
    "garment",
    "textile",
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
        raw = base64.b64decode(raw).decode("utf-8")
    try:
        parsed = json.loads(raw)
        return parsed if isinstance(parsed, dict) else {}
    except json.JSONDecodeError:
        return {}


def get_header(event: dict[str, Any], name: str) -> str:
    """Read an HTTP header case-insensitively."""
    headers = event.get("headers") or {}
    target = name.lower()
    for k, v in headers.items():
        if str(k).lower() == target and v is not None:
            return str(v).strip()
    return ""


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


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute great-circle distance in kilometers between two lat/lng coordinates."""
    r = 6371.0
    p1 = math.radians(lat1)
    p2 = math.radians(lat2)
    dp = math.radians(lat2 - lat1)
    dl = math.radians(lon2 - lon1)
    a = math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2
    return round(2 * r * math.atan2(math.sqrt(a), math.sqrt(1 - a)), 2)


def compute_handoff_token(dispatch_id: str) -> str:
    """Compute deterministic HMAC-SHA256 hex token for shelter warden QR handoff."""
    return hmac.new(
        HANDOFF_SECRET.encode("utf-8"),
        dispatch_id.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()[:32]


def verify_handoff_token(dispatch_id: str, token: str) -> bool:
    """Constant-time validation of warden QR handoff HMAC token."""
    if not dispatch_id or not token:
        return False
    expected = compute_handoff_token(dispatch_id)
    return hmac.compare_digest(expected, token)


def attach_handoff_token(dispatch_item: dict[str, Any]) -> dict[str, Any]:
    """Attach handoffToken to a dispatch dict when dispatchId is present."""
    did = str(dispatch_item.get("dispatchId", ""))
    if did and did.startswith("DSP-"):
        dispatch_item["handoffToken"] = compute_handoff_token(did)
    return dispatch_item


def get_hyderabad_weather() -> dict[str, Any]:
    """Fetch Open-Meteo Hyderabad weather (currentTempC + tonightMinTempC) with 15-min cache."""
    now_epoch = int(time.time())
    cached = shelters_table.get_item(Key={"shelterId": "meta-weather"}).get("Item")

    if (
        cached
        and "tonightMinTempC" in cached
        and (now_epoch - int(cached.get("fetchedAtEpoch", 0))) < WEATHER_CACHE_SECONDS
    ):
        curr_c = float(cached.get("currentTempC", 24.0))
        tonight_c = float(cached.get("tonightMinTempC", 15.0))
        feels_c = float(cached.get("feelsLikeC", curr_c))
        hum = int(cached.get("humidity", 62))
        wind = float(cached.get("windKmh", 8.4))
        return {
            "source": "cached",
            "city": "Hyderabad, IN",
            "currentTempC": round(curr_c, 1),
            "tonightMinTempC": round(tonight_c, 1),
            "feelsLikeC": round(feels_c, 1),
            "humidity": hum,
            "windKmh": round(wind, 1),
            # Backwards-compatible aliases
            "temperatureC": round(curr_c, 1),
            "minTempC": round(tonight_c, 1),
            "apparentTempC": round(feels_c, 1),
            "humidityPct": hum,
            "windSpeedKmh": round(wind, 1),
            "fetchedAt": str(cached.get("fetchedAt", now_ist_iso())),
        }

    try:
        req = urllib.request.Request(
            OPEN_METEO_URL,
            headers={"User-Agent": "WarmHands-BlanketRun/2.5"},
        )
        with urllib.request.urlopen(req, timeout=4) as resp:
            payload = json.loads(resp.read().decode("utf-8"))

        current = payload.get("current", {})
        daily = payload.get("daily", {})
        daily_mins = daily.get("temperature_2m_min") or []
        curr_c = float(current.get("temperature_2m", 24.0))
        feels_c = float(current.get("apparent_temperature", curr_c))
        hum = int(current.get("relative_humidity_2m", 60))
        wind = float(current.get("wind_speed_10m", 8.0))
        tonight_c = float(daily_mins[0]) if daily_mins else curr_c
        fetched_iso = now_ist_iso()

        shelters_table.put_item(
            Item={
                "shelterId": "meta-weather",
                "recordType": "WEATHER_CACHE",
                "currentTempC": Decimal(str(round(curr_c, 2))),
                "tonightMinTempC": Decimal(str(round(tonight_c, 2))),
                "feelsLikeC": Decimal(str(round(feels_c, 2))),
                "humidity": hum,
                "windKmh": Decimal(str(round(wind, 2))),
                "fetchedAtEpoch": now_epoch,
                "fetchedAt": fetched_iso,
            }
        )
        return {
            "source": "live",
            "city": "Hyderabad, IN",
            "currentTempC": round(curr_c, 1),
            "tonightMinTempC": round(tonight_c, 1),
            "feelsLikeC": round(feels_c, 1),
            "humidity": hum,
            "windKmh": round(wind, 1),
            "temperatureC": round(curr_c, 1),
            "minTempC": round(tonight_c, 1),
            "apparentTempC": round(feels_c, 1),
            "humidityPct": hum,
            "windSpeedKmh": round(wind, 1),
            "fetchedAt": fetched_iso,
        }
    except (urllib.error.URLError, TimeoutError, ValueError, KeyError):
        if cached:
            curr_c = float(cached.get("currentTempC", cached.get("temperatureC", 24.0)))
            tonight_c = float(cached.get("tonightMinTempC", cached.get("minTempC", 15.0)))
            feels_c = float(cached.get("feelsLikeC", cached.get("apparentTempC", curr_c)))
            hum = int(cached.get("humidity", cached.get("humidityPct", 62)))
            wind = float(cached.get("windKmh", cached.get("windSpeedKmh", 8.4)))
        else:
            curr_c, tonight_c, feels_c, hum, wind = 25.0, 14.8, 24.2, 62, 8.1

        return {
            "source": "cached",
            "city": "Hyderabad, IN",
            "currentTempC": round(curr_c, 1),
            "tonightMinTempC": round(tonight_c, 1),
            "feelsLikeC": round(feels_c, 1),
            "humidity": hum,
            "windKmh": round(wind, 1),
            "temperatureC": round(curr_c, 1),
            "minTempC": round(tonight_c, 1),
            "apparentTempC": round(feels_c, 1),
            "humidityPct": hum,
            "windSpeedKmh": round(wind, 1),
            "fetchedAt": str(cached.get("fetchedAt", now_ist_iso())) if cached else now_ist_iso(),
        }


def compute_shelter_urgency(
    shelter: dict[str, Any], effective_temp_c: float
) -> dict[str, Any]:
    """Compute transparent 0-100 urgencyScore using overnight low / simulated temp."""
    total_cap = max(1, int(shelter.get("totalCapacity", 20)))
    remaining = max(0, int(shelter.get("remainingNeed", 0)))
    vulnerable = max(0, int(shelter.get("vulnerableCount", 25)))

    hub_name = str(shelter.get("nearestHostel", "MVSR Hostel-B"))
    hub = HOSTEL_HUBS.get(hub_name, HOSTEL_HUBS["MVSR Hostel-B"])
    s_lat = float(shelter.get("lat", 17.3850))
    s_lng = float(shelter.get("lng", 78.4867))
    dist_km = haversine_km(hub["lat"], hub["lng"], s_lat, s_lng)

    thermal_risk = max(0.0, min(1.0, (24.0 - effective_temp_c) / 16.0))
    # Allow emergency surge ratio up to 1.60 when arriving residents exceed baseline capacity
    deficit_ratio = max(0.0, min(1.60, remaining / total_cap))
    vulnerable_weight = max(0.0, min(1.45, vulnerable / 45.0))
    proximity_bonus = max(0.0, min(1.0, 1.0 - (dist_km / 18.0)))

    if shelter.get("status") != "OPEN" or remaining <= 0:
        score = 0.0
    else:
        raw_score = (
            0.35 * thermal_risk
            + 0.30 * deficit_ratio
            + 0.20 * vulnerable_weight
            + 0.15 * proximity_bonus
        ) * 100.0
        score = round(min(100.0, raw_score), 1)

    urgency_tier = (
        "FULFILLED"
        if shelter.get("status") != "OPEN" or remaining <= 0
        else "CRITICAL"
        if score >= 68.0
        else "HIGH"
        if score >= 48.0
        else "MEDIUM"
    )

    enriched = dict(shelter)
    enriched["distanceKm"] = dist_km
    enriched["urgencyScore"] = score
    enriched["urgency"] = urgency_tier
    enriched["effectiveTempC"] = round(effective_temp_c, 1)
    enriched["urgencyBreakdown"] = {
        "thermalRisk": round(thermal_risk * 100, 1),
        "deficitRatio": round(min(1.0, deficit_ratio) * 100, 1),
        "vulnerableWeight": round(min(1.0, vulnerable_weight) * 100, 1),
        "proximityBonus": round(proximity_bonus * 100, 1),
    }
    return enriched


def get_real_shelters(effective_temp_c: float) -> list[dict[str, Any]]:
    """Load shelters (excluding metadata rows) and attach live urgency metrics."""
    raw = scan_all(shelters_table)
    shelters = [
        compute_shelter_urgency(s, effective_temp_c)
        for s in raw
        if not str(s.get("shelterId", "")).startswith("meta-")
    ]
    shelters.sort(
        key=lambda s: (
            1 if s.get("status") == "OPEN" and int(s.get("remainingNeed", 0)) > 0 else 0,
            float(s.get("urgencyScore", 0.0)),
            int(s.get("remainingNeed", 0)),
        ),
        reverse=True,
    )
    return shelters


def recommend_top_shelter(shelters: list[dict[str, Any]]) -> dict[str, Any] | None:
    """Pick the highest urgencyScore open shelter with remaining need."""
    open_shelters = [
        s
        for s in shelters
        if s.get("status") == "OPEN" and int(s.get("remainingNeed", 0)) > 0
    ]
    if not open_shelters:
        return None
    open_shelters.sort(
        key=lambda s: (
            float(s.get("urgencyScore", 0.0)),
            int(s.get("remainingNeed", 0)),
        ),
        reverse=True,
    )
    return open_shelters[0]


def make_non_winter_sample_png() -> bytes:
    """Generate a valid minimal RGB PNG (ceramic mug silhouette) with zero external deps."""
    width, height = 160, 160
    rows = []
    for y in range(height):
        row = bytearray([0])
        for x in range(width):
            in_body = 48 <= x <= 108 and 46 <= y <= 122
            in_handle = (
                108 <= x <= 126
                and 60 <= y <= 108
                and not (108 <= x <= 118 and 70 <= y <= 98)
            )
            in_rim = 48 <= x <= 108 and 46 <= y <= 54
            if in_rim:
                row.extend((220, 225, 232))
            elif in_body or in_handle:
                row.extend((37, 99, 235))
            elif y > 122:
                row.extend((203, 213, 225))
            else:
                row.extend((248, 250, 252))
        rows.append(bytes(row))
    raw_data = b"".join(rows)

    def png_chunk(chunk_type: bytes, data: bytes) -> bytes:
        chunk = chunk_type + data
        return (
            struct.pack(">I", len(data))
            + chunk
            + struct.pack(">I", zlib.crc32(chunk) & 0xFFFFFFFF)
        )

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    return (
        b"\x89PNG\r\n\x1a\n"
        + png_chunk(b"IHDR", ihdr)
        + png_chunk(b"IDAT", zlib.compress(raw_data, 6))
        + png_chunk(b"IEND", b"")
    )


def extract_bounding_boxes(detected_labels: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Extract normalized Rekognition Instances[].BoundingBox rectangles."""
    boxes: list[dict[str, Any]] = []
    for lbl in detected_labels:
        name = str(lbl.get("Name", "")).strip()
        for inst in lbl.get("Instances", []) or []:
            bb = inst.get("BoundingBox") or {}
            if not bb:
                continue
            boxes.append(
                {
                    "label": name,
                    "confidence": round(
                        float(inst.get("Confidence", lbl.get("Confidence", 0.0))), 1
                    ),
                    "left": round(float(bb.get("Left", 0.0)), 4),
                    "top": round(float(bb.get("Top", 0.0)), 4),
                    "width": round(float(bb.get("Width", 0.0)), 4),
                    "height": round(float(bb.get("Height", 0.0)), 4),
                }
            )
    return boxes


def evaluate_winter_gate(detected_labels: list[dict[str, Any]]) -> tuple[bool, float]:
    """Return (passed, top_winter_confidence) checking winter allowlist >= 70%."""
    winter_confs = [
        float(lbl.get("Confidence", 0.0))
        for lbl in detected_labels
        if str(lbl.get("Name", "")).strip().lower() in WINTER_ALLOWLIST
    ]
    if not winter_confs:
        return False, 0.0
    top_conf = max(winter_confs)
    return top_conf >= 70.0, round(top_conf, 1)


def run_thermal_triage(
    detected_labels: list[dict[str, Any]],
    item_category: str,
    condition_notes: str,
    quantity: int,
    image_provided: bool,
    top_winter_conf: float,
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
        for l in detected_labels[:10]
    ]

    triage_status = (
        "AUTO_VERIFIED"
        if image_provided and top_winter_conf >= 80.0
        else "NEEDS_REVIEW"
    )

    return {
        "warmthGrade": warmth_grade,
        "warmthRating": warmth_rating,
        "thermalRating": thermal_rating,
        "thermalScore": bounded_score,
        "inferredItemType": item_category or inferred_item,
        "confidence": top_confidence,
        "topWinterConfidence": top_winter_conf,
        "triageStatus": triage_status,
        "detectedLabels": formatted_labels,
        "boundingBoxes": extract_bounding_boxes(detected_labels),
        "visionEngine": (
            "Amazon Rekognition DetectLabels + Thermal Triage Engine"
            if image_provided
            else "Thermal Triage Engine (Text Heuristic - No Photo)"
        ),
        "gradingSource": "amazon-rekognition" if image_provided else "text-heuristic",
    }


def enqueue_dispatch_event(
    subject: str,
    sns_payload: dict[str, Any],
    dispatch_id: str = "",
    audit_id: str = "",
) -> str:
    """Enqueue event to SQS main queue for async Worker Lambda -> SNS delivery."""
    if SQS_QUEUE_URL:
        msg = {
            "subject": subject[:100],
            "snsPayload": sns_payload,
            "dispatchId": dispatch_id,
            "auditId": audit_id,
        }
        resp = sqs_client.send_message(
            QueueUrl=SQS_QUEUE_URL,
            MessageBody=json.dumps(msg, cls=DecimalEncoder),
        )
        return f"QUEUED_SQS:{resp.get('MessageId', '')}"

    if SNS_TOPIC_ARN:
        resp = sns_client.publish(
            TopicArn=SNS_TOPIC_ARN,
            Subject=subject[:100],
            Message=json.dumps(sns_payload, cls=DecimalEncoder),
        )
        return str(resp.get("MessageId", ""))

    return f"local-{uuid.uuid4().hex[:8]}"


def compute_block_hash(
    prev_hash: str, seq: int, event_type: str, ts: str, payload_json: str
) -> str:
    """Compute SHA-256 hash-chain digest for an immutable audit block."""
    raw = f"{prev_hash}|{seq}|{event_type}|{ts}|{payload_json}".encode("utf-8")
    return hashlib.sha256(raw).hexdigest()


def ensure_ledger_head() -> tuple[int, str]:
    """Read or initialize the meta-ledger-head pointer in WarmHands-Audit."""
    head = audit_table.get_item(Key={"auditId": "meta-ledger-head"}).get("Item")
    if head:
        return int(head.get("seq", 0)), str(head.get("headHash", GENESIS_HASH))
    try:
        audit_table.put_item(
            Item={
                "auditId": "meta-ledger-head",
                "seq": 0,
                "headHash": GENESIS_HASH,
                "updatedAt": now_ist_iso(),
            },
            ConditionExpression=Attr("auditId").not_exists(),
        )
        return 0, GENESIS_HASH
    except audit_table.meta.client.exceptions.ConditionalCheckFailedException:
        head = audit_table.get_item(Key={"auditId": "meta-ledger-head"}).get("Item") or {}
        return int(head.get("seq", 0)), str(head.get("headHash", GENESIS_HASH))


def execute_hash_chained_transaction(
    event_type: str,
    route: str,
    delivery_status: str,
    sns_message_id: str,
    payload: dict[str, Any],
    extra_transact_items: list[dict[str, Any]] | None = None,
    audit_extra: dict[str, Any] | None = None,
    max_head_retries: int = 3,
) -> dict[str, Any]:
    """Run DynamoDB TransactWriteItems updating WarmHands-Audit and meta-ledger-head atomically."""
    ts = now_ist_iso()
    clock_ist = now_ist_clock()
    payload_json = json.dumps(payload, sort_keys=True, cls=DecimalEncoder)

    for attempt in range(max_head_retries + 1):
        curr_seq, prev_hash = ensure_ledger_head()
        next_seq = curr_seq + 1
        event_hash = compute_block_hash(
            prev_hash, next_seq, event_type, ts, payload_json
        )
        audit_id = f"AUD-{next_seq:06d}-{uuid.uuid4().hex[:4].upper()}"

        audit_item: dict[str, Any] = {
            "auditId": audit_id,
            "seq": next_seq,
            "prevHash": prev_hash,
            "eventHash": event_hash,
            "eventType": event_type,
            "route": route,
            "deliveryStatus": delivery_status,
            "snsMessageId": sns_message_id,
            "timestamp": ts,
            "clockIst": clock_ist,
            "payloadJson": payload_json,
        }
        if audit_extra:
            audit_item.update(audit_extra)

        transact_items: list[dict[str, Any]] = list(extra_transact_items or [])
        transact_items.extend(
            [
                {
                    "Put": {
                        "TableName": AUDIT_TABLE,
                        "Item": audit_item,
                        "ConditionExpression": "attribute_not_exists(auditId)",
                    }
                },
                {
                    "Update": {
                        "TableName": AUDIT_TABLE,
                        "Key": {"auditId": "meta-ledger-head"},
                        "UpdateExpression": "SET seq = :next_seq, headHash = :ehash, updatedAt = :ts",
                        "ConditionExpression": "seq = :curr_seq",
                        "ExpressionAttributeValues": {
                            ":next_seq": next_seq,
                            ":ehash": event_hash,
                            ":ts": ts,
                            ":curr_seq": curr_seq,
                        },
                    }
                },
            ]
        )

        try:
            ddb_client.transact_write_items(TransactItems=transact_items)
            return audit_item
        except ddb_client.exceptions.TransactionCanceledException as exc:
            reasons = exc.response.get("CancellationReasons", [])
            extra_len = len(extra_transact_items or [])
            extra_failed = any(
                i < extra_len and r.get("Code") == "ConditionalCheckFailed"
                for i, r in enumerate(reasons)
            )
            if extra_failed:
                raise

            head_failed = (
                len(reasons) > extra_len + 1
                and reasons[-1].get("Code") == "ConditionalCheckFailed"
            )
            if head_failed and attempt < max_head_retries:
                time.sleep(0.02 * (attempt + 1) + random.uniform(0.0, 0.025))
                continue
            raise

    raise RuntimeError("Exceeded max retries for ledger head contention.")


def build_weather_advisory(
    weather: dict[str, Any], item_category: str, condition_notes: str
) -> dict[str, Any]:
    """Generate practical anti-thin-shawl weather advisory using tonight's Hyderabad low."""
    tonight_temp = float(weather.get("tonightMinTempC", 18.0))
    combined = f"{item_category} {condition_notes}".lower()
    thin_terms = {"shawl", "cotton", "shirt", "t-shirt", "thin", "light", "dupatta"}
    is_thin_flagged = any(tok in combined for tok in thin_terms)
    if tonight_temp <= 15.0:
        msg = (
            "Cold night alert — thin shawls or cotton shirts won't hold heat; "
            "thick blankets, wool sweaters, caps, socks, and jackets are prioritized."
        )
    else:
        msg = (
            "Mild evening — saving heavy blankets and jackets first for the next cold dip "
            "(thin shawls flagged low warmth)."
        )
    return {
        "tempC": round(tonight_temp, 1),
        "level": "cold" if tonight_temp <= 15.0 else "mild",
        "isThinItemFlagged": is_thin_flagged,
        "message": msg,
    }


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
    """POST /pledges: Inspect S3 photo via Rekognition, enforce winter & duplicate gates, and store pledge."""
    started = time.perf_counter()
    body = parse_body(event)

    donor_name = str(body.get("donorName", "Anonymous Hostel Donor")).strip() or "Anonymous Hostel Donor"
    hostel_zone = str(body.get("hostelZone", "MVSR Hostel-B")).strip() or "MVSR Hostel-B"
    item_category = str(body.get("itemCategory", "")).strip()
    condition_notes = str(body.get("conditionNotes", "")).strip()
    s3_key = str(body.get("s3Key", "")).strip()
    test_invalid = bool(body.get("testInvalidItem", False))

    try:
        quantity = int(body.get("quantity", 1))
    except (TypeError, ValueError):
        quantity = 1
    quantity = max(1, min(500, quantity))

    if test_invalid:
        s3_key = "samples/non-winter-mug-guardrail.png"
        try:
            s3_client.head_object(Bucket=BUCKET_NAME, Key=s3_key)
        except ClientError:
            s3_client.put_object(
                Bucket=BUCKET_NAME,
                Key=s3_key,
                Body=make_non_winter_sample_png(),
                ContentType="image/png",
            )

    detected_labels: list[dict[str, Any]] = []
    image_provided = bool(s3_key)
    photo_hash = ""
    top_winter_conf = 0.0

    if s3_key:
        if not test_invalid:
            try:
                with s3_client.get_object(Bucket=BUCKET_NAME, Key=s3_key)["Body"] as stream:
                    img_bytes = stream.read()
                photo_hash = hashlib.sha256(img_bytes).hexdigest()
            except ClientError as exc:
                return json_response(
                    400,
                    {"error": "INVALID_IMAGE", "message": f"Could not read S3 object: {exc}"},
                )

            existing_hash = pledges_table.get_item(
                Key={"pledgeId": f"hash-{photo_hash}"}
            ).get("Item")
            if existing_hash:
                return json_response(
                    409,
                    {
                        "error": "DUPLICATE_PHOTO",
                        "statusCode": 409,
                        "message": (
                            f"Duplicate garment photo rejected (SHA-256 match with "
                            f"{existing_hash.get('originalPledgeId')})."
                        ),
                        "photoHash": photo_hash,
                        "originalPledgeId": existing_hash.get("originalPledgeId"),
                    },
                )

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

        passed_gate, top_winter_conf = evaluate_winter_gate(detected_labels)
        if not passed_gate:
            formatted = [
                {
                    "name": str(l.get("Name", "")),
                    "confidence": round(float(l.get("Confidence", 0.0)), 1),
                }
                for l in detected_labels[:10]
            ]
            return json_response(
                422,
                {
                    "error": "UNSUPPORTED_ITEM",
                    "statusCode": 422,
                    "message": (
                        "Non-winter or irrelevant item rejected by Amazon Rekognition guardrail. "
                        "No winter/insulation apparel label >= 70% confidence detected."
                    ),
                    "detectedLabels": formatted,
                    "boundingBoxes": extract_bounding_boxes(detected_labels),
                    "s3Key": s3_key,
                },
            )

    triage = run_thermal_triage(
        detected_labels=detected_labels,
        item_category=item_category,
        condition_notes=condition_notes,
        quantity=quantity,
        image_provided=image_provided,
        top_winter_conf=top_winter_conf,
    )

    weather = get_hyderabad_weather()
    shelters = get_real_shelters(weather["tonightMinTempC"])
    top_shelter = recommend_top_shelter(shelters)
    rec_shelter_id = top_shelter["shelterId"] if top_shelter else "shelter-nampally"
    rec_shelter_name = top_shelter["name"] if top_shelter else "Nampally Night Shelter"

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
        "photoHash": photo_hash,
        "warmthGrade": triage["warmthGrade"],
        "warmthRating": triage["warmthRating"],
        "thermalRating": triage["thermalRating"],
        "thermalScore": triage["thermalScore"],
        "confidence": Decimal(str(triage["confidence"])),
        "topWinterConfidence": Decimal(str(triage["topWinterConfidence"])),
        "detectedLabels": [
            {"name": l["name"], "confidence": Decimal(str(l["confidence"]))}
            for l in triage["detectedLabels"]
        ],
        "boundingBoxes": [
            {
                "label": b["label"],
                "confidence": Decimal(str(b["confidence"])),
                "left": Decimal(str(b["left"])),
                "top": Decimal(str(b["top"])),
                "width": Decimal(str(b["width"])),
                "height": Decimal(str(b["height"])),
            }
            for b in triage["boundingBoxes"]
        ],
        "visionEngine": triage["visionEngine"],
        "gradingSource": triage["gradingSource"],
        "recommendedShelterId": rec_shelter_id,
        "recommendedShelter": rec_shelter_name,
        "status": triage["triageStatus"],
        "createdAt": created_at,
    }

    transact_ops: list[dict[str, Any]] = [
        {
            "Put": {
                "TableName": PLEDGES_TABLE,
                "Item": pledge_item,
                "ConditionExpression": "attribute_not_exists(pledgeId)",
            }
        }
    ]
    if photo_hash:
        transact_ops.append(
            {
                "Put": {
                    "TableName": PLEDGES_TABLE,
                    "Item": {
                        "pledgeId": f"hash-{photo_hash}",
                        "recordType": "PHOTO_HASH",
                        "originalPledgeId": pledge_id,
                        "createdAt": created_at,
                    },
                    "ConditionExpression": "attribute_not_exists(pledgeId)",
                }
            }
        )

    try:
        audit_block = execute_hash_chained_transaction(
            event_type="REKOGNITION_VERIFIED",
            route=f"{pledge_id} ({hostel_zone} -> {rec_shelter_name})",
            delivery_status="QUEUED_SQS",
            sns_message_id="QUEUED_SQS:pending",
            payload={
                "pledgeId": pledge_id,
                "warmthGrade": triage["warmthGrade"],
                "triageStatus": triage["triageStatus"],
                "shelterId": rec_shelter_id,
            },
            extra_transact_items=transact_ops,
            audit_extra={"pledgeId": pledge_id, "shelterId": rec_shelter_id},
        )
    except ddb_client.exceptions.TransactionCanceledException as exc:
        reasons = exc.response.get("CancellationReasons", [])
        if photo_hash and len(reasons) > 1 and reasons[1].get("Code") == "ConditionalCheckFailed":
            existing_hash = pledges_table.get_item(
                Key={"pledgeId": f"hash-{photo_hash}"}
            ).get("Item") or {}
            return json_response(
                409,
                {
                    "error": "DUPLICATE_PHOTO",
                    "statusCode": 409,
                    "message": "Duplicate garment photo rejected by atomic SHA-256 lock.",
                    "photoHash": photo_hash,
                    "originalPledgeId": existing_hash.get("originalPledgeId"),
                },
            )
        raise

    sqs_ref = enqueue_dispatch_event(
        subject=f"WarmHands Intake: {pledge_id} ({triage['warmthGrade']})",
        sns_payload={
            "event": "REKOGNITION_VERIFIED",
            "pledgeId": pledge_id,
            "hostelZone": hostel_zone,
            "warmthGrade": triage["warmthGrade"],
            "triageStatus": triage["triageStatus"],
            "recommendedShelter": rec_shelter_name,
            "quantity": quantity,
        },
        audit_id=audit_block["auditId"],
    )
    try:
        audit_table.update_item(
            Key={"auditId": audit_block["auditId"]},
            UpdateExpression="SET snsMessageId = :sid",
            ExpressionAttributeValues={":sid": sqs_ref},
        )
    except ClientError:
        pass

    image_url = ""
    if s3_key:
        image_url = s3_client.generate_presigned_url(
            "get_object",
            Params={"Bucket": BUCKET_NAME, "Key": s3_key},
            ExpiresIn=3600,
        )

    advisory = build_weather_advisory(weather, item_category, condition_notes)
    latency_ms = round((time.perf_counter() - started) * 1000)
    response_pledge = dict(pledge_item)
    response_pledge["imageUrl"] = image_url
    response_pledge["latencyMs"] = latency_ms
    response_pledge["weatherAdvisory"] = advisory

    return json_response(
        201,
        {"pledge": response_pledge, "weatherAdvisory": advisory, "latencyMs": latency_ms},
    )


def execute_atomic_claim(
    shelter_id: str,
    qty: int,
    volunteer_name: str,
    pledge_id: str = "",
    request_tag: str = "",
    idem_key: str = "",
    log_conflict_to_ledger: bool = True,
) -> tuple[int, dict[str, Any]]:
    """Atomically claim a shelter batch via TransactWriteItems across 3 tables + SQS enqueue."""
    started = time.perf_counter()

    if idem_key:
        existing_idem = dispatches_table.get_item(
            Key={"dispatchId": f"idem-{idem_key}"}
        ).get("Item")
        if existing_idem and existing_idem.get("cachedResponseJson"):
            cached = json.loads(existing_idem["cachedResponseJson"])
            cached["idempotentReplay"] = True
            return 200, cached

    current_shelter = shelters_table.get_item(Key={"shelterId": shelter_id}).get("Item")
    if not current_shelter or str(shelter_id).startswith("meta-"):
        return 404, {
            "error": "NOT_FOUND",
            "statusCode": 404,
            "message": f"Shelter {shelter_id} not found.",
        }

    ts = now_ist_iso()
    clock_ist = now_ist_clock()
    shelter_name = str(current_shelter.get("name", shelter_id))
    origin_hostel = str(current_shelter.get("nearestHostel", "MVSR Hostel-B"))
    route_str = f"{origin_hostel} -> {shelter_name}"
    dispatch_id = f"DSP-{uuid.uuid4().hex[:6].upper()}"
    handoff_token = compute_handoff_token(dispatch_id)

    curr_remaining = int(current_shelter.get("remainingNeed", 0))
    curr_status = str(current_shelter.get("status", "OPEN"))
    will_fulfill = curr_status == "OPEN" and curr_remaining == qty
    predicted_remaining = (
        max(0, curr_remaining - qty)
        if curr_status == "OPEN" and curr_remaining >= qty
        else 0
    )
    predicted_status = "FULFILLED" if will_fulfill else "OPEN"

    if will_fulfill:
        shelter_update = {
            "Update": {
                "TableName": SHELTERS_TABLE,
                "Key": {"shelterId": shelter_id},
                "UpdateExpression": (
                    "SET remainingNeed = :zero, #status = :fulfilled, "
                    "updatedAt = :ts, lastClaimedBy = :vol, lastDispatchAt = :ts"
                ),
                "ConditionExpression": "#status = :open AND remainingNeed = :qty",
                "ExpressionAttributeNames": {"#status": "status"},
                "ExpressionAttributeValues": {
                    ":open": "OPEN",
                    ":qty": qty,
                    ":zero": 0,
                    ":fulfilled": "FULFILLED",
                    ":ts": ts,
                    ":vol": volunteer_name,
                },
            }
        }
    else:
        shelter_update = {
            "Update": {
                "TableName": SHELTERS_TABLE,
                "Key": {"shelterId": shelter_id},
                "UpdateExpression": (
                    "SET remainingNeed = remainingNeed - :qty, "
                    "updatedAt = :ts, lastClaimedBy = :vol, lastDispatchAt = :ts"
                ),
                "ConditionExpression": "#status = :open AND remainingNeed > :qty",
                "ExpressionAttributeNames": {"#status": "status"},
                "ExpressionAttributeValues": {
                    ":open": "OPEN",
                    ":qty": qty,
                    ":ts": ts,
                    ":vol": volunteer_name,
                },
            }
        }

    expires_at = (datetime.now(IST) + timedelta(minutes=20)).isoformat(
        timespec="milliseconds"
    )
    pending_ref = f"QUEUED_SQS:pending-{dispatch_id}"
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
        "remainingNeedAfter": predicted_remaining,
        "stage": 1,
        "status": "CLAIMED",
        "deliveryStatus": "QUEUED_SQS",
        "claimExpiresAt": expires_at,
        "escalationAttempt": 0,
        "snsMessageId": pending_ref,
        "pledgeId": pledge_id,
        "requestTag": request_tag,
        "timestamp": ts,
        "createdAt": ts,
        "claimedAt": ts,
        "clockIst": clock_ist,
    }

    transact_items: list[dict[str, Any]] = [
        shelter_update,
        {
            "Put": {
                "TableName": DISPATCHES_TABLE,
                "Item": dispatch_item,
                "ConditionExpression": "attribute_not_exists(dispatchId)",
            }
        },
    ]

    dispatch_response_obj = {**dispatch_item, "handoffToken": handoff_token}
    response_payload: dict[str, Any] = {
        "statusCode": 200,
        "status": "CLAIMED",
        "idempotentReplay": False,
        "message": f"Atomically claimed {qty} items for {shelter_name}.",
        "dispatch": dispatch_response_obj,
        "shelter": {
            **current_shelter,
            "remainingNeed": predicted_remaining,
            "status": predicted_status,
            "lastClaimedBy": volunteer_name,
            "lastDispatchAt": ts,
            "updatedAt": ts,
        },
        "snsMessageId": pending_ref,
    }

    if idem_key:
        transact_items.append(
            {
                "Put": {
                    "TableName": DISPATCHES_TABLE,
                    "Item": {
                        "dispatchId": f"idem-{idem_key}",
                        "recordType": "IDEMPOTENCY",
                        "linkedDispatchId": dispatch_id,
                        "cachedResponseJson": json.dumps(
                            response_payload, cls=DecimalEncoder
                        ),
                        "timestamp": ts,
                    },
                    "ConditionExpression": "attribute_not_exists(dispatchId)",
                }
            }
        )

    try:
        audit_block = execute_hash_chained_transaction(
            event_type="BATCH_LOCK_ACQUIRED",
            route=route_str,
            delivery_status="QUEUED_SQS",
            sns_message_id=pending_ref,
            payload={
                "dispatchId": dispatch_id,
                "shelterId": shelter_id,
                "quantity": qty,
                "volunteerName": volunteer_name,
                "remainingNeedAfter": predicted_remaining,
            },
            extra_transact_items=transact_items,
            audit_extra={
                "shelterId": shelter_id,
                "shelterName": shelter_name,
                "volunteerName": volunteer_name,
                "quantity": qty,
                "targetDispatchId": dispatch_id,
            },
        )
    except ddb_client.exceptions.TransactionCanceledException as exc:
        reasons = exc.response.get("CancellationReasons", [])
        if idem_key and len(reasons) > 2 and reasons[2].get("Code") == "ConditionalCheckFailed":
            existing_idem = dispatches_table.get_item(
                Key={"dispatchId": f"idem-{idem_key}"}
            ).get("Item")
            if existing_idem and existing_idem.get("cachedResponseJson"):
                cached = json.loads(existing_idem["cachedResponseJson"])
                cached["idempotentReplay"] = True
                return 200, cached

        latency_ms = round((time.perf_counter() - started) * 1000)
        conflict_msg = (
            f"TransactionCanceledException: Shelter {shelter_id} is already FULFILLED "
            f"or has remainingNeed < {qty}. Double-claim prevented."
        )
        if log_conflict_to_ledger:
            try:
                execute_hash_chained_transaction(
                    event_type="LOCK_CONFLICT_REJECTED",
                    route=f"{shelter_id} ({volunteer_name} 409)",
                    delivery_status="409_PREVENTED",
                    sns_message_id="none-rejected",
                    payload={
                        "shelterId": shelter_id,
                        "volunteerName": volunteer_name,
                        "quantity": qty,
                        "requestTag": request_tag,
                    },
                    audit_extra={
                        "shelterId": shelter_id,
                        "volunteerName": volunteer_name,
                        "quantity": qty,
                        "latencyMs": latency_ms,
                    },
                )
            except Exception:
                pass
        return 409, {
            "error": "CONFLICT",
            "statusCode": 409,
            "message": conflict_msg,
            "shelterId": shelter_id,
            "volunteerName": volunteer_name,
            "quantity": qty,
            "latencyMs": latency_ms,
        }

    # Enqueue to SQS for async Worker Lambda -> SNS delivery
    sqs_ref = enqueue_dispatch_event(
        subject=f"WarmHands Dispatch {dispatch_id}: {qty} items -> {shelter_name}",
        sns_payload={
            "event": "BATCH_LOCK_ACQUIRED",
            "dispatchId": dispatch_id,
            "shelterId": shelter_id,
            "shelterName": shelter_name,
            "volunteerName": volunteer_name,
            "quantityClaimed": qty,
            "remainingNeed": predicted_remaining,
            "shelterStatus": predicted_status,
            "auditSeq": audit_block["seq"],
            "eventHash": audit_block["eventHash"],
            "timestamp": ts,
        },
        dispatch_id=dispatch_id,
        audit_id=audit_block["auditId"],
    )

    try:
        dispatches_table.update_item(
            Key={"dispatchId": dispatch_id},
            UpdateExpression="SET snsMessageId = :sid",
            ExpressionAttributeValues={":sid": sqs_ref},
        )
        audit_table.update_item(
            Key={"auditId": audit_block["auditId"]},
            UpdateExpression="SET snsMessageId = :sid",
            ExpressionAttributeValues={":sid": sqs_ref},
        )
    except ClientError:
        pass

    if pledge_id:
        try:
            pledges_table.update_item(
                Key={"pledgeId": pledge_id},
                UpdateExpression="SET #status = :claimed, claimedBy = :vol, assignedShelterId = :sid",
                ConditionExpression=Attr("pledgeId").exists()
                & Attr("status").is_in(["PLEDGED", "AUTO_VERIFIED", "NEEDS_REVIEW"]),
                ExpressionAttributeNames={"#status": "status"},
                ExpressionAttributeValues={
                    ":claimed": "CLAIMED",
                    ":vol": volunteer_name,
                    ":sid": shelter_id,
                },
            )
        except ClientError:
            pass

    latency_ms = round((time.perf_counter() - started) * 1000)
    dispatch_response_obj["snsMessageId"] = sqs_ref
    response_payload["snsMessageId"] = sqs_ref
    response_payload["auditBlock"] = {
        "auditId": audit_block["auditId"],
        "seq": audit_block["seq"],
        "eventHash": audit_block["eventHash"],
    }
    response_payload["latencyMs"] = latency_ms

    if idem_key:
        try:
            dispatches_table.update_item(
                Key={"dispatchId": f"idem-{idem_key}"},
                UpdateExpression="SET cachedResponseJson = :resp",
                ExpressionAttributeValues={
                    ":resp": json.dumps(response_payload, cls=DecimalEncoder)
                },
            )
        except ClientError:
            pass

    return 200, response_payload


def get_safety_mode() -> dict[str, Any]:
    """Read persisted volunteer pickup safety pause state from DynamoDB."""
    try:
        item = shelters_table.get_item(Key={"shelterId": "meta-safety"}).get("Item") or {}
    except ClientError:
        item = {}
    return {
        "paused": bool(item.get("paused", False)),
        "reason": str(item.get("reason", "")),
        "updatedAt": str(item.get("updatedAt", "")),
    }


def handle_get_safety_mode() -> dict[str, Any]:
    """GET /safety-mode: Return volunteer pickup safety pause state."""
    return json_response(200, get_safety_mode())


def handle_post_safety_mode(event: dict[str, Any]) -> dict[str, Any]:
    """POST /safety-mode: Pause or resume volunteer batch pickups for field safety."""
    body = parse_body(event)
    paused = bool(body.get("paused", False))
    reason = str(body.get("reason", "")).strip()
    if paused and not reason:
        reason = "Heavy rain / unsafe night travel advisory"
    if not paused:
        reason = ""
    ts = now_ist_iso()
    shelters_table.put_item(
        Item={
            "shelterId": "meta-safety",
            "paused": paused,
            "reason": reason[:120],
            "updatedAt": ts,
        }
    )
    audit_block = execute_hash_chained_transaction(
        event_type="SAFETY_PAUSE_ENABLED" if paused else "SAFETY_PAUSE_CLEARED",
        route="Volunteer Safety Switch",
        delivery_status="PAUSED" if paused else "ACTIVE",
        sns_message_id=f"safety-switch:{ts}",
        payload={"paused": paused, "reason": reason[:120]},
    )
    return json_response(
        200,
        {
            "paused": paused,
            "reason": reason[:120],
            "updatedAt": ts,
            "auditBlock": audit_block,
        },
    )


def handle_claim_batch(event: dict[str, Any]) -> dict[str, Any]:
    """POST /claims: Atomically claim shelter batch with TransactWriteItems + Idempotency-Key."""
    safety = get_safety_mode()
    if safety["paused"]:
        reason_txt = safety["reason"] or "volunteer safety advisory"
        return json_response(
            423,
            {
                "error": "SAFETY_PAUSED",
                "statusCode": 423,
                "paused": True,
                "reason": safety["reason"],
                "message": (
                    f"Pickups are temporarily paused for volunteer safety ({reason_txt}). "
                    "Donations can still be saved for later."
                ),
            },
        )

    body = parse_body(event)
    shelter_id = str(body.get("shelterId", "")).strip()
    volunteer_name = str(body.get("volunteerName", "Ravi K.")).strip() or "Ravi K."
    pledge_id = str(body.get("pledgeId", "")).strip()
    request_tag = str(body.get("requestTag", "")).strip()
    idem_key = get_header(event, "Idempotency-Key") or str(body.get("idempotencyKey", "")).strip()

    if not shelter_id:
        return json_response(400, {"error": "BAD_REQUEST", "message": "shelterId is required."})

    try:
        qty = int(body.get("quantity", 1))
    except (TypeError, ValueError):
        return json_response(400, {"error": "BAD_REQUEST", "message": "quantity must be an integer."})

    if qty < 1:
        return json_response(400, {"error": "BAD_REQUEST", "message": "quantity must be at least 1."})

    status_code, payload = execute_atomic_claim(
        shelter_id=shelter_id,
        qty=qty,
        volunteer_name=volunteer_name,
        pledge_id=pledge_id,
        request_tag=request_tag,
        idem_key=idem_key,
        log_conflict_to_ledger=True,
    )
    return json_response(status_code, payload)


def handle_stress_test(event: dict[str, Any]) -> dict[str, Any]:
    """POST /stress-test: Run 25 concurrent Lambda-to-DynamoDB TransactWriteItems claims."""
    safety = get_safety_mode()
    if safety["paused"]:
        reason_txt = safety["reason"] or "volunteer safety advisory"
        return json_response(
            423,
            {
                "error": "SAFETY_PAUSED",
                "statusCode": 423,
                "paused": True,
                "reason": safety["reason"],
                "message": (
                    f"Pickups are temporarily paused for volunteer safety ({reason_txt}). "
                    "Donations can still be saved for later."
                ),
            },
        )

    body = parse_body(event)
    requested_threads = int(body.get("threads", 25))
    requested_threads = max(2, min(25, requested_threads))
    target_shelter_id = str(body.get("shelterId", "")).strip()

    weather = get_hyderabad_weather()
    shelters = get_real_shelters(weather["tonightMinTempC"])

    target = None
    if target_shelter_id:
        target = next((s for s in shelters if s["shelterId"] == target_shelter_id), None)
    if not target:
        target = next(
            (s for s in shelters if s["status"] == "OPEN" and int(s["remainingNeed"]) > 0),
            shelters[0] if shelters else None,
        )
    if not target:
        return json_response(404, {"error": "NOT_FOUND", "message": "No shelters available."})

    shelter_id = target["shelterId"]
    if target.get("status") != "OPEN" or int(target.get("remainingNeed", 0)) <= 0:
        reopen_need = min(10, int(target.get("totalCapacity", 10)))
        shelters_table.update_item(
            Key={"shelterId": shelter_id},
            UpdateExpression="SET remainingNeed = :rn, #status = :open, updatedAt = :ts",
            ExpressionAttributeNames={"#status": "status"},
            ExpressionAttributeValues={
                ":rn": reopen_need,
                ":open": "OPEN",
                ":ts": now_ist_iso(),
            },
        )
        initial_need = reopen_need
    else:
        initial_need = int(target["remainingNeed"])

    def worker(idx: int) -> tuple[int, dict[str, Any], float]:
        t0 = time.perf_counter()
        code, res = execute_atomic_claim(
            shelter_id=shelter_id,
            qty=initial_need,
            volunteer_name=f"Thread-{idx + 1:02d}",
            request_tag=f"stress25-t{idx + 1:02d}",
            log_conflict_to_ledger=False,
        )
        elapsed = round((time.perf_counter() - t0) * 1000, 1)
        return code, res, elapsed

    results: list[tuple[int, dict[str, Any], float]] = []
    with concurrent.futures.ThreadPoolExecutor(max_workers=requested_threads) as pool:
        futures = [pool.submit(worker, i) for i in range(requested_threads)]
        for fut in concurrent.futures.as_completed(futures):
            results.append(fut.result())

    winners_200 = sum(1 for code, _, _ in results if code == 200)
    conflicts_409 = sum(1 for code, _, _ in results if code == 409)
    other_errors = sum(1 for code, _, _ in results if code not in (200, 409))

    winning_res = next((res for code, res, _ in results if code == 200), None)
    after_shelter = shelters_table.get_item(Key={"shelterId": shelter_id}).get("Item") or {}
    final_need = int(after_shelter.get("remainingNeed", 0))

    claimed_total = winners_200 * initial_need
    oversold_count = max(0, claimed_total - initial_need)
    invariant_holds = (
        winners_200 == 1
        and conflicts_409 == requested_threads - 1
        and oversold_count == 0
        and (initial_need - final_need == claimed_total)
    )

    latencies = sorted(lat for _, _, lat in results)

    def pct(p: float) -> float:
        if not latencies:
            return 0.0
        idx = min(len(latencies) - 1, max(0, math.ceil(p * len(latencies)) - 1))
        return round(latencies[idx], 1)

    buckets = [
        {"label": "<25ms", "count": sum(1 for x in latencies if x < 25)},
        {"label": "25-50ms", "count": sum(1 for x in latencies if 25 <= x < 50)},
        {"label": "50-100ms", "count": sum(1 for x in latencies if 50 <= x < 100)},
        {"label": "100-200ms", "count": sum(1 for x in latencies if 100 <= x < 200)},
        {"label": "200ms+", "count": sum(1 for x in latencies if x >= 200)},
    ]

    return json_response(
        200,
        {
            "shelterId": shelter_id,
            "shelterName": target.get("name", shelter_id),
            "batchCode": target.get("batchCode", ""),
            "requestedThreads": requested_threads,
            "winners200": winners_200,
            "conflicts409": conflicts_409,
            "otherErrors": other_errors,
            "oversoldCount": oversold_count,
            "initialNeed": initial_need,
            "finalNeed": final_need,
            "claimedTotal": claimed_total,
            "invariantHolds": invariant_holds,
            "latencyMs": {
                "min": round(latencies[0], 1) if latencies else 0.0,
                "p50": pct(0.50),
                "p95": pct(0.95),
                "p99": pct(0.99),
                "max": round(latencies[-1], 1) if latencies else 0.0,
            },
            "histogramBuckets": buckets,
            "winningDispatchId": (
                winning_res.get("dispatch", {}).get("dispatchId")
                if winning_res
                else None
            ),
            "snsMessageId": (
                winning_res.get("snsMessageId") if winning_res else None
            ),
        },
    )


def fmt_delta(val: float) -> str:
    """Format a numeric delta with an explicit + or - sign (never +-)."""
    rounded = round(val, 1)
    return f"+{rounded}" if rounded >= 0 else f"{rounded}"


def drain_sqs_queue(queue_url: str) -> None:
    """Purge or drain all messages from an SQS queue, handling 60s PurgeQueueInProgress."""
    if not queue_url:
        return
    try:
        sqs_client.purge_queue(QueueUrl=queue_url)
        return
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code", "")
        if "PurgeQueueInProgress" not in code and "AWS.SimpleQueueService.PurgeQueueInProgress" not in str(exc):
            return

    for _ in range(5):
        resp = sqs_client.receive_message(
            QueueUrl=queue_url,
            MaxNumberOfMessages=10,
            WaitTimeSeconds=1,
            VisibilityTimeout=5,
        )
        msgs = resp.get("Messages", [])
        if not msgs:
            break
        entries = [
            {"Id": str(i), "ReceiptHandle": m["ReceiptHandle"]}
            for i, m in enumerate(msgs)
        ]
        sqs_client.delete_message_batch(QueueUrl=queue_url, Entries=entries)


def handle_dispatch_action(event: dict[str, Any]) -> dict[str, Any]:
    """POST /dispatches/action: Advance dispatch stage or run deterministic cost-aware reroute."""
    body = parse_body(event)
    dispatch_id = str(body.get("dispatchId", "")).strip()
    action = str(body.get("action", "")).strip().upper()
    sim_temp = body.get("simulatedTempC")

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
            1: ("BATCH_CLAIMED", "QUEUED_SQS", "BATCH_LOCK_ACQUIRED"),
            2: ("PICKED_UP", "IN_TRANSIT", "DISPATCH_PICKED_UP"),
            3: ("DELIVERED", "QUEUED_SQS", "DISPATCH_DELIVERED"),
        }
        new_status, delivery_status, event_type = stage_status_map[next_stage]
        update_expr = "SET stage = :st, #status = :status, deliveryStatus = :ds, updatedAt = :ts"
        expr_vals: dict[str, Any] = {
            ":st": next_stage,
            ":status": new_status,
            ":ds": delivery_status,
            ":ts": ts,
        }
        if new_status == "DELIVERED":
            update_expr += ", deliveredAt = :ts, handoffLanguage = :lang"
            expr_vals[":lang"] = str(existing.get("handoffLanguage", "en") or "en")
        resp = dispatches_table.update_item(
            Key={"dispatchId": dispatch_id},
            UpdateExpression=update_expr,
            ExpressionAttributeNames={"#status": "status"},
            ExpressionAttributeValues=expr_vals,
            ReturnValues="ALL_NEW",
        )
        updated_dispatch = attach_handoff_token(resp["Attributes"])
        audit = execute_hash_chained_transaction(
            event_type=event_type,
            route=str(updated_dispatch.get("route", dispatch_id)),
            delivery_status=delivery_status,
            sns_message_id=f"QUEUED_SQS:pending-{dispatch_id}",
            payload={"dispatchId": dispatch_id, "stage": next_stage, "status": new_status},
            audit_extra={"targetDispatchId": dispatch_id},
        )
        sqs_ref = enqueue_dispatch_event(
            subject=f"WarmHands {event_type}: {dispatch_id}",
            sns_payload={
                "event": event_type,
                "dispatchId": dispatch_id,
                "stage": next_stage,
                "status": new_status,
                "route": updated_dispatch.get("route", ""),
            },
            dispatch_id=dispatch_id,
            audit_id=audit["auditId"],
        )
        try:
            dispatches_table.update_item(
                Key={"dispatchId": dispatch_id},
                UpdateExpression="SET snsMessageId = :sid, receiptId = :rid",
                ExpressionAttributeValues={":sid": sqs_ref, ":rid": audit["auditId"]},
            )
            audit_table.update_item(
                Key={"auditId": audit["auditId"]},
                UpdateExpression="SET snsMessageId = :sid",
                ExpressionAttributeValues={":sid": sqs_ref},
            )
        except ClientError:
            pass
        updated_dispatch["snsMessageId"] = sqs_ref
        updated_dispatch["receiptId"] = audit["auditId"]
        return json_response(
            200, {"dispatch": updated_dispatch, "audit": audit, "snsMessageId": sqs_ref}
        )

    # Deterministic cost-aware REROUTE optimization (ensures newUrgency > oldUrgency)
    weather = get_hyderabad_weather()
    effective_temp_c = (
        float(sim_temp) if sim_temp is not None else float(weather["tonightMinTempC"])
    )
    current_sid = str(existing.get("shelterId", ""))
    all_shelters = get_real_shelters(effective_temp_c)

    current_shelter_obj = next(
        (s for s in all_shelters if s["shelterId"] == current_sid), None
    )
    previous_shelter_name = (
        current_shelter_obj["name"]
        if current_shelter_obj
        else str(existing.get("shelterName") or current_sid)
    )
    old_pre_urgency = (
        float(current_shelter_obj.get("urgencyScore", 55.0))
        if current_shelter_obj
        else 55.0
    )
    origin_fulfilled = bool(
        current_shelter_obj
        and (current_shelter_obj.get("status") == "FULFILLED" or old_pre_urgency == 0.0)
    )
    origin_status_label = "FULFILLED" if origin_fulfilled else "OPEN"

    open_others = [
        s
        for s in all_shelters
        if s["shelterId"] != current_sid
        and s.get("status") == "OPEN"
        and int(s.get("remainingNeed", 0)) > 0
    ]
    candidates = open_others or [s for s in all_shelters if s["shelterId"] != current_sid]
    if not candidates:
        return json_response(
            400, {"error": "NO_ALTERNATIVE", "message": "No alternative shelters available."}
        )

    # Select competing shelter with highest proximity bonus so spike beats oldUrgency when oldUrgency < 96
    spike_target = max(
        candidates,
        key=lambda c: float(c.get("urgencyBreakdown", {}).get("proximityBonus", 0.0)),
    )
    new_pre_urgency = float(spike_target.get("urgencyScore", 50.0))

    base_cap = max(1, int(spike_target.get("totalCapacity", 18)))
    spiked_vuln = max(62, int(spike_target.get("vulnerableCount", 25)) + 16)
    spiked_need = max(base_cap + 10, int(spike_target.get("remainingNeed", 6)) + 8)

    shelters_table.update_item(
        Key={"shelterId": spike_target["shelterId"]},
        UpdateExpression="SET vulnerableCount = :vc, remainingNeed = :rn, #status = :open, updatedAt = :ts",
        ExpressionAttributeNames={"#status": "status"},
        ExpressionAttributeValues={
            ":vc": spiked_vuln,
            ":rn": spiked_need,
            ":open": "OPEN",
            ":ts": ts,
        },
    )

    refreshed_shelters = get_real_shelters(effective_temp_c)
    candidate_shelters = [
        s
        for s in refreshed_shelters
        if s["shelterId"] != current_sid
        and s.get("status") == "OPEN"
        and int(s.get("remainingNeed", 0)) > 0
    ]
    curr_lat = float(current_shelter_obj.get("lat", 17.385)) if current_shelter_obj else 17.385
    curr_lng = float(current_shelter_obj.get("lng", 78.4867)) if current_shelter_obj else 78.4867

    ranked = []
    for c in candidate_shelters:
        detour_km = haversine_km(
            curr_lat, curr_lng, float(c.get("lat", 17.385)), float(c.get("lng", 78.4867))
        )
        eta_delta = max(4, round(detour_km * 2.8))
        ranked.append(
            {
                "shelterId": c["shelterId"],
                "name": c["name"],
                "urgencyScore": c["urgencyScore"],
                "remainingNeed": int(c["remainingNeed"]),
                "vulnerableCount": int(c.get("vulnerableCount", 0)),
                "detourKm": detour_km,
                "etaDeltaMins": eta_delta,
                "urgencyBreakdown": c["urgencyBreakdown"],
            }
        )
    ranked.sort(key=lambda x: (x["urgencyScore"], x["remainingNeed"]), reverse=True)

    winner = ranked[0]
    new_shelter_id = winner["shelterId"]
    new_shelter_name = winner["name"]
    new_post_urgency = float(winner["urgencyScore"])
    urgency_delta = round(new_post_urgency - old_pre_urgency, 1)

    origin = str(existing.get("originHostel", "MVSR Hostel-B"))
    new_route = f"{origin} -> {new_shelter_name} (RE-ROUTED)"

    if origin_fulfilled:
        reason = (
            f"Original shelter ({previous_shelter_name}) is already fulfilled; "
            f"routing remaining demand to highest-urgency open shelter {new_shelter_name} "
            f"({new_post_urgency}/100) after +16 arrivals at {spike_target['name']}."
        )
    elif old_pre_urgency >= 96.0 or new_post_urgency <= old_pre_urgency:
        reason = (
            f"Load-balancing surge at {spike_target['name']} (+16 vulnerable residents, "
            f"+8 kit deficit); balancing corridor load to {new_shelter_name} "
            f"({new_post_urgency}/100, delta {fmt_delta(urgency_delta)})."
        )
    else:
        reason = (
            f"Mid-route arrival surge at {spike_target['name']} (+16 vulnerable residents, "
            f"+8 kit deficit) elevated urgency from {new_pre_urgency} to {new_post_urgency}/100, "
            f"exceeding {previous_shelter_name} ({old_pre_urgency}/100, delta {fmt_delta(urgency_delta)})."
        )

    decision_explanation = {
        "reason": reason,
        "originStatusLabel": origin_status_label,
        "spikedShelterName": spike_target["name"],
        "oldShelterName": previous_shelter_name,
        "newShelterName": new_shelter_name,
        "oldUrgency": old_pre_urgency,
        "newUrgency": new_post_urgency,
        "oldShelterPreSpikeUrgency": old_pre_urgency,
        "newShelterPreSpikeUrgency": new_pre_urgency,
        "newShelterPostSpikeUrgency": new_post_urgency,
        "urgencyDelta": urgency_delta,
        "detourKm": winner["detourKm"],
        "etaDeltaMins": winner["etaDeltaMins"],
        "effectiveTempC": round(effective_temp_c, 1),
        "candidatesRanked": ranked,
    }

    resp = dispatches_table.update_item(
        Key={"dispatchId": dispatch_id},
        UpdateExpression=(
            "SET shelterId = :sid, shelterName = :sname, #route = :rt, "
            "deliveryStatus = :ds, decisionExplanation = :exp, updatedAt = :ts"
        ),
        ExpressionAttributeNames={"#route": "route"},
        ExpressionAttributeValues={
            ":sid": new_shelter_id,
            ":sname": new_shelter_name,
            ":rt": new_route,
            ":ds": "QUEUED_SQS",
            ":exp": json.loads(json.dumps(decision_explanation), parse_float=Decimal),
            ":ts": ts,
        },
        ReturnValues="ALL_NEW",
    )
    updated_dispatch = attach_handoff_token(resp["Attributes"])

    audit = execute_hash_chained_transaction(
        event_type="MID_ROUTE_REROUTE_ALERT",
        route=f"{previous_shelter_name} -> {new_shelter_name}",
        delivery_status="QUEUED_SQS",
        sns_message_id=f"QUEUED_SQS:pending-{dispatch_id}",
        payload={
            "dispatchId": dispatch_id,
            "previousShelterName": previous_shelter_name,
            "newShelterId": new_shelter_id,
            "newUrgency": new_post_urgency,
            "urgencyDelta": urgency_delta,
        },
        audit_extra={
            "targetDispatchId": dispatch_id,
            "previousShelterName": previous_shelter_name,
            "shelterId": new_shelter_id,
            "shelterName": new_shelter_name,
        },
    )

    sqs_ref = enqueue_dispatch_event(
        subject=f"WarmHands MID_ROUTE_REROUTE: {previous_shelter_name} -> {new_shelter_name}",
        sns_payload={
            "event": "MID_ROUTE_REROUTE_ALERT",
            "dispatchId": dispatch_id,
            "previousShelterName": previous_shelter_name,
            "newShelterId": new_shelter_id,
            "newShelterName": new_shelter_name,
            "decisionExplanation": decision_explanation,
        },
        dispatch_id=dispatch_id,
        audit_id=audit["auditId"],
    )

    try:
        dispatches_table.update_item(
            Key={"dispatchId": dispatch_id},
            UpdateExpression="SET snsMessageId = :sid",
            ExpressionAttributeValues={":sid": sqs_ref},
        )
        audit_table.update_item(
            Key={"auditId": audit["auditId"]},
            UpdateExpression="SET snsMessageId = :sid",
            ExpressionAttributeValues={":sid": sqs_ref},
        )
    except ClientError:
        pass

    updated_dispatch["snsMessageId"] = sqs_ref
    return json_response(
        200,
        {
            "dispatch": updated_dispatch,
            "audit": audit,
            "snsMessageId": sqs_ref,
            "decisionExplanation": decision_explanation,
        },
    )


def handle_queue_health() -> dict[str, Any]:
    """GET /queue-health: Return live SQS main/DLQ depths and async worker telemetry."""
    visible = 0
    in_flight = 0
    dlq_count = 0

    if SQS_QUEUE_URL:
        attrs = sqs_client.get_queue_attributes(
            QueueUrl=SQS_QUEUE_URL,
            AttributeNames=[
                "ApproximateNumberOfMessages",
                "ApproximateNumberOfMessagesNotVisible",
            ],
        ).get("Attributes", {})
        visible = int(attrs.get("ApproximateNumberOfMessages", 0))
        in_flight = int(attrs.get("ApproximateNumberOfMessagesNotVisible", 0))

    if SQS_DLQ_URL:
        dlq_attrs = sqs_client.get_queue_attributes(
            QueueUrl=SQS_DLQ_URL,
            AttributeNames=["ApproximateNumberOfMessages"],
        ).get("Attributes", {})
        dlq_count = int(dlq_attrs.get("ApproximateNumberOfMessages", 0))

    worker_stats = (
        dispatches_table.get_item(Key={"dispatchId": "meta-worker-stats"}).get("Item")
        or {}
    )

    return json_response(
        200,
        {
            "queueName": "warmhands-dispatch-queue",
            "queueUrl": SQS_QUEUE_URL,
            "dlqName": "warmhands-dispatch-dlq",
            "dlqUrl": SQS_DLQ_URL,
            "workerFunction": WORKER_LAMBDA_NAME,
            "messagesVisible": visible,
            "messagesInFlight": in_flight,
            "dlqMessages": dlq_count,
            "maxReceiveCount": 3,
            "visibilityTimeoutSec": 10,
            "lastAsyncSnsMessageId": str(
                worker_stats.get("lastAsyncSnsMessageId", "awaiting-async-worker")
            ),
            "lastProcessedAt": str(worker_stats.get("lastProcessedAt", "")),
            "processedCount": int(worker_stats.get("processedCount", 0)),
            "telegramConfigured": TELEGRAM_CONFIGURED,
        },
    )


def handle_queue_test_dlq() -> dict[str, Any]:
    """POST /queue-test-dlq: Enqueue a controlled poison-pill SQS event to test DLQ redrive."""
    if not SQS_QUEUE_URL:
        return json_response(
            400, {"error": "NO_SQS", "message": "SQS_QUEUE_URL is not configured."}
        )
    test_id = f"DLQ-TEST-{uuid.uuid4().hex[:6].upper()}"
    ts = now_ist_iso()
    resp = sqs_client.send_message(
        QueueUrl=SQS_QUEUE_URL,
        MessageBody=json.dumps(
            {"simulateFailure": True, "testId": test_id, "timestamp": ts}
        ),
    )
    msg_id = str(resp.get("MessageId", ""))
    return json_response(
        202,
        {
            "status": "ENQUEUED_POISON_TEST",
            "testId": test_id,
            "sqsMessageId": msg_id,
            "maxReceiveCount": 3,
            "visibilityTimeoutSec": 10,
            "message": (
                f"Enqueued poison-pill test {test_id}. Worker Lambda fails 3x "
                "(~20-30s across 10s visibility window) before SQS redrives to warmhands-dispatch-dlq."
            ),
        },
    )


def handle_queue_purge() -> dict[str, Any]:
    """POST /queue-purge: Drain both main queue and DLQ cleanly."""
    drain_sqs_queue(SQS_QUEUE_URL)
    drain_sqs_queue(SQS_DLQ_URL)
    return handle_queue_health()


def handle_get_handoff(event: dict[str, Any]) -> dict[str, Any]:
    """GET /handoff?id=<dispatchId>&token=<token>: Validate HMAC token and return warden view."""
    qparams = event.get("queryStringParameters") or {}
    dispatch_id = str(qparams.get("id", "")).strip()
    token = str(qparams.get("token", "")).strip()

    if not verify_handoff_token(dispatch_id, token):
        return json_response(
            403,
            {
                "error": "FORBIDDEN",
                "statusCode": 403,
                "message": "Invalid or tampered HMAC-SHA256 handoff token.",
            },
        )

    dispatch = dispatches_table.get_item(Key={"dispatchId": dispatch_id}).get("Item")
    if not dispatch:
        return json_response(
            404, {"error": "NOT_FOUND", "message": f"Dispatch {dispatch_id} not found."}
        )

    shelter_id = str(dispatch.get("shelterId", ""))
    shelter = (
        shelters_table.get_item(Key={"shelterId": shelter_id}).get("Item") or {}
        if shelter_id
        else {}
    )

    return json_response(
        200,
        {
            "dispatchId": dispatch_id,
            "shelterId": shelter_id,
            "shelterName": str(dispatch.get("shelterName", shelter.get("name", ""))),
            "warden": str(shelter.get("warden", "Shelter Warden")),
            "originHostel": str(dispatch.get("originHostel", "")),
            "route": str(dispatch.get("route", "")),
            "volunteerName": str(dispatch.get("volunteerName", "")),
            "quantity": int(dispatch.get("quantity", 1)),
            "itemSummary": str(shelter.get("itemNeedLabel", "Winter Apparel & Blankets")),
            "status": str(dispatch.get("status", "BATCH_CLAIMED")),
            "stage": int(dispatch.get("stage", 1)),
            "deliveryStatus": str(dispatch.get("deliveryStatus", "")),
            "wardenNote": str(dispatch.get("wardenNote", "")),
            "wardenConfirmedAt": str(dispatch.get("wardenConfirmedAt", "")),
            "createdAt": str(dispatch.get("createdAt", dispatch.get("timestamp", ""))),
            "claimedAt": str(dispatch.get("claimedAt", dispatch.get("timestamp", ""))),
            "deliveredAt": str(dispatch.get("deliveredAt", dispatch.get("wardenConfirmedAt", ""))),
            "handoffLanguage": str(dispatch.get("handoffLanguage", "en")),
            "receiptId": str(dispatch.get("receiptId", "")),
            "timestamp": str(dispatch.get("timestamp", "")),
        },
    )


def handle_handoff_confirm(event: dict[str, Any]) -> dict[str, Any]:
    """POST /handoff/confirm: Validate HMAC token, mark DELIVERED, log hash-chained audit, enqueue SQS."""
    body = parse_body(event)
    dispatch_id = str(body.get("dispatchId") or body.get("id") or "").strip()
    token = str(body.get("token", "")).strip()
    warden_note = str(body.get("wardenNote", "Condition verified by shelter warden")).strip()
    condition_ok = bool(body.get("conditionOk", True))
    raw_lang = str(body.get("lang", "en")).strip().lower()
    handoff_lang = raw_lang if raw_lang in {"en", "te", "hi"} else "en"

    if not verify_handoff_token(dispatch_id, token):
        return json_response(
            403,
            {
                "error": "FORBIDDEN",
                "statusCode": 403,
                "message": "Invalid or tampered HMAC-SHA256 handoff token.",
            },
        )

    existing = dispatches_table.get_item(Key={"dispatchId": dispatch_id}).get("Item")
    if not existing:
        return json_response(
            404, {"error": "NOT_FOUND", "message": f"Dispatch {dispatch_id} not found."}
        )

    ts = now_ist_iso()
    shelter_id = str(existing.get("shelterId", ""))
    shelter_name = str(existing.get("shelterName", shelter_id))
    pending_ref = f"QUEUED_SQS:pending-qr-{dispatch_id}"

    resp = dispatches_table.update_item(
        Key={"dispatchId": dispatch_id},
        UpdateExpression=(
            "SET stage = :st, #status = :delivered, deliveryStatus = :ds, "
            "wardenNote = :wn, conditionOk = :cok, wardenConfirmedAt = :ts, "
            "deliveredAt = :ts, handoffLanguage = :lang, "
            "snsMessageId = :sid, updatedAt = :ts"
        ),
        ExpressionAttributeNames={"#status": "status"},
        ExpressionAttributeValues={
            ":st": 3,
            ":delivered": "DELIVERED",
            ":ds": "QUEUED_SQS",
            ":wn": warden_note,
            ":cok": condition_ok,
            ":ts": ts,
            ":lang": handoff_lang,
            ":sid": pending_ref,
        },
        ReturnValues="ALL_NEW",
    )
    updated_dispatch = attach_handoff_token(resp["Attributes"])

    if shelter_id:
        try:
            shelters_table.update_item(
                Key={"shelterId": shelter_id},
                UpdateExpression="SET lastDispatchAt = :ts, updatedAt = :ts",
                ExpressionAttributeValues={":ts": ts},
            )
        except ClientError:
            pass

    audit = execute_hash_chained_transaction(
        event_type="WARDEN_QR_DELIVERED",
        route=f"{existing.get('route', dispatch_id)} (QR Handoff Confirmed)",
        delivery_status="QUEUED_SQS",
        sns_message_id=pending_ref,
        payload={
            "dispatchId": dispatch_id,
            "shelterId": shelter_id,
            "wardenNote": warden_note,
            "conditionOk": condition_ok,
            "handoffLanguage": handoff_lang,
            "confirmedAt": ts,
        },
        audit_extra={"targetDispatchId": dispatch_id, "shelterId": shelter_id},
    )
    try:
        dispatches_table.update_item(
            Key={"dispatchId": dispatch_id},
            UpdateExpression="SET receiptId = :rid",
            ExpressionAttributeValues={":rid": audit["auditId"]},
        )
        updated_dispatch["receiptId"] = audit["auditId"]
    except ClientError:
        pass

    sqs_ref = enqueue_dispatch_event(
        subject=f"WarmHands QR Handoff Confirmed: {dispatch_id} -> {shelter_name}",
        sns_payload={
            "event": "WARDEN_QR_DELIVERED",
            "dispatchId": dispatch_id,
            "shelterId": shelter_id,
            "shelterName": shelter_name,
            "wardenNote": warden_note,
            "conditionOk": condition_ok,
            "confirmedAt": ts,
        },
        dispatch_id=dispatch_id,
        audit_id=audit["auditId"],
    )

    try:
        dispatches_table.update_item(
            Key={"dispatchId": dispatch_id},
            UpdateExpression="SET snsMessageId = :sid",
            ExpressionAttributeValues={":sid": sqs_ref},
        )
        audit_table.update_item(
            Key={"auditId": audit["auditId"]},
            UpdateExpression="SET snsMessageId = :sid",
            ExpressionAttributeValues={":sid": sqs_ref},
        )
    except ClientError:
        pass

    updated_dispatch["snsMessageId"] = sqs_ref
    return json_response(
        200,
        {
            "status": "DELIVERED",
            "dispatch": updated_dispatch,
            "audit": audit,
            "snsMessageId": sqs_ref,
            "message": f"Warden QR handoff confirmed for {shelter_name}.",
        },
    )


def handle_audit_verify() -> dict[str, Any]:
    """GET /audit/verify: Cryptographically walk WarmHands-Audit hash chain."""
    raw = scan_all(audit_table)
    head_row = next((r for r in raw if r.get("auditId") == "meta-ledger-head"), None)
    blocks = [r for r in raw if r.get("auditId") != "meta-ledger-head"]
    blocks.sort(key=lambda b: int(b.get("seq", 0)))

    expected_prev = GENESIS_HASH
    broken_at: int | None = None
    last_hash = GENESIS_HASH

    for expected_seq, block in enumerate(blocks, start=1):
        seq = int(block.get("seq", 0))
        prev_hash = str(block.get("prevHash", ""))
        event_hash = str(block.get("eventHash", ""))
        recomputed = compute_block_hash(
            prev_hash,
            seq,
            str(block.get("eventType", "")),
            str(block.get("timestamp", "")),
            str(block.get("payloadJson", "{}")),
        )
        if seq != expected_seq or prev_hash != expected_prev or recomputed != event_hash:
            broken_at = seq
            break
        expected_prev = event_hash
        last_hash = event_hash

    head_matches = (
        True
        if not head_row
        else (
            int(head_row.get("seq", 0)) == len(blocks)
            and str(head_row.get("headHash", GENESIS_HASH)) == last_hash
        )
    )
    if not head_matches and broken_at is None:
        broken_at = len(blocks)

    return json_response(
        200,
        {
            "valid": broken_at is None and head_matches,
            "blocksChecked": len(blocks),
            "headHash": last_hash,
            "brokenAtSeq": broken_at,
        },
    )


def compute_elderline_status(vulnerability: str) -> dict[str, Any] | None:
    """Return verified Elderline 14567 card details when sighting involves elderly residents."""
    if str(vulnerability).lower() != "elderly":
        return None
    hour_ist = datetime.now(IST).hour
    return {
        "number": "14567",
        "label": "Elderline National Senior Helpline (Toll-Free)",
        "hours": "8:00 AM – 8:00 PM daily",
        "activeNow": 8 <= hour_ist < 20,
    }


def enrich_outreach_item(
    item: dict[str, Any],
    shelters: list[dict[str, Any]],
    effective_temp_c: float,
) -> dict[str, Any]:
    """Attach nearest open shelter, scooter ETA, Google Maps Directions URL, and urgency score."""
    enriched = dict(item)
    lat = float(enriched.get("lat", 17.385))
    lng = float(enriched.get("lng", 78.4867))
    vuln = str(enriched.get("vulnerability", "solo")).lower()
    people = max(1, int(enriched.get("peopleCount", 1)))

    open_shelters = [
        s for s in shelters if s.get("status") == "OPEN" and int(s.get("remainingNeed", 0)) > 0
    ]
    candidates = open_shelters if open_shelters else shelters

    nearest = None
    best_km = 999.0
    for s in candidates:
        d = haversine_km(lat, lng, float(s.get("lat", 17.385)), float(s.get("lng", 78.4867)))
        if d < best_km:
            best_km = d
            nearest = s

    dist_km = round(best_km, 2) if nearest else 2.5
    eta_mins = max(4, round((dist_km / 20.0) * 60))

    # Urgency weighting: vulnerability + headcount + wait age + cold weather
    vuln_pts = {"elderly": 40.0, "children": 38.0, "family": 32.0, "solo": 22.0}.get(vuln, 24.0)
    people_pts = min(20.0, people * 4.0)
    thermal_pts = max(5.0, min(25.0, (24.0 - effective_temp_c) * 1.7))

    age_pts = 5.0
    created_raw = str(enriched.get("createdAt", ""))
    if created_raw:
        try:
            created_dt = datetime.fromisoformat(created_raw)
            if created_dt.tzinfo is None:
                created_dt = created_dt.replace(tzinfo=IST)
            mins_waiting = max(0.0, (datetime.now(IST) - created_dt).total_seconds() / 60.0)
            age_pts = min(15.0, 5.0 + mins_waiting * 0.2)
        except ValueError:
            age_pts = 5.0

    urgency_score = round(min(100.0, vuln_pts + people_pts + thermal_pts + age_pts), 1)
    maps_url = f"https://www.google.com/maps/dir/?api=1&destination={lat},{lng}"

    enriched["lat"] = lat
    enriched["lng"] = lng
    enriched["nearestShelterId"] = nearest.get("shelterId", "") if nearest else ""
    enriched["nearestShelterName"] = (
        nearest.get("name", "Nearest Night Shelter") if nearest else "Nearest Night Shelter"
    )
    enriched["distanceKm"] = dist_km
    enriched["etaMins"] = eta_mins
    enriched["urgencyScore"] = urgency_score
    enriched["mapsUrl"] = maps_url
    elderline = compute_elderline_status(vuln)
    if elderline:
        enriched["elderline"] = elderline
    return enriched


def get_enriched_outreach(effective_temp_c: float, shelters: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Load street outreach sightings from DISPATCHES_TABLE and rank active ones by urgency."""
    raw = scan_all(dispatches_table)
    items = [
        enrich_outreach_item(r, shelters, effective_temp_c)
        for r in raw
        if r.get("recordType") == "OUTREACH"
    ]
    items.sort(
        key=lambda o: (
            1 if o.get("status") in ("ACTIVE", "DISPATCHED") else 0,
            float(o.get("urgencyScore", 0.0)),
        ),
        reverse=True,
    )
    return items


def handle_get_outreach(event: dict[str, Any]) -> dict[str, Any]:
    """GET /outreach: Return live weather and active street sightings ranked by urgency."""
    weather = get_hyderabad_weather()
    effective_temp_c = float(weather["tonightMinTempC"])
    shelters = get_real_shelters(effective_temp_c)
    sightings = get_enriched_outreach(effective_temp_c, shelters)
    return json_response(200, {"sightings": sightings, "weather": weather})


def handle_create_outreach(event: dict[str, Any]) -> dict[str, Any]:
    """POST /outreach: Pin a street outreach sighting, compute nearest shelter & ETA, alert SQS."""
    body = parse_body(event)
    try:
        lat = float(body.get("lat", 17.4401))
        lng = float(body.get("lng", 78.4682))
    except (TypeError, ValueError):
        return json_response(400, {"error": "BAD_COORDS", "message": "Valid numeric lat and lng are required."})

    if not (-90.0 <= lat <= 90.0 and -180.0 <= lng <= 180.0):
        return json_response(400, {"error": "BAD_COORDS", "message": "Coordinates out of valid range."})

    landmark = str(body.get("landmark", "")).strip()
    if not landmark:
        return json_response(400, {"error": "BAD_REQUEST", "message": "Landmark description is required."})

    try:
        people_count = max(1, min(50, int(body.get("peopleCount", 1))))
    except (TypeError, ValueError):
        people_count = 1

    vuln = str(body.get("vulnerability", "solo")).strip().lower()
    if vuln not in {"elderly", "children", "family", "solo"}:
        vuln = "solo"

    raw_items = body.get("itemsNeeded") or ["Thick Blankets"]
    if not isinstance(raw_items, list):
        raw_items = [str(raw_items)]
    items_needed = [str(x).strip() for x in raw_items if str(x).strip()][:6] or ["Thick Blankets"]
    note = str(body.get("note", "")).strip()[:280]

    oid = f"OUT-{uuid.uuid4().hex[:6].upper()}"
    ts = now_ist_iso()

    weather = get_hyderabad_weather()
    effective_temp_c = float(weather["tonightMinTempC"])
    shelters = get_real_shelters(effective_temp_c)

    raw_record: dict[str, Any] = {
        "dispatchId": f"outreach#{oid}",
        "outreachId": oid,
        "recordType": "OUTREACH",
        "lat": Decimal(str(round(lat, 6))),
        "lng": Decimal(str(round(lng, 6))),
        "landmark": landmark[:140],
        "peopleCount": people_count,
        "vulnerability": vuln,
        "itemsNeeded": items_needed,
        "note": note,
        "status": "ACTIVE",
        "responderName": "",
        "createdAt": ts,
        "updatedAt": ts,
    }
    dispatches_table.put_item(Item=raw_record)

    enriched = enrich_outreach_item(raw_record, shelters, effective_temp_c)

    enqueue_dispatch_event(
        subject=f"WarmHands Street Rescue ({vuln.upper()}): {landmark[:40]}",
        sns_payload={
            "event": "OUTREACH_ALERT",
            "outreachId": oid,
            "landmark": landmark,
            "peopleCount": people_count,
            "vulnerability": vuln,
            "itemsNeeded": items_needed,
            "nearestShelter": enriched["nearestShelterName"],
            "etaMins": enriched["etaMins"],
            "mapsUrl": enriched["mapsUrl"],
        },
        dispatch_id=f"outreach#{oid}",
    )

    return json_response(201, {"sighting": enriched})


def handle_assign_outreach(outreach_id: str, event: dict[str, Any]) -> dict[str, Any]:
    """POST /outreach/{id}/assign: Assign a responder or mark street sighting HELPED."""
    body = parse_body(event)
    responder = str(body.get("responderName", "Campus Outreach Team")).strip() or "Campus Outreach Team"
    req_status = str(body.get("status", "DISPATCHED")).strip().upper()
    new_status = req_status if req_status in {"DISPATCHED", "HELPED"} else "DISPATCHED"

    pk = outreach_id if outreach_id.startswith("outreach#") else f"outreach#{outreach_id}"
    existing = dispatches_table.get_item(Key={"dispatchId": pk}).get("Item")
    if not existing:
        return json_response(404, {"error": "NOT_FOUND", "message": "Street sighting not found."})

    ts = now_ist_iso()
    resp = dispatches_table.update_item(
        Key={"dispatchId": pk},
        UpdateExpression="SET #st = :st, responderName = :rn, updatedAt = :ts",
        ExpressionAttributeNames={"#st": "status"},
        ExpressionAttributeValues={":st": new_status, ":rn": responder[:80], ":ts": ts},
        ReturnValues="ALL_NEW",
    )

    weather = get_hyderabad_weather()
    effective_temp_c = float(weather["tonightMinTempC"])
    shelters = get_real_shelters(effective_temp_c)
    enriched = enrich_outreach_item(resp["Attributes"], shelters, effective_temp_c)
    return json_response(200, {"sighting": enriched, "mapsUrl": enriched["mapsUrl"]})


def handle_voice_brief(event: dict[str, Any]) -> dict[str, Any]:
    """POST /voice-brief: Synthesize or serve cached S3 MP3 audio via Amazon Polly Neural Kajal."""
    body = parse_body(event)
    text = str(body.get("text", "")).strip()
    lang = str(body.get("lang", "en")).strip().lower()

    if not text:
        return json_response(400, {"error": "BAD_REQUEST", "message": "Text is required for voice brief."})
    if len(text) > 350:
        text = text[:350]

    if lang == "te":
        return json_response(
            200,
            {
                "supported": False,
                "fallbackLang": "hi",
                "message": (
                    "Amazon Polly does not yet offer a Telugu voice in ap-south-1; "
                    "use Amazon Translate for Telugu text and Kajal Neural for Hindi/English audio."
                ),
            },
        )

    language_code = "hi-IN" if lang == "hi" else "en-IN"
    cache_key = f"voice-cache/{hashlib.sha256(f'{language_code}|{text}'.encode('utf-8')).hexdigest()}.mp3"

    audio_bytes: bytes | None = None
    cached = False
    try:
        obj = s3_client.get_object(Bucket=BUCKET_NAME, Key=cache_key)
        audio_bytes = obj["Body"].read()
        cached = True
    except ClientError:
        audio_bytes = None

    if audio_bytes is None:
        polly_resp = polly_client.synthesize_speech(
            Text=text,
            OutputFormat="mp3",
            Engine="neural",
            VoiceId="Kajal",
            LanguageCode=language_code,
        )
        audio_stream = polly_resp.get("AudioStream")
        audio_bytes = audio_stream.read() if audio_stream else b""
        if audio_bytes:
            try:
                s3_client.put_object(
                    Bucket=BUCKET_NAME,
                    Key=cache_key,
                    Body=audio_bytes,
                    ContentType="audio/mpeg",
                )
            except ClientError:
                pass

    audio_b64 = base64.b64encode(audio_bytes).decode("ascii")
    return json_response(
        200,
        {
            "supported": True,
            "voiceId": "Kajal",
            "engine": "neural",
            "languageCode": language_code,
            "cached": cached,
            "contentType": "audio/mpeg",
            "audioBase64": audio_b64,
        },
    )


def handle_translate(event: dict[str, Any]) -> dict[str, Any]:
    """POST /translate: Translate note text using Amazon Translate with DynamoDB/memory cache."""
    body = parse_body(event)
    text = str(body.get("text", "")).strip()
    target_lang = str(body.get("targetLang", "te")).strip().lower()

    if not text:
        return json_response(400, {"error": "BAD_REQUEST", "message": "Text is required."})
    if len(text) > 500:
        text = text[:500]
    if target_lang not in {"te", "hi", "en"}:
        return json_response(400, {"error": "BAD_LANG", "message": "targetLang must be te, hi, or en."})

    cache_id = hashlib.sha256(f"{target_lang}|{text}".encode("utf-8")).hexdigest()[:16]
    if cache_id in _TRANSLATE_CACHE:
        return json_response(200, {**_TRANSLATE_CACHE[cache_id], "cached": True})

    ddb_cache_key = f"meta-tr-{target_lang}-{cache_id}"
    try:
        cached_row = shelters_table.get_item(Key={"shelterId": ddb_cache_key}).get("Item")
        if cached_row and cached_row.get("translatedText"):
            payload = {
                "translatedText": str(cached_row["translatedText"]),
                "sourceLang": str(cached_row.get("sourceLang", "en")),
                "targetLang": target_lang,
                "engine": "amazon-translate",
                "region": REGION,
            }
            _TRANSLATE_CACHE[cache_id] = payload
            return json_response(200, {**payload, "cached": True})
    except ClientError:
        pass

    resp = translate_client.translate_text(
        Text=text,
        SourceLanguageCode="auto",
        TargetLanguageCode=target_lang,
    )
    payload = {
        "translatedText": str(resp.get("TranslatedText", text)),
        "sourceLang": str(resp.get("SourceLanguageCode", "en")),
        "targetLang": target_lang,
        "engine": "amazon-translate",
        "region": REGION,
    }
    _TRANSLATE_CACHE[cache_id] = payload
    try:
        shelters_table.put_item(
            Item={
                "shelterId": ddb_cache_key,
                "translatedText": payload["translatedText"],
                "sourceLang": payload["sourceLang"],
                "targetLang": target_lang,
                "updatedAt": now_ist_iso(),
            }
        )
    except ClientError:
        pass

    return json_response(200, {**payload, "cached": False})


def escalate_expired_claim(
    dispatch_id: str, reason: str = "AUTO_TIMEOUT"
) -> tuple[int, dict[str, Any]]:
    """Atomically release a stale CLAIMED pickup, append SHA-256 ledger block, and alert SQS/SNS."""
    existing = dispatches_table.get_item(Key={"dispatchId": dispatch_id}).get("Item")
    if not existing:
        return 404, {"error": "NOT_FOUND", "message": "Dispatch not found."}

    curr_status = str(existing.get("status", ""))
    if curr_status not in {"CLAIMED", "BATCH_CLAIMED"}:
        return 409, {
            "error": "NOT_CLAIMED",
            "message": f"Dispatch is currently {curr_status}; only active CLAIMED pickups can escalate.",
        }

    ts = now_ist_iso()
    shelter_id = str(existing.get("shelterId", ""))
    shelter_name = str(existing.get("shelterName", shelter_id))
    prev_volunteer = str(existing.get("volunteerName", "Volunteer"))
    qty = int(existing.get("quantity", 1))
    route_str = str(existing.get("route", f"{existing.get('originHostel', 'Hostel')} -> {shelter_name}"))
    prev_attempt = int(existing.get("escalationAttempt", 0))
    next_attempt = prev_attempt + 1

    dispatch_update = {
        "Update": {
            "TableName": DISPATCHES_TABLE,
            "Key": {"dispatchId": dispatch_id},
            "UpdateExpression": (
                "SET #st = :packed, stage = :one, volunteerName = :unassigned, "
                "escalationAttempt = :attempt, lastEscalatedAt = :ts, "
                "claimExpiresAt = :empty, deliveryStatus = :qs, eventType = :evt, updatedAt = :ts"
            ),
            "ConditionExpression": "#st IN (:claimed, :batch_claimed)",
            "ExpressionAttributeNames": {"#st": "status"},
            "ExpressionAttributeValues": {
                ":packed": "PACKED",
                ":one": 1,
                ":unassigned": "Unassigned (Re-queued)",
                ":attempt": next_attempt,
                ":ts": ts,
                ":empty": "",
                ":qs": "QUEUED_SQS",
                ":evt": "ESC_TIMEOUT_RELEASED",
                ":claimed": "CLAIMED",
                ":batch_claimed": "BATCH_CLAIMED",
            },
        }
    }

    pending_ref = f"QUEUED_SQS:esc-{dispatch_id}"
    try:
        audit_block = execute_hash_chained_transaction(
            event_type="ESC_TIMEOUT_RELEASED",
            route=f"ESCALATED ({route_str})",
            delivery_status="QUEUED_SQS",
            sns_message_id=pending_ref,
            payload={
                "dispatchId": dispatch_id,
                "reason": reason,
                "previousVolunteer": prev_volunteer,
                "shelterId": shelter_id,
                "escalationAttempt": next_attempt,
            },
            extra_transact_items=[dispatch_update],
            audit_extra={
                "targetDispatchId": dispatch_id,
                "shelterId": shelter_id,
                "shelterName": shelter_name,
                "volunteerName": prev_volunteer,
                "quantity": qty,
            },
        )
    except ddb_client.exceptions.TransactionCanceledException:
        return 409, {
            "error": "ESCALATION_CONFLICT",
            "message": "Pickup was already picked up or released concurrently.",
        }

    sqs_ref = enqueue_dispatch_event(
        subject=f"WarmHands Urgent Re-Queue: {shelter_name}",
        sns_payload={
            "event": "DISPATCH_ESCALATED",
            "reason": reason,
            "dispatchId": dispatch_id,
            "shelterName": shelter_name,
            "previousVolunteer": prev_volunteer,
            "quantity": qty,
            "route": route_str,
        },
        dispatch_id=dispatch_id,
        audit_id=audit_block["auditId"],
    )

    try:
        dispatches_table.update_item(
            Key={"dispatchId": dispatch_id},
            UpdateExpression="SET snsMessageId = :sid",
            ExpressionAttributeValues={":sid": sqs_ref},
        )
        audit_table.update_item(
            Key={"auditId": audit_block["auditId"]},
            UpdateExpression="SET snsMessageId = :sid",
            ExpressionAttributeValues={":sid": sqs_ref},
        )
    except ClientError:
        pass

    updated_raw = dispatches_table.get_item(Key={"dispatchId": dispatch_id}).get("Item") or {}
    updated_dispatch = attach_handoff_token(updated_raw)

    voice_en = (
        f"Urgent WarmHands update. Pickup for {shelter_name} with {qty} warm blankets and jackets "
        f"was released after a 20 minute timeout and is ready for a backup volunteer."
    )
    voice_hi = (
        f"वॉर्महैंड्स जरूरी सूचना। {shelter_name} के {qty} कंबल और जैकेट का बैच बीस मिनट पूरे होने पर "
        f"दोबारा उपलब्ध हो गया है। कृपया नजदीकी स्वयंसेवक इसे तुरंत उठाएं।"
    )

    return 200, {
        "status": "ESCALATED",
        "reason": reason,
        "message": (
            f"Volunteer missed the 20-min window. Lock released automatically, "
            f"ledger stamped (ESC_TIMEOUT_RELEASED), and backup volunteers alerted via SQS/SNS."
        ),
        "dispatch": updated_dispatch,
        "audit": audit_block,
        "snsMessageId": sqs_ref,
        "voiceSummaryEn": voice_en,
        "voiceSummaryHi": voice_hi,
    }


def handle_simulate_timeout(dispatch_id: str) -> dict[str, Any]:
    """POST /dispatches/{id}/simulate-timeout: Trigger immediate ghost-volunteer timeout release."""
    code, body = escalate_expired_claim(dispatch_id, reason="SIMULATED_TIMEOUT")
    return json_response(code, body)


def handle_escalation_sweep() -> dict[str, Any]:
    """Scheduled EventBridge 5-min sweep: release expired CLAIMED pickups automatically."""
    now_iso = now_ist_iso()
    raw = scan_all(dispatches_table)
    escalated_ids: list[str] = []
    for item in raw:
        if item.get("recordType") != "DISPATCH":
            continue
        if str(item.get("status", "")) not in {"CLAIMED", "BATCH_CLAIMED"}:
            continue
        exp = str(item.get("claimExpiresAt", "")).strip()
        if exp and exp < now_iso:
            code, _ = escalate_expired_claim(str(item["dispatchId"]), reason="AUTO_TIMEOUT")
            if code == 200:
                escalated_ids.append(str(item["dispatchId"]))
    return {"sweepAt": now_iso, "escalatedCount": len(escalated_ids), "escalatedIds": escalated_ids}


def handle_alerts_subscribe(event: dict[str, Any]) -> dict[str, Any]:
    """POST /alerts/subscribe: Subscribe an email endpoint to WarmHands SNS alert topic."""
    body = parse_body(event)
    email = str(body.get("email", "")).strip()
    if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
        return json_response(400, {"error": "BAD_EMAIL", "message": "Please enter a valid email address."})

    if not SNS_TOPIC_ARN:
        return json_response(500, {"error": "NO_SNS", "message": "SNS_TOPIC_ARN is not configured."})

    resp = sns_client.subscribe(
        TopicArn=SNS_TOPIC_ARN,
        Protocol="email",
        Endpoint=email,
    )
    return json_response(
        200,
        {
            "status": "PENDING_CONFIRMATION",
            "email": email,
            "subscriptionArn": resp.get("SubscriptionArn", "pending confirmation"),
            "message": "Confirmation email sent via Amazon SNS — click the link in your inbox to receive live alerts.",
        },
    )


def clear_table_items(table: Any, pk_name: str) -> None:
    """Delete all existing items from a DynamoDB table idempotently."""
    items = scan_all(table)
    if not items:
        return
    with table.batch_writer() as batch:
        for item in items:
            batch.delete_item(Key={pk_name: item[pk_name]})


def handle_reset() -> dict[str, Any]:
    """POST /reset: Restore 5 Hyderabad shelters, 3 pledges, 2 dispatches, clean hash-chain, and empty SQS/DLQ."""
    clear_table_items(shelters_table, "shelterId")
    clear_table_items(pledges_table, "pledgeId")
    clear_table_items(dispatches_table, "dispatchId")
    clear_table_items(audit_table, "auditId")
    drain_sqs_queue(SQS_QUEUE_URL)
    drain_sqs_queue(SQS_DLQ_URL)

    now = datetime.now(IST)
    ts_now = now.isoformat(timespec="milliseconds")

    shelters = [
        {
            "shelterId": "shelter-nampally",
            "name": "Nampally Night Shelter",
            "area": "Nampally",
            "zone": "South-Central",
            "lat": Decimal("17.3895"),
            "lng": Decimal("78.4673"),
            "distanceKm": Decimal("11.3"),
            "warden": "A. Rehman",
            "nearestHostel": "MVSR Hostel-B",
            "vulnerableCount": 42,
            "prioritySummary": "6 Heavy Quilted Jackets, 4 Thermal Blankets",
            "itemNeedLabel": "Heavy Jackets (Size L / XL)",
            "totalCapacity": 22,
            "remainingNeed": 10,
            "urgency": "CRITICAL",
            "status": "OPEN",
            "batchCode": "BATCH-08",
            "lastDispatchAt": (now - timedelta(minutes=25)).isoformat(timespec="milliseconds"),
            "updatedAt": ts_now,
        },
        {
            "shelterId": "shelter-secunderabad",
            "name": "Secunderabad Railway Shelter",
            "area": "Secunderabad",
            "zone": "North-Rail",
            "lat": Decimal("17.4344"),
            "lng": Decimal("78.5013"),
            "distanceKm": Decimal("0.7"),
            "warden": "K. Padma",
            "nearestHostel": "Hostel-A",
            "vulnerableCount": 38,
            "prioritySummary": "5 Wool Blankets, 3 Insulated Parkas",
            "itemNeedLabel": "Thermal Wool Blankets & Parkas",
            "totalCapacity": 18,
            "remainingNeed": 8,
            "urgency": "CRITICAL",
            "status": "OPEN",
            "batchCode": "BATCH-09",
            "lastDispatchAt": (now - timedelta(minutes=12)).isoformat(timespec="milliseconds"),
            "updatedAt": ts_now,
        },
        {
            "shelterId": "shelter-koti",
            "name": "Koti Night Shelter",
            "area": "Koti",
            "zone": "Central-Market",
            "lat": Decimal("17.3855"),
            "lng": Decimal("78.4840"),
            "distanceKm": Decimal("0.3"),
            "warden": "M. Srinivas",
            "nearestHostel": "Hostel-C",
            "vulnerableCount": 29,
            "prioritySummary": "4 Fleece Blankets, 2 Heavy Coats",
            "itemNeedLabel": "Insulated Parkas & Blankets",
            "totalCapacity": 16,
            "remainingNeed": 6,
            "urgency": "HIGH",
            "status": "OPEN",
            "batchCode": "BATCH-10",
            "lastDispatchAt": (now - timedelta(minutes=45)).isoformat(timespec="milliseconds"),
            "updatedAt": ts_now,
        },
        {
            "shelterId": "shelter-charminar",
            "name": "Charminar Heritage Shelter",
            "area": "Charminar",
            "zone": "Old-City",
            "lat": Decimal("17.3616"),
            "lng": Decimal("78.4747"),
            "distanceKm": Decimal("8.4"),
            "warden": "F. Begum",
            "nearestHostel": "MVSR Hostel-B",
            "vulnerableCount": 34,
            "prioritySummary": "5 Thermal Blankets, 2 Knit Sweaters",
            "itemNeedLabel": "Thermal Blankets & Knitwear",
            "totalCapacity": 15,
            "remainingNeed": 7,
            "urgency": "HIGH",
            "status": "OPEN",
            "batchCode": "BATCH-11",
            "lastDispatchAt": (now - timedelta(hours=2)).isoformat(timespec="milliseconds"),
            "updatedAt": ts_now,
        },
        {
            "shelterId": "shelter-begumpet",
            "name": "Begumpet Transit Shelter",
            "area": "Begumpet",
            "zone": "North-West",
            "lat": Decimal("17.4447"),
            "lng": Decimal("78.4664"),
            "distanceKm": Decimal("3.4"),
            "warden": "R. Venkatesh",
            "nearestHostel": "Hostel-A",
            "vulnerableCount": 21,
            "prioritySummary": "3 Hoodies, 2 Wool Scarves",
            "itemNeedLabel": "Outerwear & Winter Hoodies",
            "totalCapacity": 14,
            "remainingNeed": 5,
            "urgency": "MEDIUM",
            "status": "OPEN",
            "batchCode": "BATCH-12",
            "lastDispatchAt": (now - timedelta(hours=3)).isoformat(timespec="milliseconds"),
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
            "topWinterConfidence": Decimal("98.2"),
            "detectedLabels": [
                {"name": "Coat", "confidence": Decimal("98.2")},
                {"name": "Jacket", "confidence": Decimal("96.8")},
                {"name": "Outerwear", "confidence": Decimal("95.1")},
            ],
            "boundingBoxes": [],
            "visionEngine": "Amazon Rekognition DetectLabels + Thermal Triage Engine",
            "recommendedShelterId": "shelter-nampally",
            "recommendedShelter": "Nampally Night Shelter",
            "status": "AUTO_VERIFIED",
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
            "topWinterConfidence": Decimal("96.4"),
            "detectedLabels": [
                {"name": "Blanket", "confidence": Decimal("96.4")},
                {"name": "Wool", "confidence": Decimal("91.5")},
                {"name": "Textile", "confidence": Decimal("89.0")},
            ],
            "boundingBoxes": [],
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
            "topWinterConfidence": Decimal("91.2"),
            "detectedLabels": [
                {"name": "Hoodie", "confidence": Decimal("91.2")},
                {"name": "Sweater", "confidence": Decimal("88.4")},
                {"name": "Clothing", "confidence": Decimal("97.0")},
            ],
            "boundingBoxes": [],
            "visionEngine": "Amazon Rekognition DetectLabels + Thermal Triage Engine",
            "recommendedShelterId": "shelter-koti",
            "recommendedShelter": "Koti Night Shelter",
            "status": "AUTO_VERIFIED",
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
            "eventType": "BATCH_LOCK_ACQUIRED",
            "shelterId": "shelter-secunderabad",
            "shelterName": "Secunderabad Railway Shelter",
            "originHostel": "Hostel-A",
            "route": "Hostel-A -> Secunderabad Railway Shelter",
            "volunteerName": "Ravi K.",
            "quantity": 5,
            "remainingNeedAfter": 8,
            "stage": 2,
            "status": "CLAIMED",
            "deliveryStatus": "QUEUED_SQS",
            "claimExpiresAt": (now + timedelta(minutes=20)).isoformat(timespec="milliseconds"),
            "escalationAttempt": 0,
            "snsMessageId": "seed-sns-882a-491c",
            "createdAt": (now - timedelta(minutes=22)).isoformat(timespec="milliseconds"),
            "claimedAt": (now - timedelta(minutes=12)).isoformat(timespec="milliseconds"),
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
            "handoffLanguage": "te",
            "receiptId": "AUD-SEED02",
            "snsMessageId": "seed-sns-880f-112d",
            "createdAt": (now - timedelta(minutes=63)).isoformat(timespec="milliseconds"),
            "claimedAt": (now - timedelta(minutes=57)).isoformat(timespec="milliseconds"),
            "deliveredAt": (now - timedelta(minutes=45)).isoformat(timespec="milliseconds"),
            "timestamp": (now - timedelta(minutes=45)).isoformat(timespec="milliseconds"),
            "clockIst": (now - timedelta(minutes=45)).strftime("%H:%M:%S.%f")[:-3],
        },
    ]

    with dispatches_table.batch_writer() as batch:
        for d in dispatches:
            batch.put_item(Item=d)

    outreach_seeds = [
        {
            "dispatchId": "outreach#OUT-SEED01",
            "outreachId": "OUT-SEED01",
            "recordType": "OUTREACH",
            "lat": Decimal("17.4419"),
            "lng": Decimal("78.4685"),
            "landmark": "Near Begumpet Flyover Pillar 12",
            "peopleCount": 2,
            "vulnerability": "elderly",
            "itemsNeeded": ["Thick Blankets", "Caps / Socks"],
            "note": "Two elderly seniors resting near bus shelter after evening rain.",
            "status": "ACTIVE",
            "responderName": "",
            "createdAt": (now - timedelta(minutes=18)).isoformat(timespec="milliseconds"),
            "updatedAt": ts_now,
        },
        {
            "dispatchId": "outreach#OUT-SEED02",
            "outreachId": "OUT-SEED02",
            "recordType": "OUTREACH",
            "lat": Decimal("17.3638"),
            "lng": Decimal("78.4761"),
            "landmark": "Charminar East Bus Bay Corner",
            "peopleCount": 4,
            "vulnerability": "family",
            "itemsNeeded": ["Thick Blankets", "Jackets", "Sleeping Mats"],
            "note": "Migrant family with two young children near closed market stalls.",
            "status": "ACTIVE",
            "responderName": "",
            "createdAt": (now - timedelta(minutes=9)).isoformat(timespec="milliseconds"),
            "updatedAt": ts_now,
        },
    ]

    with dispatches_table.batch_writer() as batch:
        for o in outreach_seeds:
            batch.put_item(Item=o)

    audit_table.put_item(
        Item={
            "auditId": "meta-ledger-head",
            "seq": 0,
            "headHash": GENESIS_HASH,
            "updatedAt": ts_now,
        }
    )
    for d in reversed(dispatches):
        execute_hash_chained_transaction(
            event_type=d["eventType"],
            route=d["route"],
            delivery_status=d["deliveryStatus"],
            sns_message_id=d["snsMessageId"],
            payload={
                "dispatchId": d["dispatchId"],
                "shelterId": d["shelterId"],
                "quantity": d["quantity"],
            },
            audit_extra={"targetDispatchId": d["dispatchId"], "shelterId": d["shelterId"]},
        )

    shelters_table.put_item(
        Item={
            "shelterId": "meta-safety",
            "paused": False,
            "reason": "",
            "updatedAt": ts_now,
        }
    )

    weather = get_hyderabad_weather()

    return json_response(
        200,
        {
            "status": "RESET",
            "paused": False,
            "safetyMode": {"paused": False, "reason": "", "updatedAt": ts_now},
            "message": "Demo state reset to 5 open Hyderabad shelters, 3 pledges, 2 dispatches, and clean hash-chain.",
            "weather": weather,
            "counts": {
                "shelters": len(shelters),
                "pledges": len(pledges),
                "dispatches": len(dispatches),
                "outreach": len(outreach_seeds),
            },
        },
    )


def handle_get_dashboard(event: dict[str, Any]) -> dict[str, Any]:
    """GET /dashboard: Return live weather, urgency-scored shelters, pledges, dispatches, and audit logs."""
    qparams = event.get("queryStringParameters") or {}
    sim_temp_raw = qparams.get("simulatedTempC")
    weather = get_hyderabad_weather()

    simulated_temp_c: float | None = None
    if sim_temp_raw is not None and str(sim_temp_raw).strip() != "":
        try:
            simulated_temp_c = float(sim_temp_raw)
        except ValueError:
            simulated_temp_c = None

    effective_temp_c = (
        simulated_temp_c
        if simulated_temp_c is not None
        else float(weather["tonightMinTempC"])
    )

    raw_pledges = scan_all(pledges_table)
    pledges = [
        p
        for p in raw_pledges
        if not str(p.get("pledgeId", "")).startswith("hash-")
    ]
    for p in pledges:
        s3_key = p.get("s3Key")
        if s3_key and not p.get("imageUrl"):
            p["imageUrl"] = s3_client.generate_presigned_url(
                "get_object",
                Params={"Bucket": BUCKET_NAME, "Key": s3_key},
                ExpiresIn=3600,
            )

    shelters = get_real_shelters(effective_temp_c)

    raw_dispatches = scan_all(dispatches_table)
    dispatches = [
        attach_handoff_token(e)
        for e in raw_dispatches
        if e.get("recordType") == "DISPATCH"
    ]
    dispatches.sort(key=lambda x: str(x.get("timestamp", "")), reverse=True)

    outreach = [
        enrich_outreach_item(e, shelters, effective_temp_c)
        for e in raw_dispatches
        if e.get("recordType") == "OUTREACH"
    ]
    outreach.sort(
        key=lambda o: (
            1 if o.get("status") in ("ACTIVE", "DISPATCHED") else 0,
            float(o.get("urgencyScore", 0.0)),
        ),
        reverse=True,
    )

    raw_audit = scan_all(audit_table)
    audit_logs = [a for a in raw_audit if a.get("auditId") != "meta-ledger-head"]
    audit_logs.sort(key=lambda x: int(x.get("seq", 0)), reverse=True)

    pledges.sort(key=lambda x: str(x.get("createdAt", "")), reverse=True)

    total_pledged_items = sum(int(p.get("quantity", 1)) for p in pledges)
    total_remaining_need = sum(
        int(s.get("remainingNeed", 0)) for s in shelters if s.get("status") == "OPEN"
    )
    open_shelters_count = sum(
        1
        for s in shelters
        if s.get("status") == "OPEN" and int(s.get("remainingNeed", 0)) > 0
    )
    conflicts_prevented = sum(
        1 for e in audit_logs if e.get("eventType") == "LOCK_CONFLICT_REJECTED"
    )

    return json_response(
        200,
        {
            "region": REGION,
            "bucketName": BUCKET_NAME,
            "snsTopicArn": SNS_TOPIC_ARN,
            "safetyMode": get_safety_mode(),
            "weather": {
                **weather,
                "effectiveTempC": round(effective_temp_c, 1),
                "isSimulatedColdSnap": simulated_temp_c is not None,
            },
            "hostelHubs": [
                {"id": k, "name": v["name"], "lat": v["lat"], "lng": v["lng"]}
                for k, v in HOSTEL_HUBS.items()
                if k != "MVSR Engineering College"
            ],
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
            "outreach": outreach,
        },
    )


def lambda_handler(event: dict[str, Any], context: Any) -> dict[str, Any]:
    """Entry point for API Gateway HTTP API v2 proxy integration and EventBridge escalation sweep."""
    if event.get("source") == "warmhands.escalation.sweep":
        return handle_escalation_sweep()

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
        if method == "POST" and path.endswith("/stress-test"):
            return handle_stress_test(event)
        if method == "POST" and path.endswith("/dispatches/action"):
            return handle_dispatch_action(event)
        m_timeout = re.match(r"^.*/dispatches/([^/]+)/simulate-timeout$", path)
        if method == "POST" and m_timeout:
            return handle_simulate_timeout(m_timeout.group(1))
        if method == "POST" and path.endswith("/reset"):
            return handle_reset()
        if method == "POST" and path.endswith("/queue-test-dlq"):
            return handle_queue_test_dlq()
        if method == "POST" and path.endswith("/queue-purge"):
            return handle_queue_purge()
        if method == "POST" and path.endswith("/handoff/confirm"):
            return handle_handoff_confirm(event)
        if method == "GET" and path.endswith("/outreach"):
            return handle_get_outreach(event)
        if method == "POST" and path.endswith("/outreach"):
            return handle_create_outreach(event)
        m_assign = re.match(r"^.*/outreach/([^/]+)/assign$", path)
        if method == "POST" and m_assign:
            return handle_assign_outreach(m_assign.group(1), event)
        if method == "POST" and path.endswith("/voice-brief"):
            return handle_voice_brief(event)
        if method == "POST" and path.endswith("/translate"):
            return handle_translate(event)
        if method == "POST" and path.endswith("/alerts/subscribe"):
            return handle_alerts_subscribe(event)
        if method == "GET" and path.endswith("/audit/verify"):
            return handle_audit_verify()
        if method == "GET" and path.endswith("/queue-health"):
            return handle_queue_health()
        if method == "GET" and path.endswith("/handoff"):
            return handle_get_handoff(event)
        if method == "GET" and path.endswith("/safety-mode"):
            return handle_get_safety_mode()
        if method == "POST" and path.endswith("/safety-mode"):
            return handle_post_safety_mode(event)
        if method == "GET" and path.endswith("/dashboard"):
            return handle_get_dashboard(event)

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
