export const API_URL =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/+$/, "") || "";

export interface DetectedLabel {
  name: string;
  confidence: number;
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
  warmthGrade: string;
  warmthRating: string;
  thermalRating: string;
  thermalScore: number;
  confidence: number;
  detectedLabels?: DetectedLabel[];
  visionEngine?: string;
  recommendedShelterId: string;
  recommendedShelter: string;
  status: string;
  createdAt: string;
}

export interface Shelter {
  shelterId: string;
  name: string;
  area: string;
  zone: string;
  distanceKm: number;
  warden: string;
  nearestHostel: string;
  prioritySummary: string;
  itemNeedLabel: string;
  totalCapacity: number;
  remainingNeed: number;
  urgency: string;
  status: "OPEN" | "FULFILLED" | string;
  batchCode: string;
  lastClaimedBy?: string;
  updatedAt?: string;
}

export interface DispatchRecord {
  dispatchId: string;
  recordType: "DISPATCH" | "AUDIT" | string;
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

function assertApiUrl(): string {
  if (!API_URL) {
    throw new Error(
      "NEXT_PUBLIC_API_URL is not configured in frontend/.env.local"
    );
  }
  return API_URL;
}

export async function fetchDashboard(): Promise<{
  data: DashboardData;
  latencyMs: number;
}> {
  const base = assertApiUrl();
  const started = performance.now();
  const res = await fetch(`${base}/dashboard`, { cache: "no-store" });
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
): Promise<{ pledge: Pledge; latencyMs: number }> {
  const base = assertApiUrl();
  const started = performance.now();
  const res = await fetch(`${base}/pledges`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
  const latencyMs = Math.round(performance.now() - started);
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || `Create pledge failed (${res.status})`);
  }
  return { pledge: data.pledge as Pledge, latencyMs: data.latencyMs ?? latencyMs };
}

export async function claimBatch(
  payload: ClaimBatchPayload
): Promise<ClaimBatchResult> {
  const base = assertApiUrl();
  const started = performance.now();
  const res = await fetch(`${base}/claims`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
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

export async function performDispatchAction(
  dispatchId: string,
  action: "ADVANCE_STAGE" | "REROUTE",
  targetShelterId?: string
): Promise<{
  dispatch: DispatchRecord;
  audit: DispatchRecord;
  snsMessageId: string;
}> {
  const base = assertApiUrl();
  const res = await fetch(`${base}/dispatches/action`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ dispatchId, action, targetShelterId }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.message || `Dispatch action failed (${res.status})`);
  }
  return data;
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
