# WarmHands (Blanket Run) v2.0

**Civic-Tech Winter Gear Logistics Command Center** — built 100% on native AWS free-tier services in **`ap-south-1` (Mumbai)** with zero external API keys.

- **Live Web App (AWS Amplify Hosting):** https://main.d3rg44erd9tgz9.amplifyapp.com
- **Live HTTP API Gateway v2:** `https://aowl5pqomf.execute-api.ap-south-1.amazonaws.com`
- **AWS Region:** `ap-south-1` (Mumbai)

---

## Problem Statement & v2.0 Solution

During Hyderabad winter cold waves, student hostels accumulate surplus winter apparel while night shelters across Nampally, Secunderabad, Koti, Charminar, and Begumpet face uneven capacity deficits. **WarmHands v2.0** solves unverified intake, route blind spots, and concurrent double-claims end-to-end:

1. **Live Weather & Explainable Dispatch Optimizer:** Fetches real-time Hyderabad weather from **Open-Meteo** (cached in DynamoDB for 15 minutes with graceful fallback), computes Haversine distances from Hostel hubs, and ranks shelters via a transparent urgency formula (`0.35*ThermalRisk + 0.30*DeficitRatio + 0.20*VulnerableCount + 0.15*ProximityBonus`) with a `Live Weather` vs `Simulate 9°C Cold Snap` toggle.
2. **Interactive Hyderabad Geospatial Command Map:** Client-side **Leaflet** + CartoDB Positron map plotting Hostel hubs, urgency-colored shelter nodes, and dashed active dispatch routes.
3. **Computer Vision Guardrails, Bounding Boxes & Fraud Defense:** **Amazon Rekognition (`detect_labels`)** extracts `Instances[].BoundingBox` overlays, enforces a strict winter apparel allowlist (`HTTP 422 UNSUPPORTED_ITEM`), prevents duplicate photo fraud via SHA-256 hashing (`HTTP 409 DUPLICATE_PHOTO`), and gates `AUTO_VERIFIED` (>= 80% confidence) vs `NEEDS_REVIEW`.
4. **Multi-Table ACID `TransactWriteItems`, Idempotency & SHA-256 Hash-Chained Ledger:** Every claim executes an atomic DynamoDB transaction spanning `WarmHands-Shelters`, `WarmHands-Dispatches`, and `WarmHands-Audit` (`seq`, `prevHash`, `eventHash`, `meta-ledger-head`) with `Idempotency-Key` replay support and `GET /audit/verify`.
5. **25-Thread Server-Side Thundering Herd Benchmark:** `POST /stress-test` fires 25 simultaneous Lambda-to-DynamoDB `TransactWriteItems` claims via `ThreadPoolExecutor(max_workers=25)`, proving `1× 200 OK`, `24× 409 Conflict`, `0` oversold, and p50/p95/p99 latency percentiles.

---

## Architecture Diagram (`ap-south-1`)

```mermaid
flowchart LR
  UI["Next.js App Router + Leaflet\n(AWS Amplify Hosting)"] -->|REST + Idempotency-Key| APIGW["Amazon API Gateway\nHTTP API v2 (CORS)"]
  UI -->|Presigned PUT\nJPEG / PNG| S3["Amazon S3\nwarmhands-uploads-677132534042-ap-south-1"]
  APIGW --> LMB["AWS Lambda\nPython 3.12 (warmhands-api)"]
  LMB -->|4s Timeout + 15m Cache| METEO["Open-Meteo Weather\nHyderabad (17.385, 78.4867)"]
  LMB -->|DetectLabels + BBox + SHA-256| REK["Amazon Rekognition\nWinter Gate 422 / Dedupe 409"]
  REK -->|S3Object Read| S3
  LMB -->|TransactWriteItems| PLEDGES["DynamoDB\nWarmHands-Pledges"]
  LMB -->|TransactWriteItems| SHELTERS["DynamoDB\nWarmHands-Shelters"]
  LMB -->|TransactWriteItems| DISPATCHES["DynamoDB\nWarmHands-Dispatches"]
  LMB -->|SHA-256 Hash Chain| AUDIT["DynamoDB\nWarmHands-Audit"]
  LMB -->|Publish Alerts| SNS["Amazon SNS\nwarmhands-dispatch-alerts"]
```

---

## Deployed AWS Resources (`ap-south-1`)

| Resource | Identifier / ARN | Purpose |
|---|---|---|
| **AWS Amplify Hosting** | `d3rg44erd9tgz9` (`https://main.d3rg44erd9tgz9.amplifyapp.com`) | Public static Next.js frontend with `200` SPA routes |
| **HTTP API Gateway v2** | `https://aowl5pqomf.execute-api.ap-south-1.amazonaws.com` | Public CORS-enabled API (`Idempotency-Key` supported) |
| **AWS Lambda** | `warmhands-api` (`python3.12`, 1024 MB) | Weather optimizer, CV guardrails, ACID claims, stress test, audit verify |
| **S3 Bucket** | `warmhands-uploads-677132534042-ap-south-1` | CORS-enabled donor garment photo uploads |
| **DynamoDB Tables** | `WarmHands-Pledges`, `WarmHands-Shelters`, `WarmHands-Dispatches`, `WarmHands-Audit` | Pledges + photo hashes, shelter coordinates/weather cache, dispatches/idempotency, SHA-256 ledger |
| **Amazon SNS Topic** | `arn:aws:sns:ap-south-1:677132534042:warmhands-dispatch-alerts` | Real-time intake, claim, and reroute notifications |

---

## Live v2.0 Verification Summary

- **Live Weather & Urgency:** Open-Meteo returned Hyderabad `29.0°C` (`source: "live"`); simulating a `9.0°C` cold snap raised top shelter urgency from `44.6` to `77.5`.
- **CV Guardrails (`422` & `409`):** Non-winter sample returned `HTTP 422 UNSUPPORTED_ITEM`; real jacket upload returned `201 CREATED` (`DON-C19B0E`, `Grade A`, `AUTO_VERIFIED`, 1 bounding box); duplicate upload returned `HTTP 409 DUPLICATE_PHOTO`.
- **Idempotency & 25-Thread Benchmark:** Identical `Idempotency-Key` retry returned `idempotentReplay: true` on `DSP-7C39D8`; 25-thread `POST /stress-test` returned `winners200=1`, `conflicts409=24`, `oversoldCount=0`, `invariantHolds=true` (`p50=201.1ms`, `p95=420.6ms`).
- **Hash-Chain & Cost-Aware Reroute:** `GET /audit/verify` returned `valid=true` across 6 sequential SHA-256 blocks; `REROUTE` produced ranked candidates and `decisionExplanation`.

---

## Local Setup

### Backend (`backend/`)
```powershell
python -m venv backend\.venv
backend\.venv\Scripts\python.exe -m pip install boto3 requests pillow
backend\.venv\Scripts\python.exe backend\infra.py
backend\.venv\Scripts\python.exe backend\test_v2.py
```

### Frontend (`frontend/`)
```powershell
cd frontend
npm install
# Set NEXT_PUBLIC_API_URL=https://aowl5pqomf.execute-api.ap-south-1.amazonaws.com in frontend/.env.local
npm run dev
```
