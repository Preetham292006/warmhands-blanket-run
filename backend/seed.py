"""Seed 5 Hyderabad night shelters, 3 sample graded pledges, and initial dispatch audit logs."""

from __future__ import annotations

import argparse
import json
import sys
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path

import boto3
from botocore.exceptions import ClientError

REGION = "ap-south-1"
PLEDGES_TABLE = "WarmHands-Pledges"
SHELTERS_TABLE = "WarmHands-Shelters"
DISPATCHES_TABLE = "WarmHands-Dispatches"
IST = timezone(timedelta(hours=5, minutes=30))


def clear_table(table: boto3.resource, pk_name: str) -> None:
    """Remove all existing items from a DynamoDB table before re-seeding."""
    items: list[dict] = []
    kwargs: dict = {}
    while True:
        resp = table.scan(**kwargs)
        items.extend(resp.get("Items", []))
        last_key = resp.get("LastEvaluatedKey")
        if not last_key:
            break
        kwargs["ExclusiveStartKey"] = last_key

    if not items:
        return
    with table.batch_writer() as batch:
        for item in items:
            batch.delete_item(Key={pk_name: item[pk_name]})


def seed_data(reset: bool = True) -> dict[str, int]:
    """Seed realistic Hyderabad night shelters, graded pledges, and dispatch records."""
    dynamodb = boto3.resource("dynamodb", region_name=REGION)
    shelters_table = dynamodb.Table(SHELTERS_TABLE)
    pledges_table = dynamodb.Table(PLEDGES_TABLE)
    dispatches_table = dynamodb.Table(DISPATCHES_TABLE)

    if reset:
        clear_table(shelters_table, "shelterId")
        clear_table(pledges_table, "pledgeId")
        clear_table(dispatches_table, "dispatchId")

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

    return {
        "shelters": len(shelters),
        "pledges": len(pledges),
        "dispatches": len(dispatches),
    }


def main() -> int:
    parser = argparse.ArgumentParser(description="Seed WarmHands DynamoDB tables")
    parser.add_argument("--no-reset", action="store_true", help="Do not clear existing rows")
    args = parser.parse_args()
    try:
        counts = seed_data(reset=not args.no_reset)
        print("Seeded DynamoDB tables:", json.dumps(counts))
        return 0
    except ClientError as exc:
        print(f"AWS Error: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
