"""Comprehensive WarmHands v2.0 live integration tests against ap-south-1."""

from __future__ import annotations

import json
import sys
import uuid
from pathlib import Path

import requests

BACKEND_DIR = Path(__file__).resolve().parent
OUTPUTS_PATH = BACKEND_DIR / "deploy_outputs.json"

# Jacket sample image from Stitch DESIGN.md/02_ai_photo_intake.html
JACKET_IMAGE_URL = (
    "https://commons.wikimedia.org/wiki/Special:FilePath/"
    "Adidas_Helionic_Down_Jacket.jpg?width=640"
)


def run_v2_tests() -> None:
    outputs = json.loads(OUTPUTS_PATH.read_text(encoding="utf-8"))
    api = outputs["apiUrl"].rstrip("/")
    print(f"Testing WarmHands v2.0 API: {api}")

    # 1. Reset cleanly
    r_reset = requests.post(f"{api}/reset", timeout=20)
    assert r_reset.status_code == 200, f"POST /reset failed: {r_reset.status_code} {r_reset.text}"
    reset_data = r_reset.json()
    assert reset_data["counts"]["shelters"] == 5
    print(f"[PASS] POST /reset succeeded; weather source={reset_data['weather']['source']} temp={reset_data['weather']['temperatureC']}C")

    # 2. Live Open-Meteo weather + simulated 9C Cold Snap urgency recomputation
    d_live = requests.get(f"{api}/dashboard", timeout=15).json()
    d_cold = requests.get(f"{api}/dashboard?simulatedTempC=9", timeout=15).json()
    live_temp = d_live["weather"]["effectiveTempC"]
    cold_temp = d_cold["weather"]["effectiveTempC"]
    assert cold_temp == 9.0, f"Expected 9.0, got {cold_temp}"
    assert d_cold["weather"]["isSimulatedColdSnap"] is True
    live_top = d_live["shelters"][0]["urgencyScore"]
    cold_top = d_cold["shelters"][0]["urgencyScore"]
    assert cold_top >= live_top, f"Expected cold snap urgency >= live ({cold_top} vs {live_top})"
    assert all("lat" in s and "lng" in s and "urgencyBreakdown" in s for s in d_live["shelters"])
    print(f"[PASS] Weather & Urgency: Live={live_temp}C (top urgency={live_top}) vs ColdSnap=9.0C (top urgency={cold_top})")

    # 3. Non-winter guardrail (422 UNSUPPORTED_ITEM)
    r_422 = requests.post(
        f"{api}/pledges",
        json={
            "donorName": "Guardrail Tester",
            "hostelZone": "MVSR Hostel-B",
            "itemCategory": "Ceramic Mug",
            "quantity": 1,
            "conditionNotes": "Non-winter test",
            "testInvalidItem": True,
        },
        timeout=20,
    )
    assert r_422.status_code == 422, f"Expected 422, got {r_422.status_code}: {r_422.text}"
    assert r_422.json().get("error") == "UNSUPPORTED_ITEM"
    print(f"[PASS] Non-winter guardrail returned HTTP 422 UNSUPPORTED_ITEM (labels: {[l['name'] for l in r_422.json().get('detectedLabels', [])[:4]]})")

    # 4. Real jacket S3 upload -> BoundingBoxes + 201 CREATED -> Duplicate 409
    img_resp = requests.get(
        JACKET_IMAGE_URL,
        headers={"User-Agent": "WarmHandsTest/2.0 (https://github.com/Preetham292006/warmhands-blanket-run)"},
        timeout=20,
    )
    assert img_resp.status_code == 200, f"Failed to fetch sample jacket image: {img_resp.status_code}"
    jacket_bytes = img_resp.content

    up1 = requests.post(
        f"{api}/upload-url",
        json={"fileName": "jacket_v2.jpg", "contentType": "image/jpeg"},
        timeout=15,
    ).json()
    put1 = requests.put(
        up1["uploadUrl"],
        data=jacket_bytes,
        headers={"Content-Type": "image/jpeg"},
        timeout=20,
    )
    assert put1.status_code == 200, f"S3 PUT failed: {put1.status_code}"

    p1_resp = requests.post(
        f"{api}/pledges",
        json={
            "donorName": "V2 Jacket Donor",
            "hostelZone": "MVSR Hostel-B",
            "itemCategory": "Heavy Quilted Jacket",
            "quantity": 3,
            "conditionNotes": "Clean heavy quilted jacket",
            "s3Key": up1["s3Key"],
        },
        timeout=25,
    )
    assert p1_resp.status_code == 201, f"Expected 201, got {p1_resp.status_code}: {p1_resp.text}"
    p1 = p1_resp.json()["pledge"]
    assert p1["status"] in ("AUTO_VERIFIED", "NEEDS_REVIEW")
    assert isinstance(p1.get("boundingBoxes"), list)
    print(
        f"[PASS] Jacket upload -> 201 CREATED: {p1['pledgeId']} grade={p1['warmthGrade']} "
        f"status={p1['status']} boxes={len(p1.get('boundingBoxes', []))}"
    )

    # Re-upload exact same jacket bytes -> expect 409 DUPLICATE_PHOTO
    up2 = requests.post(
        f"{api}/upload-url",
        json={"fileName": "jacket_dup.jpg", "contentType": "image/jpeg"},
        timeout=15,
    ).json()
    requests.put(
        up2["uploadUrl"],
        data=jacket_bytes,
        headers={"Content-Type": "image/jpeg"},
        timeout=20,
    ).raise_for_status()
    p2_resp = requests.post(
        f"{api}/pledges",
        json={
            "donorName": "Dup Tester",
            "hostelZone": "Hostel-A",
            "itemCategory": "Heavy Quilted Jacket",
            "quantity": 2,
            "conditionNotes": "Duplicate upload test",
            "s3Key": up2["s3Key"],
        },
        timeout=20,
    )
    assert p2_resp.status_code == 409, f"Expected 409 DUPLICATE_PHOTO, got {p2_resp.status_code}: {p2_resp.text}"
    assert p2_resp.json().get("error") == "DUPLICATE_PHOTO"
    assert p2_resp.json().get("originalPledgeId") == p1["pledgeId"]
    print(f"[PASS] Duplicate jacket upload rejected with HTTP 409 DUPLICATE_PHOTO (orig={p1['pledgeId']})")

    # 5. Idempotency-Key replay on POST /claims
    idem_key = f"idem-test-{uuid.uuid4().hex[:8]}"
    c1 = requests.post(
        f"{api}/claims",
        headers={"Idempotency-Key": idem_key},
        json={"shelterId": "shelter-koti", "quantity": 2, "volunteerName": "Idem Tester"},
        timeout=15,
    )
    assert c1.status_code == 200, f"Initial claim failed: {c1.status_code} {c1.text}"
    assert c1.json().get("idempotentReplay") is False

    c2 = requests.post(
        f"{api}/claims",
        headers={"Idempotency-Key": idem_key},
        json={"shelterId": "shelter-koti", "quantity": 2, "volunteerName": "Idem Tester"},
        timeout=15,
    )
    assert c2.status_code == 200, f"Idempotent replay failed: {c2.status_code} {c2.text}"
    assert c2.json().get("idempotentReplay") is True
    assert c2.json()["dispatch"]["dispatchId"] == c1.json()["dispatch"]["dispatchId"]
    print(f"[PASS] Idempotency-Key replay returned original dispatch {c1.json()['dispatch']['dispatchId']} with idempotentReplay=True")

    # 6. 25-Thread Server-Side Thundering Herd Benchmark (POST /stress-test)
    st_resp = requests.post(
        f"{api}/stress-test",
        json={"shelterId": "shelter-nampally", "threads": 25},
        timeout=30,
    )
    assert st_resp.status_code == 200, f"Stress test failed: {st_resp.status_code} {st_resp.text}"
    st = st_resp.json()
    assert st["requestedThreads"] == 25
    assert st["winners200"] == 1, f"Expected 1 winner, got {st}"
    assert st["conflicts409"] == 24, f"Expected 24 conflicts, got {st}"
    assert st["oversoldCount"] == 0, f"Oversold! {st}"
    assert st["invariantHolds"] is True, f"Invariant failed! {st}"
    print(
        f"[PASS] 25-Thread Thundering Herd: 200={st['winners200']}, 409={st['conflicts409']}, "
        f"oversold={st['oversoldCount']}, p50={st['latencyMs']['p50']}ms, p95={st['latencyMs']['p95']}ms"
    )

    # 7. Dynamic Cost-Aware Reroute Optimizer
    rr_resp = requests.post(
        f"{api}/dispatches/action",
        json={"dispatchId": "DSP-SEED01", "action": "REROUTE"},
        timeout=20,
    )
    assert rr_resp.status_code == 200, f"Reroute failed: {rr_resp.status_code} {rr_resp.text}"
    exp = rr_resp.json().get("decisionExplanation")
    assert exp and len(exp.get("candidatesRanked", [])) >= 1
    print(
        f"[PASS] Cost-aware reroute: {exp['oldShelterName']} ({exp['oldUrgency']}) -> "
        f"{exp['newShelterName']} ({exp['newUrgency']}), detour=+{exp['detourKm']}km"
    )

    # 8. Cryptographic Hash-Chain Verification (GET /audit/verify)
    av_resp = requests.get(f"{api}/audit/verify", timeout=15)
    assert av_resp.status_code == 200, f"Audit verify failed: {av_resp.status_code} {av_resp.text}"
    av = av_resp.json()
    assert av["valid"] is True, f"Hash chain invalid! {av}"
    assert av["blocksChecked"] >= 4
    print(f"[PASS] Hash-chain verified: valid={av['valid']}, blocksChecked={av['blocksChecked']}, head={av['headHash'][:16]}...")

    # 9. Final clean reset
    r_final = requests.post(f"{api}/reset", timeout=20)
    assert r_final.status_code == 200
    av_after = requests.get(f"{api}/audit/verify", timeout=15).json()
    assert av_after["valid"] is True
    print(f"[PASS] Final POST /reset clean + hash chain valid ({av_after['blocksChecked']} genesis blocks).")


def main() -> int:
    try:
        run_v2_tests()
        print("ALL WARMHANDS V2.0 E2E TESTS PASSED.")
        return 0
    except AssertionError as exc:
        print(f"TEST ASSERTION FAILED: {exc}", file=sys.stderr)
        return 1
    except Exception as exc:
        print(f"TEST ERROR: {exc}", file=sys.stderr)
        return 1


if __name__ == "__main__":
    sys.exit(main())
