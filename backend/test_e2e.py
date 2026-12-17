"""Automated end-to-end integration tests against the live WarmHands API Gateway in ap-south-1."""

from __future__ import annotations

import concurrent.futures
import io
import json
import sys
from pathlib import Path

import boto3
import requests
from PIL import Image, ImageDraw

from seed import seed_data

BACKEND_DIR = Path(__file__).resolve().parent
OUTPUTS_PATH = BACKEND_DIR / "deploy_outputs.json"


def make_test_jpeg() -> bytes:
    """Create a clean JPEG image in memory for S3 + Rekognition DetectLabels test."""
    img = Image.new("RGB", (512, 512), color=(240, 244, 248))
    draw = ImageDraw.Draw(img)
    # Draw a coat-like silhouette so Pillow produces a valid, high-contrast JPEG
    draw.rectangle([156, 110, 356, 400], fill=(35, 55, 85), outline=(15, 23, 42), width=4)
    draw.polygon([(156, 110), (90, 250), (135, 270), (175, 165)], fill=(35, 55, 85))
    draw.polygon([(356, 110), (422, 250), (377, 270), (337, 165)], fill=(35, 55, 85))
    draw.line([(256, 110), (256, 400)], fill=(217, 93, 57), width=4)
    buf = io.BytesIO()
    img.save(buf, format="JPEG", quality=92)
    return buf.getvalue()


def run_tests() -> None:
    outputs = json.loads(OUTPUTS_PATH.read_text(encoding="utf-8"))
    api_url = outputs["apiUrl"].rstrip("/")
    region = outputs["region"]
    ddb = boto3.resource("dynamodb", region_name=region)
    shelters_table = ddb.Table(outputs["sheltersTable"])

    print(f"Testing live API Gateway: {api_url}")

    # 1. Verify initial GET /dashboard
    dash_resp = requests.get(f"{api_url}/dashboard", timeout=15)
    assert dash_resp.status_code == 200, f"Expected 200, got {dash_resp.status_code}: {dash_resp.text}"
    dash_data = dash_resp.json()
    assert len(dash_data["shelters"]) == 5, f"Expected 5 shelters, got {len(dash_data['shelters'])}"
    assert len(dash_data["pledges"]) == 3, f"Expected 3 pledges, got {len(dash_data['pledges'])}"
    print("[PASS] GET /dashboard returned 5 Hyderabad shelters and 3 graded pledges.")

    # 2. Test (a): Presigned upload + S3 PUT + POST /pledges + Amazon Rekognition grading
    up_resp = requests.post(
        f"{api_url}/upload-url",
        json={"fileName": "winter_coat_test.jpg", "contentType": "image/jpeg"},
        timeout=15,
    )
    assert up_resp.status_code == 200, f"upload-url failed: {up_resp.status_code} {up_resp.text}"
    up_data = up_resp.json()
    assert "uploadUrl" in up_data and "s3Key" in up_data

    jpeg_bytes = make_test_jpeg()
    s3_put = requests.put(
        up_data["uploadUrl"],
        data=jpeg_bytes,
        headers={"Content-Type": "image/jpeg"},
        timeout=15,
    )
    assert s3_put.status_code == 200, f"S3 presigned PUT failed: {s3_put.status_code} {s3_put.text}"

    pledge_resp = requests.post(
        f"{api_url}/pledges",
        json={
            "donorName": "E2E Test Donor",
            "hostelZone": "MVSR Hostel-B",
            "itemCategory": "Heavy Quilted Jacket",
            "quantity": 3,
            "conditionNotes": "Clean heavy quilted winter jacket, intact zipper",
            "s3Key": up_data["s3Key"],
        },
        timeout=20,
    )
    assert pledge_resp.status_code == 201, f"POST /pledges failed: {pledge_resp.status_code} {pledge_resp.text}"
    pledge = pledge_resp.json()["pledge"]
    assert pledge["warmthGrade"] in ("Grade A", "Grade B", "Grade C"), f"Invalid grade: {pledge}"
    assert pledge["s3Key"] == up_data["s3Key"]
    assert "Rekognition" in pledge["visionEngine"]
    assert pledge["recommendedShelter"], "Missing recommendedShelter"
    print(
        f"[PASS] (a) Presigned S3 upload + Rekognition pledge created: "
        f"{pledge['pledgeId']} -> {pledge['warmthGrade']} -> {pledge['recommendedShelter']} "
        f"(labels: {len(pledge.get('detectedLabels', []))})"
    )

    # Also verify image-optional pledge works gracefully
    opt_resp = requests.post(
        f"{api_url}/pledges",
        json={
            "donorName": "No-Photo Donor",
            "hostelZone": "Hostel-A",
            "itemCategory": "Wool Blanket",
            "quantity": 2,
            "conditionNotes": "Clean warm wool blankets",
        },
        timeout=15,
    )
    assert opt_resp.status_code == 201, f"Image-optional pledge failed: {opt_resp.status_code} {opt_resp.text}"
    print(f"[PASS] Image-optional pledge created: {opt_resp.json()['pledge']['pledgeId']}")

    # 3. Test (b): Atomic claim decrements DynamoDB inventory and triggers SNS
    target_shelter_id = "shelter-nampally"
    before_item = shelters_table.get_item(Key={"shelterId": target_shelter_id})["Item"]
    before_need = int(before_item["remainingNeed"])

    claim_qty = 4
    claim_resp = requests.post(
        f"{api_url}/claims",
        json={
            "shelterId": target_shelter_id,
            "quantity": claim_qty,
            "volunteerName": "E2E Volunteer",
            "pledgeId": pledge["pledgeId"],
        },
        timeout=15,
    )
    assert claim_resp.status_code == 200, f"Single claim failed: {claim_resp.status_code} {claim_resp.text}"
    claim_data = claim_resp.json()
    assert claim_data.get("snsMessageId"), "Missing SNS MessageId"
    after_item = shelters_table.get_item(Key={"shelterId": target_shelter_id})["Item"]
    assert int(after_item["remainingNeed"]) == before_need - claim_qty, (
        f"Expected {before_need - claim_qty}, got {after_item['remainingNeed']}"
    )
    print(
        f"[PASS] (b) Atomic claim decremented {target_shelter_id} from {before_need} to "
        f"{after_item['remainingNeed']} and published SNS {claim_data['snsMessageId']}."
    )

    # 4. Test (c): Simultaneous double-claims return one HTTP 200 and one HTTP 409 Conflict
    remaining_for_race = int(after_item["remainingNeed"])
    assert remaining_for_race > 0

    def fire_claim(volunteer: str) -> requests.Response:
        return requests.post(
            f"{api_url}/claims",
            json={
                "shelterId": target_shelter_id,
                "quantity": remaining_for_race,
                "volunteerName": volunteer,
                "requestTag": "e2e-race",
            },
            timeout=15,
        )

    with concurrent.futures.ThreadPoolExecutor(max_workers=2) as pool:
        f1 = pool.submit(fire_claim, "Volunteer-Alpha")
        f2 = pool.submit(fire_claim, "Volunteer-Beta")
        r1 = f1.result()
        r2 = f2.result()

    statuses = sorted([r1.status_code, r2.status_code])
    assert statuses == [200, 409], f"Expected [200, 409], got {statuses}: r1={r1.text}, r2={r2.text}"

    final_item = shelters_table.get_item(Key={"shelterId": target_shelter_id})["Item"]
    assert int(final_item["remainingNeed"]) == 0, f"Expected 0 remainingNeed, got {final_item['remainingNeed']}"
    assert final_item["status"] == "FULFILLED", f"Expected FULFILLED, got {final_item['status']}"
    print(
        f"[PASS] (c) Concurrent double-claim returned statuses {statuses} "
        f"and atomically marked {target_shelter_id} as FULFILLED (0 remaining)."
    )

    # 5. Test dispatch stage advance & mid-route reroute
    winner_json = r1.json() if r1.status_code == 200 else r2.json()
    dispatch_id = winner_json["dispatch"]["dispatchId"]
    adv_resp = requests.post(
        f"{api_url}/dispatches/action",
        json={"dispatchId": dispatch_id, "action": "ADVANCE_STAGE"},
        timeout=15,
    )
    assert adv_resp.status_code == 200, f"ADVANCE_STAGE failed: {adv_resp.text}"
    reroute_resp = requests.post(
        f"{api_url}/dispatches/action",
        json={"dispatchId": dispatch_id, "action": "REROUTE"},
        timeout=15,
    )
    assert reroute_resp.status_code == 200, f"REROUTE failed: {reroute_resp.text}"
    print(f"[PASS] Dispatch actions ADVANCE_STAGE + REROUTE succeeded for {dispatch_id}.")

    # 6. Re-seed clean shelter counts for demo
    seed_counts = seed_data(reset=True)
    print(f"[PASS] Re-seeded clean demo inventory: {seed_counts}")


def main() -> int:
    try:
        run_tests()
        print("ALL E2E INTEGRATION TESTS PASSED.")
        return 0
    except AssertionError as exc:
        print(f"TEST ASSERTION FAILED: {exc}", file=sys.stderr)
        return 1
    except Exception as exc:
        print(f"TEST ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
