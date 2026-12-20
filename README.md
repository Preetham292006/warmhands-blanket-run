# WarmHands (Blanket Run) v5.1

WarmHands connects surplus blankets & jackets from Hyderabad campus hostels to the city night shelters and people sleeping outdoors who need warmth most tonight. It verifies donation photos with AI, explains why each shelter was chosen with live evidence chips, matches street outreach sightings with GPS and scooter ETAs, locks volunteer pickups so two people never claim the same batch, pauses pickups cleanly during unsafe weather, automatically escalates ghosted pickups after 20 minutes, speaks Hindi/English voice briefs via Amazon Polly, and prints a verified Rescue Receipt when wardens confirm delivery via QR in English, తెలుగు, or हिन्दी.

- **Open Live App (No Login Required):** https://main.d3rg44erd9tgz9.amplifyapp.com
- **Live Backend API (`ap-south-1`):** `https://aowl5pqomf.execute-api.ap-south-1.amazonaws.com`

---

## Try It in 60 Seconds

| Step | Page | Click This | What You'll See |
|---|---|---|---|
| **1** | **Overview** (`/`) | `Pretend It's 9°C Tonight` or `Why this shelter?` chips | Shelters flip urgency live (`Urgent Tonight` / `Needs Soon` / `All Set`) and reveal real temperature, shortage, & distance proof |
| **2** | **Spot Help** (`/outreach`) | `Use My Current Location` + `Pin Location & Match Nearest Helper` | Computes closest open shelter, scooter ETA, Google Maps Directions, `Elderline 14567`, & Polly voice brief |
| **3** | **Donate** (`/intake`) | `Try sample coffee cup` then `Verify & Donate Blankets/Jackets` | AI blocks the coffee cup (`422`), draws bounding boxes on a coat, shows live weather advisory, & stops duplicate photos (`409`) |
| **4** | **Volunteer** (`/race-lab`) | `Test: 25 People Tap Together` | Animated 25-dot dark `RaceArena` where `1` volunteer locks the batch & `24` are safely blocked (`0` double-bookings) |
| **5** | **Track** (`/dispatch`) | `Test: Volunteer Never Showed Up`, `Safe Shelter Code`, & `For Judges & Developers` | Triggers timeout escalation + `ESC_TIMEOUT_RELEASED` block, confirms 3-Check Safe Close + Rescue Receipt via QR, checks the Tamper-Proof Receipt Book, & toggles `Pause Pickups` |

> Safe public sandbox: click anything you like and hit **Reset** in the top bar anytime to restore clean demo data (`5` shelters, `3` pledges, `2` dispatches, `2` street sightings).

---

## Honesty, Real Data & Known Limits

- **Live AWS Services (`ap-south-1` Mumbai · Zero External AI API Keys):** AWS Amplify Hosting, Amazon API Gateway HTTP API v2, AWS Lambda (API + SQS Worker), Amazon S3 (uploads + MP3 voice cache), Amazon Rekognition (`DetectLabels`), Amazon DynamoDB (4 on-demand tables + `TransactWriteItems` ACID locks), Amazon SQS + DLQ, Amazon SNS (`Publish` + `Subscribe`), Amazon EventBridge (`rate(5 minutes)` timeout sweep), Amazon Polly (`Neural`, `VoiceId="Kajal"`), and Amazon Translate (`translate_text` + `comprehend:DetectDominantLanguage`).
- **Live External Civic & Open Data:** Live overnight temperatures via **Open-Meteo** (`latitude=17.385, longitude=78.4867`, 15-minute DynamoDB cache fallback), street tiles via **OpenStreetMap**, and verified civic reference for **Elderline `14567`** (Toll-Free National Senior Helpline, `8:00 AM – 8:00 PM daily`, paired with live IST open/after-hours status).
- **AWS Region Capability Note:** Amazon Polly does not currently offer a Telugu (`te-IN`) voice or Generative voices (`Kiara`/`Arjun`) in `ap-south-1`. WarmHands handles this honestly: **Amazon Translate** renders live Telugu/Hindi text, while **Amazon Polly Neural (`Kajal`)** synthesizes Hindi (`hi-IN`) and Indian English (`en-IN`) voice briefs (`te` calls return `{ supported: false, fallbackLang: "hi" }`).
- **Seeded Demo State vs Live Writes:** Calling `POST /reset` seeds 5 Hyderabad night shelters, 3 baseline pledges, 2 dispatches, and 2 street sightings so judges immediately have an active workspace. All user donations, S3 photo uploads, concurrent claim tests, voice syntheses, translations, timeout escalations, and QR deliveries execute live against AWS.

---

## Technical Architecture & Proof

### Serverless Architecture (`ap-south-1` Mumbai)

```mermaid
flowchart LR
  UI["Next.js 15 App Router + Leaflet\n6 Routes on AWS Amplify"] -->|REST + Idempotency-Key| APIGW["Amazon API Gateway\nHTTP API v2 (CORS)"]
  QR["Mobile Warden QR Handoff\n/handoff (EN / తెలుగు / हिन्दी)"] -->|HMAC-SHA256 Token| APIGW
  UI -->|Presigned PUT\nJPEG / PNG| S3["Amazon S3\nUploads + Polly MP3 Cache"]
  EB["EventBridge Rule\nrate(5 minutes)"] -->|Escalation Sweep| LMB
  APIGW --> LMB["AWS Lambda (API)\nwarmhands-api (Python 3.12)"]
  LMB -->|4s Timeout + 15m Cache| METEO["Open-Meteo Weather\nOvernight Low + Advisory"]
  LMB -->|DetectLabels + BBox + SHA-256| REK["Amazon Rekognition\nGate 422 / Dedupe 409"]
  REK -->|S3Object Read| S3
  LMB -->|Neural Kajal MP3| POLLY["Amazon Polly\nHindi & English Briefs"]
  LMB -->|te / hi Translation| TRANS["Amazon Translate\n+ Comprehend Auto-Detect"]
  LMB -->|TransactWriteItems| DDB["Amazon DynamoDB (4 Tables)\nPledges • Shelters • Dispatches/Outreach • Audit"]
  LMB -->|Enqueue Alert / Escalation| SQS["Amazon SQS\nwarmhands-dispatch-queue"]
  SQS -->|maxReceiveCount=3| DLQ["Amazon SQS DLQ\nwarmhands-dispatch-dlq"]
  SQS -->|Batch=5| WRK["Worker Lambda\nwarmhands-dispatch-worker"]
  WRK -->|Async Publish| SNS["Amazon SNS\nEmail Subscribe + Topic Alerts"]
  WRK -.->|Optional Env Hook| TG["Telegram Bot API\n(Zero secrets in repo)"]
```

### Deployed AWS Resources (`ap-south-1`)

| Resource | Identifier / ARN | Purpose |
|---|---|---|
| **AWS Amplify Hosting** | `d3rg44erd9tgz9` (`https://main.d3rg44erd9tgz9.amplifyapp.com`) | Static Next.js export with HTTP `200` on all 6 routes |
| **HTTP API Gateway v2** | `https://aowl5pqomf.execute-api.ap-south-1.amazonaws.com` | Public CORS API (`/outreach`, `/voice-brief`, `/translate`, `/simulate-timeout`, `/safety-mode`, `/alerts/subscribe`) |
| **API Lambda** | `arn:aws:lambda:ap-south-1:677132534042:function:warmhands-api` | Weather triage, outreach GPS, CV guardrails, Polly/Translate, ACID claims, timeout escalation |
| **EventBridge Schedule Rule** | `warmhands-escalation-sweep` (`rate(5 minutes)`, `ENABLED`) | Automatic periodic check releasing expired `CLAIMED` volunteer pickups |
| **SQS Main Queue + DLQ** | `warmhands-dispatch-queue` / `warmhands-dispatch-dlq` | Decoupled event buffer (`VisibilityTimeout=10s`, `maxReceiveCount=3`) |
| **Worker Lambda** | `arn:aws:lambda:ap-south-1:677132534042:function:warmhands-dispatch-worker` | SQS consumer -> SNS topic publish + optional Telegram hook |
| **DynamoDB Tables** | `WarmHands-Pledges`, `WarmHands-Shelters`, `WarmHands-Dispatches`, `WarmHands-Audit` | Pledges/hashes, shelters/weather, dispatches/outreach, SHA-256 tamper-evident ledger |
| **S3 Bucket** | `warmhands-uploads-677132534042-ap-south-1` | CORS donor uploads & cached `voice-cache/*.mp3` audio |
| **Amazon SNS Topic** | `arn:aws:sns:ap-south-1:677132534042:warmhands-dispatch-alerts` | Live email subscription & dispatch/escalation alerts |

---

### FinOps & Serverless Unit Economics (`ap-south-1` per 10,000 Pledges)

> *Estimates compare AWS Free-Tier allowances vs Post-Free-Tier on-demand pricing in Mumbai (`ap-south-1`).*

| AWS Service | Usage Assumption (10k Pledges) | Estimated Free-Tier | Estimated Post-Free-Tier |
|---|---|---|---|
| **HTTP API Gateway v2** | 40,000 requests | `$0.00` (1M/mo) | `$0.04` |
| **AWS Lambda (API + Worker)** | 50,000 invocations @ 256–1024 MB | `$0.00` (1M req / 400k GB-s) | `$0.11` |
| **Amazon S3** | 10,000 photos + cached MP3 objects | `$0.00` (5 GB) / `~$0.25` | `$0.43` |
| **Amazon Rekognition** | 10,000 `DetectLabels` calls (`$0.001`/img) | `$5.00` (5k free/mo) | `$10.00` |
| **Polly Neural + Translate** | Cache-deduplicated voice & text briefs | `$0.00` (first 1M/2M chars) | `~$0.40` |
| **Amazon DynamoDB** | On-Demand `TransactWriteItems` + Reads | `$0.00` (25 WCU/RCU eq.) | `$0.18` |
| **SQS + DLQ + SNS + EventBridge** | 30k SQS msgs + 20k SNS alerts + 5-min rule | `$0.00` | `$0.02` |
| **AWS Amplify Hosting** | Static export (~930 KB zip) | `$0.00` (15 GB/mo) | `$1.50` |
| **Total (10,000 Pledges)** | **Full Serverless Stack** | **`~$5.25`** | **`~$12.68` (`$0.0013/pledge`)** |

---

### AI Tools & Credits

- **Built with:** **Google Antigravity** and **Gemini** models for full-stack architecture, TypeScript/Python implementation, AWS CLI provisioning, and automated verification.
- **Open-Source Frameworks & Libraries:** Next.js 15, React 19, Tailwind CSS, Framer Motion, GSAP (`gsap` / `@gsap/react`), React Bits (`SplitText`, `BlurText`, `SpotlightCard`, `TiltedCard`, `Magnet`, `BorderGlow`, `Grainient`, `ClickSpark`), Leaflet + OpenStreetMap tiles, Lucide Icons, `qrcode.react`, and Taste Skill (`Leonxlnx/taste-skill`).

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

## Live Links
- **Live App:** https://main.d3rg44erd9tgz9.amplifyapp.com/
- **Demo Video (YouTube):** (https://youtu.be/yWEfX1v7cLI)
- **Builder:** Preetham Pallerla (@preethampallerla) · Solo · B.E. IT, MVSR Engineering College (2028)

## Data Honesty & AI Disclosure
- **Demo vs Live:** The 5 Hyderabad shelters are labeled demo data; weather comes from Open-Meteo (with cached city readings labeled transparently); all cloud services, CV checks, atomic locking, escalation, translation, and Polly audio run live on AWS `ap-south-1` (Mumbai).
- **AI & Build Tools:** Google Antigravity, Gemini, Remotion, and Google AI Studio (`Gemini 3.8 Flash TTS` for demo narration), plus real in-app Amazon Polly (`Kajal`, `hi-IN`).

## Architecture Trade-offs & Production Roadmap
- **EventBridge 5-min sweep for >20-min stale claims:** Chosen over per-claim Scheduler timers for operational simplicity and low cost at hackathon scale (trade-off: up to 5 minutes extra worst-case release latency, 25 min total).
- **Mid-route shelter demand updates:** Next step adds a conditional demand/capacity check inside `TransactWriteItems` (and instant re-routing alert via SQS/SNS) when a shelter fills up while a volunteer is en route.
- **Auth & abuse protection:** Public demo endpoints skip login for frictionless judging. Production deployment adds Amazon Cognito JWT auth, API Gateway throttling/WAF limits, capped presigned S3 uploads, and OTP verification for shelter warden handoffs.
- **Tamper-proof Receipt Book:** Delivery receipts are chained using SHA-256 hashes so post-delivery edits break audit verification.
- **Polly Telugu limitation:** Because Amazon Polly lacks a Telugu voice in `ap-south-1`, shelter notes translate live to Telugu via Amazon Translate while spoken dispatches use Hindi (`Kajal`, `hi-IN`).
