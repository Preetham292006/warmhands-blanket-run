# WarmHands (Blanket Run)

**Civic-Tech Winter Gear Logistics Command Center** — built 100% on native AWS services in **`ap-south-1` (Mumbai)** with zero external third-party API keys.

- **Live Web App (AWS Amplify Hosting):** https://main.d3rg44erd9tgz9.amplifyapp.com
- **Live HTTP API Gateway v2:** `https://aowl5pqomf.execute-api.ap-south-1.amazonaws.com`
- **AWS Region:** `ap-south-1` (Mumbai)

---

## Problem Statement & Solution

During Hyderabad winter cold waves, student hostels accumulate surplus winter apparel (quilted jackets, wool blankets, fleece parkas), while night shelters across Nampally, Secunderabad, Koti, Charminar, and Begumpet face urgent, uneven capacity deficits. Two operational failures break typical donation drives:
1. **Unverified Intake & Mismatch:** Unsorted donations arrive without thermal grading or real-time shelter priority routing.
2. **Duplicate Volunteer Claims:** Multiple volunteers attempt to claim the same shelter pickup batch concurrently, causing wasted trips and unfulfilled deficits.

**WarmHands (Blanket Run)** solves both end-to-end:
- **Multimodal Vision Triage:** Donors upload garment photos via **Amazon S3 Presigned PUT URLs**; **Amazon Rekognition (`detect_labels`)** plus a Python thermal-grading engine assigns `Grade A / B / C` warmth scores and routes pledges to the highest-urgency open shelter.
- **Zero Double-Claims:** Volunteer batch claims execute **Amazon DynamoDB `UpdateItem`** with `ConditionExpression="#status = :open AND remainingNeed >= :qty"`, guaranteeing exactly one `HTTP 200` lock winner and rejecting competing concurrent claims with `HTTP 409 Conflict`.
- **Real-Time Dispatch & Audit Stream:** Every verified intake, atomic lock acquisition, prevented conflict (`409_PREVENTED`), stage transition, and mid-route shelter reroute is persisted to DynamoDB and broadcast via **Amazon SNS**.

---

## Architecture Diagram (`ap-south-1`)

```mermaid
flowchart LR
  UI["Next.js App Router\n(AWS Amplify Hosting)"] -->|POST /upload-url\nPOST /pledges\nPOST /claims\nPOST /reset\nGET /dashboard| APIGW["Amazon API Gateway\nHTTP API v2 (CORS)"]
  UI -->|Presigned PUT\nJPEG / PNG| S3["Amazon S3\nwarmhands-uploads-677132534042-ap-south-1"]
  APIGW --> LMB["AWS Lambda\nPython 3.12 (warmhands-api)"]
  LMB -->|DetectLabels| REK["Amazon Rekognition\nWinter Apparel Inspection"]
  REK -->|S3Object Read| S3
  LMB -->|PutItem / Scan| PLEDGES["DynamoDB\nWarmHands-Pledges"]
  LMB -->|UpdateItem + ConditionExpression\n200 OK vs 409 Conflict| SHELTERS["DynamoDB\nWarmHands-Shelters"]
  LMB -->|Dispatch & Audit Stream| DISPATCHES["DynamoDB\nWarmHands-Dispatches"]
  LMB -->|Publish Alerts| SNS["Amazon SNS\nwarmhands-dispatch-alerts"]
```

---

## Deployed AWS Resources (`ap-south-1`)

| Resource | Identifier / ARN | Purpose |
|---|---|---|
| **HTTP API Gateway v2** | `https://aowl5pqomf.execute-api.ap-south-1.amazonaws.com` | Public CORS-enabled REST/HTTP endpoint |
| **AWS Lambda** | `warmhands-api` (`python3.12`) | Triage engine, atomic claims, audit logging, `/reset` |
| **S3 Bucket** | `warmhands-uploads-677132534042-ap-south-1` | CORS-enabled donor garment photo uploads |
| **DynamoDB Table** | `WarmHands-Pledges` (`PK: pledgeId`) | Graded winter gear pledges & Rekognition labels |
| **DynamoDB Table** | `WarmHands-Shelters` (`PK: shelterId`) | 5 Hyderabad shelters + atomic `remainingNeed` lock |
| **DynamoDB Table** | `WarmHands-Dispatches` (`PK: dispatchId`) | Live dispatches & immutable audit events |
| **Amazon SNS Topic** | `arn:aws:sns:ap-south-1:677132534042:warmhands-dispatch-alerts` | Real-time intake, claim, and reroute alerts |

---

## Live End-to-End Verification Summary

- **Presigned S3 + Amazon Rekognition Intake:** Verified `POST /upload-url` -> direct `PUT` to S3 -> `POST /pledges` running `rekognition:DetectLabels`, grading `DON-06B105` as **`Grade A`** (8 detected labels) and routing to `Nampally Night Shelter` (plus image-optional fallback `DON-9CF229`).
- **Atomic Concurrency Lock (`[200, 409]`):** Simultaneous parallel `POST /claims` requests against an `OPEN` shelter (`shelter-nampally`, `qty = 10`) returned **one `HTTP 200 OK`** (`FULFILLED`, `0` remaining, SNS alert published) and **one `HTTP 409 Conflict`** (`ConditionalCheckFailedException`, `0` writes, `LOCK_CONFLICT_REJECTED` logged).
- **Dynamic Mid-Route Rerouting:** Repeated `POST /dispatches/action` (`REROUTE`) calls on `DSP-SEED01` rotated destinations cleanly (`Secunderabad Railway Shelter -> Charminar Heritage Shelter`, then `Charminar Heritage Shelter -> Secunderabad Railway Shelter`) with `MID_ROUTE_REROUTE_ALERT` SNS notifications.
- **One-Click Demo Reset (`POST /reset`):** Idempotently restores the 5 `OPEN` Hyderabad shelters, 3 graded pledges, and 2 dispatches (`{"status": "RESET", "counts": {"shelters": 5, "pledges": 3, "dispatches": 2}}`).

---

## Local Setup

> Uses 100% native AWS services (`S3`, `Rekognition`, `DynamoDB`, `SNS`, `Lambda`, `API Gateway v2`, `Amplify`). No Bedrock or external third-party API keys are required.

### Backend (`backend/`)
```powershell
python -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install boto3 requests pillow
backend\.venv\Scripts\python.exe backend\infra.py
backend\.venv\Scripts\python.exe backend\seed.py
backend\.venv\Scripts\python.exe backend\test_e2e.py
```

### Frontend (`frontend/`)
```powershell
cd frontend
npm install
# Set NEXT_PUBLIC_API_URL=https://aowl5pqomf.execute-api.ap-south-1.amazonaws.com in frontend/.env.local
npm run dev
```
Open `http://localhost:3000`.
