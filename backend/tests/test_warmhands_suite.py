"""Runnable pytest suite verifying WarmHands (Blanket Run) v2.5 against live ap-south-1."""

from __future__ import annotations

import json
import time
import uuid
from pathlib import Path

import pytest
import requests

BACKEND_DIR = Path(__file__).resolve().parent.parent
OUTPUTS_PATH = BACKEND_DIR / "deploy_outputs.json"
JACKET_IMAGE_URL = (
    "https://commons.wikimedia.org/wiki/Special:FilePath/"
    "Adidas_Helionic_Down_Jacket.jpg?width=640"
)


@pytest.fixture(scope="session")
def api_url() -> str:
    outputs = json.loads(OUTPUTS_PATH.read_text(encoding="utf-8"))
    return outputs["apiUrl"].rstrip("/")


@pytest.fixture(scope="module", autouse=True)
def clean_reset(api_url: str) -> None:
    resp = requests.post(f"{api_url}/reset", timeout=20)
    assert resp.status_code == 200


def test_weather_tonight_min_and_urgency_math(api_url: str) -> None:
    live = requests.get(f"{api_url}/dashboard", timeout=15).json()
    cold = requests.get(f"{api_url}/dashboard?simulatedTempC=9", timeout=15).json()

    weather = live["weather"]
    assert "currentTempC" in weather and "tonightMinTempC" in weather
    assert weather["effectiveTempC"] == weather["tonightMinTempC"]
    assert cold["weather"]["effectiveTempC"] == 9.0
    assert cold["weather"]["isSimulatedColdSnap"] is True
    assert cold["shelters"][0]["urgencyScore"] >= live["shelters"][0]["urgencyScore"]


def test_non_winter_guardrail_422(api_url: str) -> None:
    resp = requests.post(
        f"{api_url}/pledges",
        json={
            "donorName": "Pytest Guardrail",
            "hostelZone": "MVSR Hostel-B",
            "itemCategory": "Ceramic Mug",
            "quantity": 1,
            "conditionNotes": "Non-winter test",
            "testInvalidItem": True,
        },
        timeout=20,
    )
    assert resp.status_code == 422
    assert resp.json()["error"] == "UNSUPPORTED_ITEM"


def test_jacket_bbox_and_duplicate_photo_409(api_url: str) -> None:
    img_resp = requests.get(
        JACKET_IMAGE_URL,
        headers={"User-Agent": "WarmHandsPytest/2.5"},
        timeout=20,
    )
    assert img_resp.status_code == 200
    jacket_bytes = img_resp.content

    up1 = requests.post(
        f"{api_url}/upload-url",
        json={"fileName": "pytest_jacket.jpg", "contentType": "image/jpeg"},
        timeout=15,
    ).json()
    put1 = requests.put(
        up1["uploadUrl"],
        data=jacket_bytes,
        headers={"Content-Type": "image/jpeg"},
        timeout=20,
    )
    assert put1.status_code == 200

    p1 = requests.post(
        f"{api_url}/pledges",
        json={
            "donorName": "Pytest Jacket Donor",
            "hostelZone": "MVSR Hostel-B",
            "itemCategory": "Heavy Quilted Jacket",
            "quantity": 3,
            "conditionNotes": "Clean heavy quilted jacket",
            "s3Key": up1["s3Key"],
        },
        timeout=25,
    )
    assert p1.status_code == 201
    pledge = p1.json()["pledge"]
    assert pledge["status"] in ("AUTO_VERIFIED", "NEEDS_REVIEW")
    assert pledge["gradingSource"] == "amazon-rekognition"
    assert len(pledge.get("boundingBoxes", [])) >= 1

    # Also verify image-optional pledge records gradingSource == "text-heuristic"
    opt = requests.post(
        f"{api_url}/pledges",
        json={
            "donorName": "Text Heuristic Donor",
            "hostelZone": "Hostel-C",
            "itemCategory": "Wool Blanket",
            "quantity": 2,
            "conditionNotes": "Clean wool winter blanket",
        },
        timeout=15,
    )
    assert opt.status_code == 201
    assert opt.json()["pledge"]["gradingSource"] == "text-heuristic"

    up2 = requests.post(
        f"{api_url}/upload-url",
        json={"fileName": "pytest_jacket_dup.jpg", "contentType": "image/jpeg"},
        timeout=15,
    ).json()
    requests.put(
        up2["uploadUrl"],
        data=jacket_bytes,
        headers={"Content-Type": "image/jpeg"},
        timeout=20,
    ).raise_for_status()

    p2 = requests.post(
        f"{api_url}/pledges",
        json={
            "donorName": "Pytest Dup Donor",
            "hostelZone": "Hostel-A",
            "itemCategory": "Heavy Quilted Jacket",
            "quantity": 2,
            "conditionNotes": "Duplicate upload",
            "s3Key": up2["s3Key"],
        },
        timeout=20,
    )
    assert p2.status_code == 409
    assert p2.json()["error"] == "DUPLICATE_PHOTO"
    assert p2.json()["originalPledgeId"] == pledge["pledgeId"]


def test_idempotency_key_replay(api_url: str) -> None:
    idem_key = f"pytest-idem-{uuid.uuid4().hex[:8]}"
    r1 = requests.post(
        f"{api_url}/claims",
        headers={"Idempotency-Key": idem_key},
        json={
            "shelterId": "shelter-koti",
            "quantity": 2,
            "volunteerName": "Pytest Carrier",
        },
        timeout=15,
    )
    assert r1.status_code == 200
    assert r1.json()["idempotentReplay"] is False

    r2 = requests.post(
        f"{api_url}/claims",
        headers={"Idempotency-Key": idem_key},
        json={
            "shelterId": "shelter-koti",
            "quantity": 2,
            "volunteerName": "Pytest Carrier",
        },
        timeout=15,
    )
    assert r2.status_code == 200
    assert r2.json()["idempotentReplay"] is True
    assert r2.json()["dispatch"]["dispatchId"] == r1.json()["dispatch"]["dispatchId"]


def test_25_thread_thundering_herd_invariant(api_url: str) -> None:
    resp = requests.post(
        f"{api_url}/stress-test",
        json={"shelterId": "shelter-nampally", "threads": 25},
        timeout=30,
    )
    assert resp.status_code == 200
    st = resp.json()
    assert st["requestedThreads"] == 25
    assert st["winners200"] == 1
    assert st["conflicts409"] == 24
    assert st["oversoldCount"] == 0
    assert st["invariantHolds"] is True


def test_deterministic_cost_aware_reroute(api_url: str) -> None:
    r1 = requests.post(
        f"{api_url}/dispatches/action",
        json={"dispatchId": "DSP-SEED01", "action": "REROUTE"},
        timeout=20,
    )
    assert r1.status_code == 200
    exp1 = r1.json()["decisionExplanation"]
    assert "+-" not in exp1["reason"]
    if exp1["oldUrgency"] < 96:
        assert exp1["newUrgency"] > exp1["oldUrgency"]
        assert exp1["urgencyDelta"] > 0
    assert len(exp1["candidatesRanked"]) >= 1

    # Second sequential reroute on the same dispatch must never contain +- or invert when < 96
    r2 = requests.post(
        f"{api_url}/dispatches/action",
        json={"dispatchId": "DSP-SEED01", "action": "REROUTE"},
        timeout=20,
    )
    assert r2.status_code == 200
    exp2 = r2.json()["decisionExplanation"]
    assert "+-" not in exp2["reason"]
    if exp2["oldUrgency"] < 96:
        assert exp2["newUrgency"] > exp2["oldUrgency"]
        assert exp2["urgencyDelta"] > 0


def test_hmac_handoff_tamper_403_and_valid_confirm(api_url: str) -> None:
    dash = requests.get(f"{api_url}/dashboard", timeout=15).json()
    dsp = next(d for d in dash["dispatches"] if d.get("handoffToken"))
    did = dsp["dispatchId"]
    token = dsp["handoffToken"]

    tampered = requests.get(
        f"{api_url}/handoff?id={did}&token=deadbeef00000000", timeout=15
    )
    assert tampered.status_code == 403

    tampered_confirm = requests.post(
        f"{api_url}/handoff/confirm",
        json={"dispatchId": did, "token": "badtoken", "wardenNote": "Tamper"},
        timeout=15,
    )
    assert tampered_confirm.status_code == 403

    valid_get = requests.get(f"{api_url}/handoff?id={did}&token={token}", timeout=15)
    assert valid_get.status_code == 200
    assert valid_get.json()["dispatchId"] == did

    valid_confirm = requests.post(
        f"{api_url}/handoff/confirm",
        json={
            "dispatchId": did,
            "token": token,
            "wardenNote": "Pytest QR handoff verified",
            "conditionOk": True,
        },
        timeout=15,
    )
    assert valid_confirm.status_code == 200
    assert valid_confirm.json()["status"] == "DELIVERED"


def test_audit_verify_and_queue_health(api_url: str) -> None:
    audit = requests.get(f"{api_url}/audit/verify", timeout=15).json()
    assert audit["valid"] is True
    assert audit["blocksChecked"] >= 4
    assert audit["brokenAtSeq"] is None

    # Poll queue health briefly until SQS worker Lambda cold-start completes async SNS publish
    qh = {}
    for _ in range(10):
        qh = requests.get(f"{api_url}/queue-health", timeout=15).json()
        if qh.get("processedCount", 0) >= 1 and qh.get("lastAsyncSnsMessageId") not in ("", "awaiting-async-worker"):
            break
        time.sleep(1.5)

    assert qh["queueName"] == "warmhands-dispatch-queue"
    assert qh["dlqName"] == "warmhands-dispatch-dlq"
    assert qh["workerFunction"] == "warmhands-dispatch-worker"
    assert qh["processedCount"] >= 1
    assert qh["lastAsyncSnsMessageId"] not in ("", "awaiting-async-worker")

    purge = requests.post(f"{api_url}/queue-purge", timeout=15)
    assert purge.status_code == 200
    assert purge.json()["dlqMessages"] == 0
