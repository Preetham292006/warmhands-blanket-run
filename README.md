# WarmHands (Blanket Run)

WarmHands connects surplus winter jackets and blankets from Hyderabad student hostels to the city night shelters that need them most each night. It uses AI photo verification to block fake or duplicate donations, prevents two volunteers from accidentally claiming the same pickup batch, and lets shelter wardens confirm deliveries via a multilingual mobile QR handoff.

- **Open Live App (No Login Required):** https://main.d3rg44erd9tgz9.amplifyapp.com
- **Live Backend API (`ap-south-1`):** `https://aowl5pqomf.execute-api.ap-south-1.amazonaws.com`

---

## Try It in 60 Seconds

| Step | Page | Click This | What You'll See |
|---|---|---|---|
| **1** | **1. Live Map** (`/`) | `Pretend It's 9°C Tonight` (or any shelter circle) | Hyderabad shelters re-score live on the OpenStreetMap map as overnight temperatures drop |
| **2** | **2. Donate Gear** (`/intake`) | `Try Fake Item (Coffee Cup)` then `Donate & Verify Item` | AI blocks the coffee cup (`HTTP 422`), draws bounding boxes on a real jacket, and rejects duplicate photos (`HTTP 409`) |
| **3** | **3. Double-Claim Test** (`/race-lab`) | `Test 25 People Clicking at Once` | Exactly `1` volunteer claims the batch while `24` competing requests are safely blocked (`0` double-bookings) |
| **4** | **4. Delivery & QR** (`/dispatch`) | `Simulate Emergency Surge (Reroute)` & scan the QR code | Route recalculates with a ranked breakdown, tamper-check validates SHA-256 logs, and `/handoff/` confirms delivery in **English / తెలుగు / हिन्दी** |

> Safe public sandbox: click anything you like and hit **Reset Demo** in the top bar anytime to restore all 5 shelters to clean demo inventory.

---

## Technical Architecture & Proof

### Serverless Architecture (`ap-south-1` Mumbai · Zero External API Keys)

```mermaid
flowchart LR
  UI["Next.js App Router + Leaflet\n(AWS Amplify Hosting)"] -->|REST + Idempotency-Key| APIGW["Amazon API Gateway\nHTTP API v2 (CORS)"]
  QR["Mobile Warden QR Handoff\n/handoff (EN / తెలుగు / हिन्दी)"] -->|HMAC-SHA256 Token| APIGW
  UI -->|Presigned PUT\nJPEG / PNG| S3["Amazon S3\nwarmhands-uploads-677132534042-ap-south-1"]
  APIGW --> LMB["AWS Lambda (API)\nwarmhands-api (Python 3.12)"]
  LMB -->|4s Timeout + 15m Cache| METEO["Open-Meteo Weather\nOvernight Low + Current"]
  LMB -->|DetectLabels + BBox + SHA-256| REK["Amazon Rekognition\nGate 422 / Dedupe 409"]
  REK -->|S3Object Read| S3
  LMB -->|TransactWriteItems| DDB["Amazon DynamoDB (4 Tables)\nPledges • Shelters • Dispatches • Audit"]
  LMB -->|Enqueue Dispatch Event| SQS["Amazon SQS\nwarmhands-dispatch-queue"]
  SQS -->|maxReceiveCount=3| DLQ["Amazon SQS DLQ\nwarmhands-dispatch-dlq"]
  SQS -->|Event Source Mapping\nBatch=5| WRK["Worker Lambda\nwarmhands-dispatch-worker"]
  WRK -->|Async Publish| SNS["Amazon SNS\nwarmhands-dispatch-alerts"]
  WRK -->|Write-back snsMessageId| DDB
```

---

### Deployed AWS Resources (`ap-south-1`)

| Resource | Identifier / ARN | Purpose |
|---|---|---|
| **AWS Amplify Hosting** | `d3rg44erd9tgz9` (`https://main.d3rg44erd9tgz9.amplifyapp.com`) | Static Next.js export with HTTP `200` on all 5 routes |
| **HTTP API Gateway v2** | `https://aowl5pqomf.execute-api.ap-south-1.amazonaws.com` | Public CORS API (`Idempotency-Key`, `/handoff`, `/queue-health`, `/queue-purge`) |
| **API Lambda** | `arn:aws:lambda:ap-south-1:677132534042:function:warmhands-api` | Weather triage, CV guardrails, ACID `TransactWriteItems`, HMAC QR, stress test |
| **SQS Main Queue** | `arn:aws:sqs:ap-south-1:677132534042:warmhands-dispatch-queue` | Decoupled async event buffer (`VisibilityTimeout=10s`, `maxReceiveCount=3`) |
| **SQS Dead-Letter Queue** | `arn:aws:sqs:ap-south-1:677132534042:warmhands-dispatch-dlq` | Isolates failed/poison-pill notifications for inspection |
| **Worker Lambda** | `arn:aws:lambda:ap-south-1:677132534042:function:warmhands-dispatch-worker` | Least-privilege SQS consumer publishing to SNS & updating status |
| **DynamoDB Tables** | `WarmHands-Pledges`, `WarmHands-Shelters`, `WarmHands-Dispatches`, `WarmHands-Audit` | Pledges + hashes, shelter coords/weather, dispatches/idempotency, SHA-256 ledger |
| **S3 Bucket** | `warmhands-uploads-677132534042-ap-south-1` | CORS-enabled donor photo uploads |
| **Amazon SNS Topic** | `arn:aws:sns:ap-south-1:677132534042:warmhands-dispatch-alerts` | Real-time intake, dispatch, reroute, and QR confirmation alerts |

---

### FinOps & Serverless Unit Economics (`ap-south-1` per 10,000 Pledges)

> *Estimates compare AWS Free-Tier allowances vs Post-Free-Tier on-demand pricing in Mumbai (`ap-south-1`).*

| AWS Service | Usage Assumption (10k Pledges) | Estimated Free-Tier | Estimated Post-Free-Tier |
|---|---|---|---|
| **HTTP API Gateway v2** | 40,000 requests | `$0.00` (1M/mo) | `$0.04` |
| **AWS Lambda (API + Worker)** | 50,000 invocations @ 512–1024 MB, 120ms avg | `$0.00` (1M req / 400k GB-s) | `$0.11` |
| **Amazon S3** | 10,000 photos (~1.5 MB avg) + PUT/GET | `$0.00` (5 GB) / `~$0.25` | `$0.43` |
| **Amazon Rekognition** | 10,000 `DetectLabels` calls (`$0.001`/img) | `$5.00` (5k free/mo) | `$10.00` |
| **Amazon DynamoDB** | On-Demand `TransactWriteItems` (2x WCU) + Reads | `$0.00` (25 WCU/RCU eq.) | `$0.18` |
| **SQS + DLQ & SNS** | 30,000 SQS msgs + 20,000 SNS alerts | `$0.00` (1M free) | `$0.02` |
| **AWS Amplify Hosting** | Static export (~395 KB) + 10 GB egress | `$0.00` (15 GB/mo) | `$1.50` |
| **Total (10,000 Pledges)** | **Full Serverless Stack** | **`~$5.25`** | **`~$12.28` (`$0.0012/pledge`)** |

---

### Automated `pytest` Verification Summary

Executed `backend/.venv/Scripts/python.exe -m pytest backend/tests/test_warmhands_suite.py -v` against live `ap-south-1`: **8 passed in 14.16s**:

| Test Case | Verified Assertion | Result |
|---|---|---|
| `test_weather_tonight_min_and_urgency_math` | Open-Meteo `tonightMinTempC` drives urgency; `9°C` cold snap increases urgency | PASSED |
| `test_non_winter_guardrail_422` | Rekognition rejects non-winter item with `422 UNSUPPORTED_ITEM` | PASSED |
| `test_jacket_bbox_and_duplicate_photo_409` | Jacket upload returns `201` (`amazon-rekognition`) + bounding boxes; photo-free records `text-heuristic`; duplicate returns `409 DUPLICATE_PHOTO` | PASSED |
| `test_idempotency_key_replay` | Retried `POST /claims` with same `Idempotency-Key` returns `idempotentReplay: true` | PASSED |
| `test_25_thread_thundering_herd_invariant` | 25 concurrent threads yield `1× 200`, `24× 409`, `0` oversold, `invariantHolds=true` | PASSED |
| `test_deterministic_cost_aware_reroute` | 2 sequential reroutes strictly guarantee `newUrgency > oldUrgency` (<96) & zero `+-` formatting | PASSED |
| `test_hmac_handoff_tamper_403_and_valid_confirm` | Tampered token returns `403`; valid HMAC confirms delivery (`DELIVERED`) | PASSED |
| `test_audit_verify_and_queue_health` | SHA-256 chain `valid=true`; SQS worker async SNS `processedCount >= 1`; `POST /queue-purge` drains DLQ to `0` | PASSED |

---

### Local Setup

```powershell
python -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install boto3 requests pillow pytest
backend\.venv\Scripts\python.exe backend\infra.py
backend\.venv\Scripts\python.exe -m pytest backend\tests\test_warmhands_suite.py -v
```

```powershell
cd frontend
npm install
# Set NEXT_PUBLIC_API_URL=https://aowl5pqomf.execute-api.ap-south-1.amazonaws.com in frontend/.env.local
npm run dev
```
