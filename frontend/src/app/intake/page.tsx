"use client";

import { useCallback, useEffect, useState, ChangeEvent } from "react";
import { TopBar } from "@/components/TopBar";
import { NextStepFooter, PageIntroBanner } from "@/components/PageHelpers";
import {
  BoundingBox,
  createPledge,
  DetectedLabel,
  fetchDashboard,
  getUploadUrl,
  Pledge,
  uploadFileToS3,
} from "@/lib/api";

const PRESETS = [
  {
    id: "jacket",
    label: "Heavy Quilted Jacket",
    category: "Heavy Quilted Jacket",
    quantity: 4,
    notes: "Clean heavy quilted winter jackets, Size L, intact zippers",
  },
  {
    id: "blanket",
    label: "Thermal Wool Blanket",
    category: "Thermal Wool Blanket",
    quantity: 5,
    notes: "Thick wool blankets, clean and folded for night shelter use",
  },
  {
    id: "hoodie",
    label: "Fleece Pullover Hoodie",
    category: "Fleece Pullover Hoodie",
    quantity: 3,
    notes: "Warm fleece hoodies, medium thickness, good condition",
  },
];

export default function DonorIntakePage() {
  const [donorName, setDonorName] = useState("Aarav Sharma");
  const [hostelZone, setHostelZone] = useState("MVSR Hostel-B");
  const [itemCategory, setItemCategory] = useState("Heavy Quilted Jacket");
  const [quantity, setQuantity] = useState(4);
  const [conditionNotes, setConditionNotes] = useState(
    "Clean heavy quilted winter jackets, Size L, intact zippers"
  );

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [testingGuardrail, setTestingGuardrail] = useState(false);
  const [step1Done, setStep1Done] = useState(false);
  const [step2Done, setStep2Done] = useState(false);
  const [step3Done, setStep3Done] = useState(false);
  const [showRawJson, setShowRawJson] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [guardrailRejection, setGuardrailRejection] = useState<{
    httpStatus: number;
    code: string;
    message: string;
    detectedLabels?: DetectedLabel[];
    originalPledgeId?: string;
  } | null>(null);
  const [createdPledge, setCreatedPledge] = useState<Pledge | null>(null);
  const [boundingBoxes, setBoundingBoxes] = useState<BoundingBox[]>([]);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);

  const [syncing, setSyncing] = useState(false);
  const [syncLatencyMs, setSyncLatencyMs] = useState<number | null>(null);
  const [openShelterCount, setOpenShelterCount] = useState<number | null>(null);

  const syncTelemetry = useCallback(async (isManual = false) => {
    try {
      if (isManual) setSyncing(true);
      const { data, latencyMs: apiMs } = await fetchDashboard();
      setSyncLatencyMs(apiMs);
      setOpenShelterCount(data.summary.openSheltersCount);
    } catch {
      // Non-blocking telemetry refresh
    } finally {
      setSyncing(false);
    }
  }, []);

  useEffect(() => {
    syncTelemetry(false);
  }, [syncTelemetry]);

  const handleFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!["image/jpeg", "image/jpg", "image/png"].includes(file.type)) {
      setError("Please select a JPEG or PNG garment photo.");
      return;
    }
    setError(null);
    setGuardrailRejection(null);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
    setStep1Done(false);
    setStep2Done(false);
    setStep3Done(false);
    setCreatedPledge(null);
    setBoundingBoxes([]);
  };

  const applyPreset = (preset: (typeof PRESETS)[number]) => {
    setItemCategory(preset.category);
    setQuantity(preset.quantity);
    setConditionNotes(preset.notes);
  };

  const handleCommitPledge = async () => {
    setSubmitting(true);
    setError(null);
    setGuardrailRejection(null);
    setCreatedPledge(null);
    setBoundingBoxes([]);
    setStep1Done(false);
    setStep2Done(false);
    setStep3Done(false);

    try {
      let s3Key = "";
      if (selectedFile) {
        const contentType =
          selectedFile.type === "image/png" ? "image/png" : "image/jpeg";
        const uploadMeta = await getUploadUrl(selectedFile.name, contentType);
        await uploadFileToS3(uploadMeta.uploadUrl, selectedFile, contentType);
        s3Key = uploadMeta.s3Key;
      }
      setStep1Done(true);

      const res = await createPledge({
        donorName,
        hostelZone,
        itemCategory,
        quantity,
        conditionNotes,
        s3Key: s3Key || undefined,
      });

      setLatencyMs(res.latencyMs);

      if (!res.ok) {
        setStep2Done(true);
        setGuardrailRejection({
          httpStatus: res.httpStatus,
          code: res.error || `HTTP_${res.httpStatus}`,
          message:
            res.message || `Pledge rejected with HTTP ${res.httpStatus}`,
          detectedLabels: res.detectedLabels,
          originalPledgeId: res.originalPledgeId,
        });
        return;
      }

      setStep2Done(true);
      setStep3Done(true);
      if (res.pledge) {
        setCreatedPledge(res.pledge);
        setBoundingBoxes(res.pledge.boundingBoxes || []);
      }
      await syncTelemetry(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit pledge");
    } finally {
      setSubmitting(false);
    }
  };

  const handleTestInvalidGuardrail = async () => {
    setTestingGuardrail(true);
    setError(null);
    setGuardrailRejection(null);
    setCreatedPledge(null);
    setBoundingBoxes([]);
    setStep1Done(true);
    setStep2Done(false);
    setStep3Done(false);

    try {
      const res = await createPledge({
        donorName,
        hostelZone,
        itemCategory: "Ceramic Mug (Invalid Test)",
        quantity: 1,
        conditionNotes: "Guardrail verification sample",
        testInvalidItem: true,
      });
      setLatencyMs(res.latencyMs);
      setStep2Done(true);
      if (!res.ok) {
        setGuardrailRejection({
          httpStatus: res.httpStatus,
          code: res.error || "UNSUPPORTED_ITEM",
          message: res.message || "Non-winter item rejected by Rekognition.",
          detectedLabels: res.detectedLabels,
        });
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Guardrail verification failed"
      );
    } finally {
      setTestingGuardrail(false);
    }
  };

  const humanSummary = (() => {
    if (guardrailRejection) {
      if (guardrailRejection.code === "DUPLICATE_PHOTO") {
        return `Blocked! That exact photo was already submitted (${guardrailRejection.originalPledgeId || "earlier pledge"}).`;
      }
      const seenLabel =
        guardrailRejection.detectedLabels?.[0]?.name?.toLowerCase() ||
        "coffee cup";
      return `Blocked! The AI saw a ${seenLabel} instead of winter clothes, so nothing was saved.`;
    }
    if (createdPledge) {
      if (createdPledge.gradingSource === "text-heuristic") {
        return `Saved! Graded ${createdPledge.warmthGrade} from your notes (no photo attached) and matched to ${createdPledge.recommendedShelter}.`;
      }
      const pct = Math.round(Number(createdPledge.confidence || 0) * 100);
      return `Approved! The AI spotted ${createdPledge.itemType} (${pct}%) and matched it to ${createdPledge.recommendedShelter}.`;
    }
    return null;
  })();

  return (
    <>
      <TopBar
        onRefresh={() => syncTelemetry(true)}
        isRefreshing={syncing}
        lastLatencyMs={syncLatencyMs}
      />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-xl py-xl flex flex-col gap-lg">
        <PageIntroBanner
          purpose="Upload a winter jacket or blanket photo — AI verifies it and blocks fakes or repeats."
          tryThis="Try Fake Item (Coffee Cup) or upload your own jacket photo."
        />

        <div className="flex flex-wrap items-center justify-between gap-md">
          <div>
            <h1 className="font-headline text-headline-lg text-on-surface">
              2. Donate Winter Gear &amp; AI Photo Check
            </h1>
            <p className="font-body text-body-md text-on-surface-secondary">
              Photos are checked by Amazon Rekognition across{" "}
              {openShelterCount !== null
                ? `${openShelterCount} open Hyderabad shelters`
                : "Hyderabad shelters"}
              . Non-winter items and duplicate photos are automatically blocked.
            </p>
          </div>
          <div className="flex items-center gap-sm">
            <button
              type="button"
              disabled={testingGuardrail || submitting}
              onClick={handleTestInvalidGuardrail}
              title="Tests what happens if someone uploads a coffee cup instead of winter clothes"
              className="inline-flex items-center gap-xs px-md py-sm rounded bg-error-container border border-error text-on-error-container font-label text-label-md hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-error transition-opacity"
            >
              <span className="material-symbols-outlined text-title-md">
                gpp_maybe
              </span>
              <span>
                {testingGuardrail
                  ? "Checking Coffee Cup..."
                  : "Try Fake Item (Coffee Cup)"}
              </span>
              <span className="ml-xs px-xs py-0.5 rounded-sm bg-surface-elevated/80 font-mono text-[10px]">
                HTTP 422
              </span>
            </button>
          </div>
        </div>

        {error && (
          <div className="bg-error-container border border-error rounded-md p-md flex items-center justify-between gap-md">
            <span className="font-body text-body-sm text-on-error-container">
              {error}
            </span>
            <button
              type="button"
              onClick={() => setError(null)}
              className="font-mono text-mono-sm text-on-error-container underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {guardrailRejection && (
          <div className="bg-error-container border border-error rounded-md p-lg flex flex-col gap-sm">
            <div className="flex items-center justify-between gap-md">
              <div className="flex items-center gap-sm">
                <span className="material-symbols-outlined text-on-error-container text-title-md">
                  block
                </span>
                <span className="font-title text-title-md text-on-error-container">
                  {humanSummary}
                </span>
              </div>
              <span className="font-mono text-mono-sm text-on-error-container shrink-0">
                HTTP {guardrailRejection.httpStatus} &middot;{" "}
                {guardrailRejection.code}
              </span>
            </div>
            <p className="font-body text-body-sm text-on-error-container">
              {guardrailRejection.message}
              {guardrailRejection.originalPledgeId
                ? ` Original Pledge: ${guardrailRejection.originalPledgeId}`
                : ""}
            </p>
            {guardrailRejection.detectedLabels &&
              guardrailRejection.detectedLabels.length > 0 && (
                <div className="flex flex-wrap gap-xs pt-xs">
                  {guardrailRejection.detectedLabels.map((lbl) => (
                    <span
                      key={lbl.name}
                      className="px-sm py-xs rounded-sm bg-surface-elevated border border-error text-on-error-container font-mono text-mono-sm"
                    >
                      {lbl.name} ({lbl.confidence}%)
                    </span>
                  ))}
                </div>
              )}
          </div>
        )}

        <section className="grid grid-cols-1 lg:grid-cols-12 gap-xl items-stretch">
          {/* Left Pane: Garment Photo + SVG Bounding Box Overlay + Donor Form */}
          <div className="lg:col-span-6 bg-surface-elevated border border-outline rounded-md p-xl flex flex-col gap-lg">
            <div className="flex items-center justify-between gap-md">
              <h2 className="font-title text-title-md text-on-surface">
                1. Garment Photo &amp; Donor Details
              </h2>
              <span className="font-mono text-mono-sm text-on-surface-muted">
                SHA-256 Dedupe &middot; JPEG / PNG
              </span>
            </div>

            {/* Dropzone with SVG Bounding Box Overlay */}
            <div className="border border-dashed border-outline-strong rounded-md bg-surface p-xl flex flex-col items-center justify-center gap-md text-center">
              {previewUrl ? (
                <div className="relative inline-block max-w-[260px] rounded-md overflow-hidden border border-outline bg-code-surface">
                  <img
                    src={previewUrl}
                    alt="Selected garment preview"
                    className="w-[260px] h-[220px] object-contain block"
                  />
                  {boundingBoxes.length > 0 && (
                    <svg
                      viewBox="0 0 100 100"
                      preserveAspectRatio="none"
                      className="absolute inset-0 w-full h-full pointer-events-none"
                      aria-label="Rekognition bounding boxes"
                    >
                      {boundingBoxes.map((box, idx) => (
                        <g key={`${box.label}-${idx}`}>
                          <rect
                            x={box.left * 100}
                            y={box.top * 100}
                            width={box.width * 100}
                            height={box.height * 100}
                            fill="rgba(217, 93, 57, 0.12)"
                            stroke="#D95D39"
                            strokeWidth="1.2"
                          />
                        </g>
                      ))}
                    </svg>
                  )}
                  {boundingBoxes.map((box, idx) => (
                    <span
                      key={`badge-${box.label}-${idx}`}
                      style={{
                        left: `${Math.min(72, Math.max(2, box.left * 100))}%`,
                        top: `${Math.min(86, Math.max(2, box.top * 100))}%`,
                      }}
                      className="absolute px-1.5 py-0.5 rounded-sm bg-primary text-on-primary font-mono text-[10px] font-semibold shadow-sm pointer-events-none"
                    >
                      {box.label} {box.confidence}%
                    </span>
                  ))}
                </div>
              ) : (
                <div className="w-20 h-20 rounded-md bg-surface-muted border border-outline flex items-center justify-center">
                  <span className="material-symbols-outlined text-on-surface-secondary text-headline-lg">
                    add_a_photo
                  </span>
                </div>
              )}

              <div className="flex flex-col gap-xs">
                <p className="font-title text-title-md text-on-surface">
                  {selectedFile
                    ? selectedFile.name
                    : "No photo attached (notes-only check still works)"}
                </p>
                <p className="font-body text-body-sm text-on-surface-muted">
                  Attach a winter jacket or blanket photo for live AI bounding
                  boxes, or submit directly with notes below.
                </p>
              </div>
              <div className="flex items-center gap-sm">
                <label className="inline-flex items-center gap-xs px-md py-sm rounded bg-surface-elevated border border-outline text-on-surface font-label text-label-md hover:bg-surface-muted cursor-pointer transition-colors">
                  <span className="material-symbols-outlined text-title-md">
                    upload_file
                  </span>
                  <span>Choose Photo (JPEG / PNG)</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png"
                    onChange={handleFileChange}
                    className="sr-only"
                  />
                </label>
                {selectedFile && (
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedFile(null);
                      setPreviewUrl(null);
                      setBoundingBoxes([]);
                    }}
                    className="px-md py-sm rounded border border-outline text-on-surface-secondary font-label text-label-md hover:bg-surface-muted"
                  >
                    Clear Photo
                  </button>
                )}
              </div>
            </div>

            {/* Quick-Fill Category Presets */}
            <div className="flex flex-col gap-xs">
              <span className="font-label text-label-md text-on-surface">
                Quick-Fill Winter Gear Presets
              </span>
              <div className="grid grid-cols-3 gap-sm">
                {PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => applyPreset(preset)}
                    className={`text-left rounded-md p-sm border transition-colors ${
                      itemCategory === preset.category
                        ? "border-primary bg-surface"
                        : "border-outline bg-surface-elevated hover:border-outline-strong"
                    }`}
                  >
                    <span className="font-label text-label-sm text-on-surface block">
                      {preset.label}
                    </span>
                    <span className="font-mono text-mono-sm text-on-surface-muted">
                      Qty {preset.quantity}
                    </span>
                  </button>
                ))}
              </div>
            </div>

            {/* Donor Form Fields */}
            <div className="grid grid-cols-2 gap-md">
              <div className="flex flex-col gap-xs">
                <label
                  htmlFor="donor-name"
                  className="font-label text-label-md text-on-surface"
                >
                  Donor Name
                </label>
                <input
                  id="donor-name"
                  type="text"
                  value={donorName}
                  onChange={(e) => setDonorName(e.target.value)}
                  className="w-full rounded bg-surface-elevated border border-outline text-on-surface font-body text-body-md px-md py-sm focus:border-primary focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-xs">
                <label
                  htmlFor="hostel-zone"
                  className="font-label text-label-md text-on-surface"
                >
                  Pickup Hostel
                </label>
                <select
                  id="hostel-zone"
                  value={hostelZone}
                  onChange={(e) => setHostelZone(e.target.value)}
                  className="w-full rounded bg-surface-elevated border border-outline text-on-surface font-body text-body-md px-md py-sm focus:border-primary focus:outline-none"
                >
                  <option value="MVSR Hostel-B">
                    MVSR Hostel-B (Main Campus)
                  </option>
                  <option value="Hostel-A">Hostel-A (North Wing)</option>
                  <option value="Hostel-C">Hostel-C (PG Annex)</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-md">
              <div className="col-span-2 flex flex-col gap-xs">
                <label
                  htmlFor="item-category"
                  className="font-label text-label-md text-on-surface"
                >
                  Garment Type
                </label>
                <input
                  id="item-category"
                  type="text"
                  value={itemCategory}
                  onChange={(e) => setItemCategory(e.target.value)}
                  className="w-full rounded bg-surface-elevated border border-outline text-on-surface font-body text-body-md px-md py-sm focus:border-primary focus:outline-none"
                />
              </div>
              <div className="flex flex-col gap-xs">
                <label
                  htmlFor="item-qty"
                  className="font-label text-label-md text-on-surface"
                >
                  Quantity
                </label>
                <input
                  id="item-qty"
                  type="number"
                  min={1}
                  max={100}
                  value={quantity}
                  onChange={(e) =>
                    setQuantity(Math.max(1, Number(e.target.value) || 1))
                  }
                  className="w-full rounded bg-surface-elevated border border-outline text-on-surface font-body text-body-md px-md py-sm focus:border-primary focus:outline-none"
                />
              </div>
            </div>

            <div className="flex flex-col gap-xs">
              <label
                htmlFor="condition-notes"
                className="font-label text-label-md text-on-surface"
              >
                Condition Notes
              </label>
              <textarea
                id="condition-notes"
                rows={2}
                value={conditionNotes}
                onChange={(e) => setConditionNotes(e.target.value)}
                className="w-full rounded bg-surface-elevated border border-outline text-on-surface font-body text-body-md px-md py-sm focus:border-primary focus:outline-none"
              />
            </div>
          </div>

          {/* Right Pane: AI Inspection Result */}
          <div className="lg:col-span-6 bg-surface-elevated border border-outline rounded-md p-xl flex flex-col justify-between gap-lg">
            <div className="flex flex-col gap-lg">
              <div className="flex items-center justify-between gap-md">
                <h2 className="font-title text-title-md text-on-surface">
                  2. Live AI Verification Result
                </h2>
                <span className="font-mono text-mono-sm text-on-success-container bg-success-container px-sm py-xs rounded-sm tabular-nums">
                  {latencyMs !== null ? `Total: ${latencyMs}ms` : "Ready"}
                </span>
              </div>

              {/* Step-by-step execution pills */}
              <div className="flex flex-wrap items-center gap-sm">
                <div
                  className={`inline-flex items-center gap-xs px-md py-sm rounded-sm border font-mono text-mono-sm ${
                    step1Done
                      ? "bg-success-container text-on-success-container border-success"
                      : "bg-surface-muted text-on-surface border-outline"
                  }`}
                >
                  <span className="material-symbols-outlined text-title-md">
                    {step1Done ? "check_circle" : "cloud_upload"}
                  </span>
                  <span>
                    1.{" "}
                    {selectedFile
                      ? "S3 + SHA-256"
                      : "Text Heuristic (no photo)"}
                  </span>
                </div>
                <span className="material-symbols-outlined text-on-surface-muted text-title-md">
                  arrow_forward
                </span>
                <div
                  className={`inline-flex items-center gap-xs px-md py-sm rounded-sm border font-mono text-mono-sm ${
                    guardrailRejection
                      ? "bg-error-container text-on-error-container border-error"
                      : step2Done
                      ? "bg-success-container text-on-success-container border-success"
                      : "bg-surface-muted text-on-surface border-outline"
                  }`}
                >
                  <span className="material-symbols-outlined text-title-md">
                    {guardrailRejection
                      ? "block"
                      : step2Done
                      ? "check_circle"
                      : "visibility"}
                  </span>
                  <span>2. AI Photo Gate</span>
                </div>
                <span className="material-symbols-outlined text-on-surface-muted text-title-md">
                  arrow_forward
                </span>
                <div
                  className={`inline-flex items-center gap-xs px-md py-sm rounded-sm border font-mono text-mono-sm ${
                    step3Done
                      ? "bg-success-container text-on-success-container border-success"
                      : "bg-surface-muted text-on-surface border-outline"
                  }`}
                >
                  <span className="material-symbols-outlined text-title-md">
                    {step3Done ? "check_circle" : "schedule"}
                  </span>
                  <span>3. Saved &amp; Matched</span>
                </div>
              </div>

              {/* Bold Plain-English Summary */}
              {createdPledge && humanSummary && (
                <div className="bg-success-container border border-success rounded-md p-md flex flex-col gap-xs">
                  <div className="flex items-center justify-between gap-sm">
                    <span className="font-title text-title-md text-on-success-container">
                      {humanSummary}
                    </span>
                    <span className="font-mono text-mono-sm text-on-success-container shrink-0">
                      201 OK
                    </span>
                  </div>
                  <span className="font-mono text-mono-sm text-on-success-container">
                    ID: {createdPledge.pledgeId} &middot;{" "}
                    {createdPledge.warmthGrade}
                  </span>
                </div>
              )}

              {/* Confidence-Gated Triage Status + Detected Labels */}
              {createdPledge && (
                <div className="flex flex-wrap items-center gap-sm">
                  <span
                    className={`px-sm py-xs rounded-sm font-mono text-mono-sm ${
                      createdPledge.status === "AUTO_VERIFIED"
                        ? "bg-success-container text-on-success-container border border-success"
                        : "bg-warning-container text-on-warning-container border border-warning"
                    }`}
                  >
                    Triage Gate: {createdPledge.status} (
                    {createdPledge.gradingSource === "text-heuristic"
                      ? "Text Heuristic (no photo)"
                      : createdPledge.status === "AUTO_VERIFIED"
                      ? "Winter Label >= 80%"
                      : "Human-in-the-Loop Review"}
                    )
                  </span>
                  {boundingBoxes.length > 0 && (
                    <span className="px-sm py-xs rounded-sm bg-primary-container text-on-primary-container font-mono text-mono-sm">
                      {boundingBoxes.length} Bounding{" "}
                      {boundingBoxes.length === 1 ? "Box" : "Boxes"} Drawn
                    </span>
                  )}
                </div>
              )}

              {createdPledge?.detectedLabels &&
                createdPledge.detectedLabels.length > 0 && (
                  <div className="flex flex-col gap-xs">
                    <span className="font-label text-label-sm uppercase text-on-surface-secondary">
                      What Amazon Rekognition Detected
                    </span>
                    <div className="flex flex-wrap gap-xs">
                      {createdPledge.detectedLabels.map((lbl) => (
                        <span
                          key={lbl.name}
                          className="px-sm py-xs rounded-sm bg-primary-container text-on-primary-container font-mono text-mono-sm"
                        >
                          {lbl.name} ({lbl.confidence}%)
                        </span>
                      ))}
                    </div>
                  </div>
                )}

              {!createdPledge && !guardrailRejection && (
                <div className="bg-surface border border-outline rounded-md p-lg flex flex-col gap-xs">
                  <span className="font-title text-title-md text-on-surface">
                    Ready to verify your donation
                  </span>
                  <p className="font-body text-body-sm text-on-surface-secondary">
                    Click <strong>Donate &amp; Verify Item</strong> below to
                    grade warmth and match to the highest-priority shelter, or
                    click <strong>Try Fake Item (Coffee Cup)</strong> above to
                    watch the AI guardrail block non-winter items.
                  </p>
                </div>
              )}

              {/* Collapsible Raw Technical JSON (closed by default) */}
              <div className="flex flex-col gap-xs border-t border-outline pt-md">
                <button
                  type="button"
                  onClick={() => setShowRawJson((v) => !v)}
                  aria-expanded={showRawJson}
                  className="inline-flex items-center justify-between w-full text-left font-mono text-mono-sm text-on-surface-secondary hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm py-xs"
                >
                  <span>
                    {showRawJson ? "▼" : "▶"} View Technical JSON (API Output)
                  </span>
                  <span className="text-on-surface-muted">
                    {guardrailRejection
                      ? `HTTP ${guardrailRejection.httpStatus}`
                      : createdPledge
                      ? "HTTP 201 CREATED"
                      : "PREVIEW"}
                  </span>
                </button>
                {showRawJson && (
                  <pre className="bg-code-surface text-on-code-surface rounded-md p-lg font-mono text-mono-md overflow-x-auto leading-relaxed max-h-[300px]">
                    <code>
                      {JSON.stringify(
                        guardrailRejection
                          ? guardrailRejection
                          : createdPledge
                          ? {
                              pledgeId: createdPledge.pledgeId,
                              status: createdPledge.status,
                              hostelZone: createdPledge.hostelZone,
                              itemType: createdPledge.itemType,
                              quantity: createdPledge.quantity,
                              warmthGrade: createdPledge.warmthGrade,
                              thermalScore: createdPledge.thermalScore,
                              confidence: Number(
                                Number(createdPledge.confidence || 0).toFixed(2)
                              ),
                              confidencePct: `${Math.round(
                                Number(createdPledge.confidence || 0) * 100
                              )}%`,
                              topWinterConfidence:
                                createdPledge.topWinterConfidence,
                              boundingBoxCount: boundingBoxes.length,
                              recommendedShelter:
                                createdPledge.recommendedShelter,
                              gradingSource:
                                createdPledge.gradingSource ||
                                (createdPledge.s3Key
                                  ? "amazon-rekognition"
                                  : "text-heuristic"),
                              photoHash: createdPledge.photoHash || null,
                              s3Key: createdPledge.s3Key || null,
                            }
                          : {
                              status: "READY_TO_SUBMIT",
                              donorName,
                              hostelZone,
                              itemCategory,
                              quantity,
                              photoAttached: Boolean(selectedFile),
                            },
                        null,
                        2
                      )}
                    </code>
                  </pre>
                )}
              </div>
            </div>

            <footer className="pt-lg border-t border-outline flex items-center justify-between gap-md">
              <span className="font-mono text-mono-sm text-on-surface-muted">
                Saved to WarmHands-Pledges &middot; ap-south-1
              </span>
              <button
                type="button"
                disabled={submitting || testingGuardrail}
                onClick={handleCommitPledge}
                className="inline-flex items-center justify-center gap-sm px-lg py-sm rounded bg-primary text-on-primary font-label text-label-md hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary transition-opacity"
              >
                <span>
                  {submitting ? "Verifying..." : "Donate & Verify Item"}
                </span>
              </button>
            </footer>
          </div>
        </section>

        <NextStepFooter
          nextHref="/race-lab"
          nextLabel="Next Step: 3. Double-Claim Test →"
        />
      </main>
    </>
  );
}
