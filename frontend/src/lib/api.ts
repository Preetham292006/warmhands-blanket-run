export const API_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "") || "";

export interface DetectedLabel {
  name: string;
  confidence: number;
}

export interface BoundingBox {
  label: string;
  confidence: number;
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface WeatherAdvisory {
  tempC: number;
  level: "cold" | "mild" | string;
  isThinItemFlagged: boolean;
  message: string;
}

export interface Pledge {
  pledgeId: string;
  donorName: string;
  hostelZone: string;
  itemType: string;
  quantity: number;
  conditionNotes: string;
  s3Key?: string;
  imageUrl?: string;
  photoHash?: string;
  warmthGrade: string;
  warmthRating: string;
  thermalRating: string;
  thermalScore: number;
  confidence: number;
  topWinterConfidence?: number;
  detectedLabels?: DetectedLabel[];
  boundingBoxes?: BoundingBox[];
  visionEngine?: string;
  gradingSource?: string;
  recommendedShelterId: string;
  recommendedShelter: string;
  status: string;
  weatherAdvisory?: WeatherAdvisory;
  createdAt: string;
}

export interface UrgencyBreakdown {
  thermalRisk: number;
  deficitRatio: number;
  vulnerableWeight: number;
  proximityBonus: number;
}

export interface Shelter {
  shelterId: string;
  name: string;
  area: string;
  zone: string;
  lat: number;
  lng: number;
  distanceKm: number;
  warden: string;
  nearestHostel: string;
  vulnerableCount: number;
  prioritySummary: string;
  itemNeedLabel: string;
  totalCapacity: number;
  remainingNeed: number;
  urgency: string;
  urgencyScore: number;
  effectiveTempC: number;
  urgencyBreakdown: UrgencyBreakdown;
  status: "OPEN" | "FULFILLED" | string;
  batchCode: string;
  lastClaimedBy?: string;
  lastDispatchAt?: string;
  updatedAt?: string;
}

export interface HostelHub {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

export interface WeatherData {
  source: "live" | "cached" | string;
  city: string;
  currentTempC: number;
  tonightMinTempC: number;
  feelsLikeC: number;
  humidity: number;
  windKmh: number;
  temperatureC: number;
  apparentTempC: number;
  humidityPct: number;
  windSpeedKmh: number;
  minTempC: number;
  fetchedAt: string;
  effectiveTempC: number;
  isSimulatedColdSnap: boolean;
}

export interface RankedCandidate {
  shelterId: string;
  name: string;
  urgencyScore: number;
  remainingNeed: number;
  vulnerableCount: number;
  detourKm: number;
  etaDeltaMins: number;
  urgencyBreakdown: UrgencyBreakdown;
}

export interface DecisionExplanation {
  reason: string;
  originStatusLabel?: string;
  spikedShelterName?: string;
  oldShelterName: string;
  newShelterName: string;
  oldUrgency: number;
  newUrgency: number;
  oldShelterPreSpikeUrgency?: number;
  newShelterPreSpikeUrgency?: number;
  newShelterPostSpikeUrgency?: number;
  urgencyDelta?: number;
  detourKm: number;
  etaDeltaMins: number;
  effectiveTempC: number;
  candidatesRanked: RankedCandidate[];
}

export interface DispatchRecord {
  dispatchId?: string;
  auditId?: string;
  handoffToken?: string;
  seq?: number;
  prevHash?: string;
  eventHash?: string;
  recordType?: "DISPATCH" | "AUDIT" | string;
  eventType: string;
  shelterId?: string;
  shelterName?: string;
  originHostel?: string;
  route: string;
  volunteerName?: string;
  quantity?: number;
  remainingNeedAfter?: number;
  stage?: number;
  status?: string;
  deliveryStatus: string;
  snsMessageId: string;
  claimExpiresAt?: string;
  escalationAttempt?: number;
  lastEscalatedAt?: string;
  createdAt?: string;
  claimedAt?: string;
  deliveredAt?: string;
  handoffLanguage?: string;
  receiptId?: string;
  timestamp: string;
  clockIst: string;
  decisionExplanation?: DecisionExplanation;
}

export interface SafetyMode {
  paused: boolean;
  reason: string;
  updatedAt: string;
}

export interface ElderlineInfo {
  number: string;
  label: string;
  hours: string;
  activeNow: boolean;
}

export interface OutreachSighting {
  dispatchId: string;
  outreachId: string;
  recordType: string;
  lat: number;
  lng: number;
  landmark: string;
  peopleCount: number;
  vulnerability: "elderly" | "children" | "family" | "solo" | string;
  itemsNeeded: string[];
  note: string;
  status: "ACTIVE" | "DISPATCHED" | "HELPED" | string;
  responderName: string;
  nearestShelterId: string;
  nearestShelterName: string;
  distanceKm: number;
  etaMins: number;
  urgencyScore: number;
  mapsUrl: string;
  elderline?: ElderlineInfo;
  createdAt: string;
  updatedAt: string;
}

export interface VoiceBriefResult {
  supported: boolean;
  voiceId?: string;
  engine?: string;
  languageCode?: string;
  cached?: boolean;
  contentType?: string;
  audioBase64?: string;
  fallbackLang?: string;
  message?: string;
}

export interface TranslateResult {
  translatedText: string;
  sourceLang: string;
  targetLang: "te" | "hi" | "en" | string;
  engine: string;
  region: string;
  cached?: boolean;
}

export interface EscalationResult {
  status: string;
  reason: string;
  message: string;
  dispatch: DispatchRecord;
  audit: DispatchRecord;
  snsMessageId: string;
  voiceSummaryEn: string;
  voiceSummaryHi: string;
}

export interface SubscribeResult {
  status: string;
  email: string;
  subscriptionArn: string;
  message: string;
}

export interface QueueHealth {
  queueName: string;
  queueUrl: string;
  dlqName: string;
  dlqUrl: string;
  workerFunction: string;
  messagesVisible: number;
  messagesInFlight: number;
  dlqMessages: number;
  maxReceiveCount: number;
  visibilityTimeoutSec: number;
  lastAsyncSnsMessageId: string;
  lastProcessedAt: string;
  processedCount: number;
  telegramConfigured?: boolean;
}

export interface HandoffInfo {
  dispatchId: string;
  shelterId: string;
  shelterName: string;
  warden: string;
  originHostel: string;
  route: string;
  volunteerName: string;
  quantity: number;
  itemSummary: string;
  status: string;
  stage: number;
  deliveryStatus: string;
  wardenNote: string;
  wardenConfirmedAt: string;
  createdAt?: string;
  claimedAt?: string;
  deliveredAt?: string;
  handoffLanguage?: string;
  receiptId?: string;
  timestamp: string;
}

export interface DashboardSummary {
  totalPledgedItems: number;
  pledgesCount: number;
  totalRemainingNeed: number;
  openSheltersCount: number;
  totalSheltersCount: number;
  dispatchesCount: number;
  conflictsPrevented: number;
}

export interface DashboardData {
  region: string;
  bucketName: string;
  snsTopicArn: string;
  safetyMode?: SafetyMode;
  weather: WeatherData;
  hostelHubs: HostelHub[];
  summary: DashboardSummary;
  pledges: Pledge[];
  shelters: Shelter[];
  dispatches: DispatchRecord[];
  auditLogs: DispatchRecord[];
  outreach?: OutreachSighting[];
}

export interface UploadUrlResponse {
  uploadUrl: string;
  s3Key: string;
  bucket: string;
  contentType: string;
  expiresIn: number;
}

export interface CreatePledgePayload {
  donorName: string;
  hostelZone: string;
  itemCategory: string;
  quantity: number;
  conditionNotes: string;
  s3Key?: string;
  testInvalidItem?: boolean;
}

export interface CreatePledgeResult {
  ok: boolean;
  httpStatus: number;
  latencyMs: number;
  pledge?: Pledge;
  error?: string;
  message?: string;
  detectedLabels?: DetectedLabel[];
  boundingBoxes?: BoundingBox[];
  originalPledgeId?: string;
  photoHash?: string;
  weatherAdvisory?: WeatherAdvisory;
}

export interface ClaimBatchPayload {
  shelterId: string;
  quantity: number;
  volunteerName: string;
  pledgeId?: string;
  requestTag?: string;
}

export interface ClaimBatchResult {
  httpStatus: number;
  ok: boolean;
  latencyMs: number;
  data: {
    statusCode?: number;
    status?: string;
    idempotentReplay?: boolean;
    message?: string;
    error?: string;
    dispatch?: DispatchRecord;
    shelter?: Shelter;
    snsMessageId?: string;
    shelterId?: string;
    volunteerName?: string;
    quantity?: number;
    latencyMs?: number;
  };
}

export interface StressTestResult {
  shelterId: string;
  shelterName: string;
  batchCode: string;
  requestedThreads: number;
  winners200: number;
  conflicts409: number;
  otherErrors: number;
  oversoldCount: number;
  initialNeed: number;
  finalNeed: number;
  claimedTotal: number;
  invariantHolds: boolean;
  latencyMs: {
    min: number;
    p50: number;
    p95: number;
    p99: number;
    max: number;
  };
  histogramBuckets: { label: string; count: number }[];
  winningDispatchId: string | null;
  snsMessageId: string | null;
}

export interface AuditVerifyResult {
  valid: boolean;
  blocksChecked: number;
  headHash: string;
  brokenAtSeq: number | null;
}

function assertApiUrl(): string {
  if (!API_URL) {
    throw new Error(
      "NEXT_PUBLIC_API_URL is not configured in frontend/.env.local"
    );
  }
  return API_URL;
}

export async function fetchDashboard(
  simulatedTempC?: number | null
): Promise<{
  data: DashboardData;
  latencyMs: number;
}> {
  const base = assertApiUrl();
  const qs =
    simulatedTempC !== undefined && simulatedTempC !== null
      ? `?simulatedTempC=${encodeURIComponent(String(simulatedTempC))}`
      : "";
  const started = performance.now();
  const res = await fetch(`${base}/dashboard${qs}`, { cache: "no-store" });
  const latencyMs = Math.round(performance.now() - started);
  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Dashboard fetch failed (${res.status}): ${errText}`);
  }
  const data = (await res.json()) as DashboardData;
  return { data, latencyMs };
}

export async function getUploadUrl(
  fileName: string,
  contentType: string
): Promise<UploadUrlResponse> {
  const base = assertApiUrl();
  const res = await fetch(`${base}/upload-url`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fileName, contentType }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || `Failed to get upload URL (${res.status})`);
  }
  return (await res.json()) as UploadUrlResponse;
}

export async function uploadFileToS3(
  uploadUrl: string,
  file: Blob,
  contentType: string
): Promise<void> {
  const res = await fetch(uploadUrl, {
    method: "PUT",
    headers: { "Content-Type": contentType },
    body: file,
  });
  if (!res.ok) {
    throw new Error(`S3 presigned upload failed (${res.status})`);
  }
}

export async function createPledge(
  payload: CreatePledgePayload
): Promise<CreatePledgeResult> {
  const base = assertApiUrl();
  const started = performance.now();
  const res = await fetch(`${base}/pledges`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const latencyMs = Math.round(performance.now() - started);
  const data = await res.json().catch(() => ({}));
  return {
    ok: res.ok,
    httpStatus: res.status,
    latencyMs: data.latencyMs ?? latencyMs,
    pledge: data.pledge as Pledge | undefined,
    error: data.error,
    message: data.message,
    detectedLabels: data.detectedLabels,
    boundingBoxes: data.boundingBoxes,
    originalPledgeId: data.originalPledgeId,
    photoHash: data.photoHash,
    weatherAdvisory: data.weatherAdvisory as WeatherAdvisory | undefined,
  };
}

export async function claimBatch(
  payload: ClaimBatchPayload,
  idempotencyKey?: string
): Promise<ClaimBatchResult> {
  const base = assertApiUrl();
  const started = performance.now();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (idempotencyKey) {
    headers["Idempotency-Key"] = idempotencyKey;
  }
  const res = await fetch(`${base}/claims`, {
    method: "POST",
    headers,
    body: JSON.stringify(payload),
  });
  const latencyMs = Math.round(performance.now() - started);
  const data = await res.json();
  return {
    httpStatus: res.status,
    ok: res.ok,
    latencyMs,
    data,
  };
}

export async function runStressTest(
  shelterId?: string,
  threads = 25
): Promise<{ data: StressTestResult; latencyMs: number }> {
  const base = assertApiUrl();
  const started = performance.now();
  const res = await fetch(`${base}/stress-test`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ shelterId, threads }),
  });
  const latencyMs = Math.round(performance.now() - started);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || `Stress test failed (${res.status})`);
  }
  return { data: data as StressTestResult, latencyMs };
}

export async function performDispatchAction(
  dispatchId: string,
  action: "ADVANCE_STAGE" | "REROUTE",
  simulatedTempC?: number | null
): Promise<{
  dispatch: DispatchRecord;
  audit: DispatchRecord;
  snsMessageId: string;
  decisionExplanation?: DecisionExplanation;
}> {
  const base = assertApiUrl();
  const res = await fetch(`${base}/dispatches/action`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dispatchId, action, simulatedTempC }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || `Dispatch action failed (${res.status})`);
  }
  return data;
}

export async function verifyAuditChain(): Promise<AuditVerifyResult> {
  const base = assertApiUrl();
  const res = await fetch(`${base}/audit/verify`, { cache: "no-store" });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || `Audit verify failed (${res.status})`);
  }
  return data as AuditVerifyResult;
}

export async function fetchQueueHealth(): Promise<QueueHealth> {
  const base = assertApiUrl();
  const res = await fetch(`${base}/queue-health`, { cache: "no-store" });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || `Queue health failed (${res.status})`);
  }
  return data as QueueHealth;
}

export async function triggerDlqTest(): Promise<{
  status: string;
  testId: string;
  sqsMessageId: string;
  message: string;
}> {
  const base = assertApiUrl();
  const res = await fetch(`${base}/queue-test-dlq`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || `DLQ test failed (${res.status})`);
  }
  return data;
}

export async function purgeDlq(): Promise<QueueHealth> {
  const base = assertApiUrl();
  const res = await fetch(`${base}/queue-purge`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || `Queue purge failed (${res.status})`);
  }
  return data as QueueHealth;
}

export async function fetchHandoff(
  dispatchId: string,
  token: string
): Promise<{ ok: boolean; httpStatus: number; data?: HandoffInfo; message?: string }> {
  const base = assertApiUrl();
  const res = await fetch(
    `${base}/handoff?id=${encodeURIComponent(dispatchId)}&token=${encodeURIComponent(token)}`,
    { cache: "no-store" }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { ok: false, httpStatus: res.status, message: data.message || "Handoff lookup failed" };
  }
  return { ok: true, httpStatus: res.status, data: data as HandoffInfo };
}

export async function confirmHandoff(payload: {
  dispatchId: string;
  token: string;
  wardenNote: string;
  conditionOk: boolean;
  lang?: "en" | "te" | "hi";
}): Promise<{ ok: boolean; httpStatus: number; message?: string; dispatch?: DispatchRecord }> {
  const base = assertApiUrl();
  const res = await fetch(`${base}/handoff/confirm`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    return { ok: false, httpStatus: res.status, message: data.message || "Confirmation failed" };
  }
  return { ok: true, httpStatus: res.status, message: data.message, dispatch: data.dispatch };
}

export async function resetDemoState(): Promise<{
  status: string;
  paused?: boolean;
  safetyMode?: SafetyMode;
  message: string;
  counts: { shelters: number; pledges: number; dispatches: number; outreach?: number };
}> {
  const base = assertApiUrl();
  const res = await fetch(`${base}/reset`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || `Reset failed (${res.status})`);
  }
  return data;
}

export async function fetchOutreach(): Promise<{
  sightings: OutreachSighting[];
  weather: WeatherData;
}> {
  const base = assertApiUrl();
  const res = await fetch(`${base}/outreach`, { cache: "no-store" });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || `Outreach fetch failed (${res.status})`);
  }
  return data as { sightings: OutreachSighting[]; weather: WeatherData };
}

export async function createOutreachSighting(payload: {
  lat: number;
  lng: number;
  landmark: string;
  peopleCount: number;
  vulnerability: "elderly" | "children" | "family" | "solo";
  itemsNeeded: string[];
  note?: string;
}): Promise<{ sighting: OutreachSighting }> {
  const base = assertApiUrl();
  const res = await fetch(`${base}/outreach`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || `Failed to pin location (${res.status})`);
  }
  return data as { sighting: OutreachSighting };
}

export async function assignOutreachSighting(
  outreachId: string,
  payload: { responderName: string; status: "DISPATCHED" | "HELPED" }
): Promise<{ sighting: OutreachSighting; mapsUrl: string }> {
  const base = assertApiUrl();
  const res = await fetch(
    `${base}/outreach/${encodeURIComponent(outreachId)}/assign`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || `Assign failed (${res.status})`);
  }
  return data as { sighting: OutreachSighting; mapsUrl: string };
}

export async function synthesizeVoiceBrief(
  text: string,
  lang: "hi" | "en" | "te"
): Promise<VoiceBriefResult> {
  const base = assertApiUrl();
  const res = await fetch(`${base}/voice-brief`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, lang }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || `Voice brief failed (${res.status})`);
  }
  return data as VoiceBriefResult;
}

export async function translateText(
  text: string,
  targetLang: "te" | "hi" | "en"
): Promise<TranslateResult> {
  const base = assertApiUrl();
  const res = await fetch(`${base}/translate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text, targetLang }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || `Translation failed (${res.status})`);
  }
  return data as TranslateResult;
}

export async function simulateDispatchTimeout(
  dispatchId: string
): Promise<EscalationResult> {
  const base = assertApiUrl();
  const res = await fetch(
    `${base}/dispatches/${encodeURIComponent(dispatchId)}/simulate-timeout`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({}),
    }
  );
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || `Timeout simulation failed (${res.status})`);
  }
  return data as EscalationResult;
}

export async function subscribeEmailAlerts(
  email: string
): Promise<SubscribeResult> {
  const base = assertApiUrl();
  const res = await fetch(`${base}/alerts/subscribe`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || `Subscription failed (${res.status})`);
  }
  return data as SubscribeResult;
}

export async function fetchSafetyMode(): Promise<SafetyMode> {
  const base = assertApiUrl();
  const res = await fetch(`${base}/safety-mode`, { cache: "no-store" });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || `Safety mode lookup failed (${res.status})`);
  }
  return data as SafetyMode;
}

export async function setSafetyMode(
  paused: boolean,
  reason?: string
): Promise<SafetyMode> {
  const base = assertApiUrl();
  const res = await fetch(`${base}/safety-mode`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ paused, reason: reason || "" }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || `Safety mode update failed (${res.status})`);
  }
  return data as SafetyMode;
}
