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
  timestamp: string;
  clockIst: string;
  decisionExplanation?: DecisionExplanation;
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
  weather: WeatherData;
  hostelHubs: HostelHub[];
  summary: DashboardSummary;
  pledges: Pledge[];
  shelters: Shelter[];
  dispatches: DispatchRecord[];
  auditLogs: DispatchRecord[];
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
  message: string;
  counts: { shelters: number; pledges: number; dispatches: number };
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
