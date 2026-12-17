"use client";

import { useCallback, useEffect, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { TopBar } from "@/components/TopBar";
import { NextStepFooter, PageIntroBanner } from "@/components/PageHelpers";
import {
  AuditVerifyResult,
  DashboardData,
  DecisionExplanation,
  fetchDashboard,
  fetchQueueHealth,
  performDispatchAction,
  purgeDlq,
  QueueHealth,
  resetDemoState,
  triggerDlqTest,
  verifyAuditChain,
} from "@/lib/api";

function formatDelta(val: number): string {
  const rounded = Math.round(val * 10) / 10;
  return rounded >= 0 ? `+${rounded}` : `${rounded}`;
}

const FINOPS_ROWS = [
  {
    service: "Amazon API Gateway (HTTP API v2)",
    assumption: "40,000 requests (upload-url, pledges, claims, dashboard)",
    freeTier: "$0.00 (1M req/mo)",
    postFree: "$0.04",
  },
  {
    service: "AWS Lambda (API + SQS Worker)",
    assumption: "50,000 invocations @ 512-1024 MB, 120ms avg",
    freeTier: "$0.00 (1M req / 400k GB-s)",
    postFree: "$0.11",
  },
  {
    service: "Amazon S3 (ap-south-1)",
    assumption: "10,000 photos (~1.5 MB avg = 15 GB) + PUT/GET",
    freeTier: "$0.00 (5 GB) / ~$0.25",
    postFree: "$0.43",
  },
  {
    service: "Amazon Rekognition (DetectLabels)",
    assumption: "10,000 garment images @ $0.001 / image",
    freeTier: "$5.00 (5,000 free/mo) -> $5.00",
    postFree: "$10.00",
  },
  {
    service: "Amazon DynamoDB (On-Demand ACID)",
    assumption: "TransactWriteItems (2x WCU) + Reads across 4 tables",
    freeTier: "$0.00 (25 WCU/RCU eq.)",
    postFree: "$0.18",
  },
  {
    service: "Amazon SQS + DLQ & Amazon SNS",
    assumption: "30,000 SQS msgs + 20,000 SNS notifications",
    freeTier: "$0.00 (1M SQS / 1M SNS)",
    postFree: "$0.02",
  },
  {
    service: "AWS Amplify Hosting (Static Export)",
    assumption: "Static Next.js bundle (~395 KB) + 10 GB served",
    freeTier: "$0.00 (15 GB/mo)",
    postFree: "$1.50",
  },
];

export default function LiveDispatchAuditPage() {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [queueHealth, setQueueHealth] = useState<QueueHealth | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);
  const [selectedDispatchId, setSelectedDispatchId] = useState<string>("");
  const [acting, setActing] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [testingDlq, setTestingDlq] = useState(false);
  const [purgingDlq, setPurgingDlq] = useState(false);
  const [dlqNotice, setDlqNotice] = useState<string | null>(null);
  const [auditVerify, setAuditVerify] = useState<AuditVerifyResult | null>(
    null
  );
  const [latestDecision, setLatestDecision] =
    useState<DecisionExplanation | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async (isManual = false) => {
    try {
      if (isManual) setRefreshing(true);
      const [{ data, latencyMs }, qh] = await Promise.all([
        fetchDashboard(),
        fetchQueueHealth().catch(() => null),
      ]);
      setDashboard(data);
      if (qh) setQueueHealth(qh);
      setLastLatencyMs(latencyMs);
      setError(null);
      setSelectedDispatchId((prev) => {
        if (prev && data.dispatches.some((d) => d.dispatchId === prev)) {
          return prev;
        }
        return data.dispatches[0]?.dispatchId || "";
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to load dispatches"
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadAll(false);
  }, [loadAll]);

  const activeDispatch =
    dashboard?.dispatches.find((d) => d.dispatchId === selectedDispatchId) ||
    dashboard?.dispatches[0];
  const currentStage = Number(activeDispatch?.stage ?? 1);
  const displayedExplanation =
    latestDecision || activeDispatch?.decisionExplanation || null;

  const qrBaseUrl = "https://main.d3rg44erd9tgz9.amplifyapp.com";
  const handoffUrl =
    activeDispatch?.dispatchId && activeDispatch?.handoffToken
      ? `${qrBaseUrl}/handoff/?id=${encodeURIComponent(
          activeDispatch.dispatchId
        )}&token=${encodeURIComponent(activeDispatch.handoffToken)}`
      : "";
  const localHandoffPath =
    activeDispatch?.dispatchId && activeDispatch?.handoffToken
      ? `/handoff/?id=${encodeURIComponent(
          activeDispatch.dispatchId
        )}&token=${encodeURIComponent(activeDispatch.handoffToken)}`
      : "/handoff/";

  const handleResetDemo = async () => {
    setResetting(true);
    setError(null);
    setDlqNotice(null);
    setAuditVerify(null);
    setLatestDecision(null);
    try {
      await resetDemoState();
      setDlqNotice("Demo restored to clean open Hyderabad shelters & 0 DLQ items.");
      await loadAll(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed");
    } finally {
      setResetting(false);
    }
  };

  const handleAction = async (action: "ADVANCE_STAGE" | "REROUTE") => {
    if (!activeDispatch?.dispatchId) return;
    setActing(true);
    setError(null);
    try {
      const res = await performDispatchAction(
        activeDispatch.dispatchId,
        action,
        dashboard?.weather?.effectiveTempC ?? null
      );
      if (res.decisionExplanation) {
        setLatestDecision(res.decisionExplanation);
      }
      await loadAll(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Dispatch action failed");
    } finally {
      setActing(false);
    }
  };

  const handleVerifyIntegrity = async () => {
    setVerifying(true);
    setError(null);
    try {
      const res = await verifyAuditChain();
      setAuditVerify(res);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Audit chain verification failed"
      );
    } finally {
      setVerifying(false);
    }
  };

  const handleTestDlq = async () => {
    setTestingDlq(true);
    setDlqNotice(null);
    setError(null);
    try {
      const res = await triggerDlqTest();
      setDlqNotice(res.message);
      const qh = await fetchQueueHealth();
      setQueueHealth(qh);
    } catch (err) {
      setError(err instanceof Error ? err.message : "DLQ test failed");
    } finally {
      setTestingDlq(false);
    }
  };

  const handlePurgeDlq = async () => {
    setPurgingDlq(true);
    setDlqNotice(null);
    setError(null);
    try {
      const qh = await purgeDlq();
      setQueueHealth(qh);
      setDlqNotice(
        "Cleared the Failed-Alert Box (warmhands-dispatch-queue and DLQ are now at 0)."
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "DLQ purge failed");
    } finally {
      setPurgingDlq(false);
    }
  };

  return (
    <>
      <TopBar
        onRefresh={() => loadAll(true)}
        isRefreshing={refreshing}
        lastLatencyMs={lastLatencyMs}
        onReset={handleResetDemo}
        isResetting={resetting}
      />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-xl py-xl flex flex-col gap-lg">
        <PageIntroBanner
          purpose="Follow a live blanket delivery, redirect it during an emergency, verify zero tampering, or scan the QR with your phone."
          tryThis="Simulate Emergency Surge (Reroute), then scan the QR code with your camera."
        />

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

        {/* Top Section: 4-Stage Logistics Stepper + QR Handoff Side-by-Side */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-xl items-stretch">
          {/* Left 8 Cols: Active Route Stepper + Optimizer Decision */}
          <div className="lg:col-span-8 bg-surface-elevated border border-outline rounded-md p-xl flex flex-col gap-lg">
            <header className="flex flex-wrap items-center justify-between gap-md border-b border-outline pb-lg">
              <div className="flex flex-col gap-xs">
                <div className="flex flex-wrap items-center gap-sm">
                  <h1 className="font-headline text-headline-lg text-on-surface">
                    4. Live Blanket Delivery &amp; Emergency Rerouting
                  </h1>
                  {activeDispatch?.dispatchId && (
                    <select
                      aria-label="Select active dispatch"
                      value={activeDispatch.dispatchId}
                      onChange={(e) => {
                        setSelectedDispatchId(e.target.value);
                        setLatestDecision(null);
                      }}
                      className="px-sm py-xs rounded-sm bg-surface-muted border border-outline font-mono text-mono-sm text-on-surface"
                    >
                      {(dashboard?.dispatches || []).map((d) => (
                        <option key={d.dispatchId} value={d.dispatchId}>
                          {d.dispatchId} ({d.status})
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <p className="font-body text-body-md text-on-surface-secondary">
                  {activeDispatch
                    ? `Active Route: ${activeDispatch.route} (Volunteer: ${
                        activeDispatch.volunteerName || "Assigned"
                      } · Qty: ${activeDispatch.quantity ?? 1})`
                    : "No active dispatches yet. Claim a shelter batch to create a dispatch."}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-sm shrink-0">
                <button
                  type="button"
                  disabled={acting || !activeDispatch || currentStage >= 3}
                  onClick={() => handleAction("ADVANCE_STAGE")}
                  className="inline-flex items-center justify-center gap-xs px-md py-sm rounded bg-secondary text-on-secondary font-label text-label-md hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-opacity"
                >
                  <span className="material-symbols-outlined text-title-md">
                    skip_next
                  </span>
                  <span>
                    {currentStage >= 3 ? "Delivered" : "Advance Stage"}
                  </span>
                </button>
                <button
                  type="button"
                  disabled={
                    acting ||
                    !activeDispatch ||
                    activeDispatch.status === "DELIVERED" ||
                    currentStage >= 3
                  }
                  onClick={() => handleAction("REROUTE")}
                  title="Simulates a sudden influx at another shelter and picks the optimal route"
                  className="inline-flex items-center justify-center gap-xs px-md py-sm rounded bg-warning-container border border-warning text-on-warning-container font-label text-label-md hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-warning transition-opacity"
                >
                  <span className="material-symbols-outlined text-title-md">
                    alt_route
                  </span>
                  <span>
                    {acting
                      ? "Rerouting..."
                      : "Simulate Emergency Surge (Reroute)"}
                  </span>
                </button>
              </div>
            </header>

            {/* Horizontal 4-Stage Logistics Stepper */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-md items-stretch">
              {[
                {
                  stage: 0,
                  code: "STAGE 01",
                  label: "PLEDGED",
                  desc: "AI checked gear",
                  icon: "check_circle",
                },
                {
                  stage: 1,
                  code: "STAGE 02",
                  label: "BATCH_CLAIMED",
                  desc: `Locked: ${activeDispatch?.volunteerName || "Pending"}`,
                  icon: "lock",
                },
                {
                  stage: 2,
                  code: "STAGE 03",
                  label: "PICKED_UP",
                  desc: "In transit to shelter",
                  icon: "local_shipping",
                },
                {
                  stage: 3,
                  code: "STAGE 04",
                  label: "DELIVERED",
                  desc: "Warden QR confirmed",
                  icon: "verified",
                },
              ].map((step) => {
                const completed =
                  currentStage > step.stage || currentStage === 3;
                const current =
                  currentStage === step.stage && currentStage < 3;
                const boxClass = completed
                  ? "bg-success-container border-success text-on-success-container"
                  : current
                  ? "bg-warning-container border-warning text-on-warning-container"
                  : "bg-surface border-outline text-on-surface-muted";

                return (
                  <div
                    key={step.code}
                    className={`border rounded-md p-md flex flex-col gap-xs ${boxClass}`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-mono text-mono-sm">
                        {step.code}
                      </span>
                      <span className="material-symbols-outlined text-title-md">
                        {completed ? "check_circle" : step.icon}
                      </span>
                    </div>
                    <span className="font-mono text-mono-md">{step.label}</span>
                    <span className="font-body text-body-sm">{step.desc}</span>
                  </div>
                );
              })}
            </div>

            {/* Explainable Optimizer Decision Panel */}
            {displayedExplanation && (
              <div className="bg-surface border border-outline-strong rounded-md p-lg flex flex-col gap-md">
                <div className="flex flex-wrap items-center justify-between gap-md">
                  <div className="flex items-center gap-sm">
                    <span className="px-sm py-xs rounded-sm bg-warning-container text-on-warning-container font-mono text-mono-sm">
                      WHY THIS ROUTE WAS CHOSEN
                    </span>
                    <h2 className="font-title text-title-md text-on-surface">
                      {displayedExplanation.oldShelterName} &rarr;{" "}
                      {displayedExplanation.newShelterName}
                    </h2>
                  </div>
                  <div className="flex flex-wrap items-center gap-md font-mono text-mono-sm text-on-surface-secondary">
                    <span>
                      Urgency:{" "}
                      {displayedExplanation.originStatusLabel === "FULFILLED"
                        ? "FULFILLED"
                        : displayedExplanation.oldShelterPreSpikeUrgency ??
                          displayedExplanation.oldUrgency}{" "}
                      &rarr;{" "}
                      <strong className="text-primary">
                        {displayedExplanation.newShelterPostSpikeUrgency ??
                          displayedExplanation.newUrgency}
                        /100
                      </strong>{" "}
                      {displayedExplanation.originStatusLabel !== "FULFILLED" &&
                      typeof displayedExplanation.urgencyDelta === "number"
                        ? `(${formatDelta(displayedExplanation.urgencyDelta)})`
                        : ""}
                    </span>
                    <span>Detour: +{displayedExplanation.detourKm} km</span>
                    <span>
                      ETA Delta: +{displayedExplanation.etaDeltaMins} mins
                    </span>
                  </div>
                </div>

                <p className="font-body text-body-md text-on-surface">
                  {displayedExplanation.reason}
                </p>

                {displayedExplanation.candidatesRanked &&
                  displayedExplanation.candidatesRanked.length > 0 && (
                    <div className="bg-surface-elevated border border-outline rounded-sm overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead className="bg-surface-muted border-b border-outline">
                          <tr>
                            <th className="px-md py-xs font-label text-label-sm uppercase text-on-surface-secondary">
                              Rank
                            </th>
                            <th className="px-md py-xs font-label text-label-sm uppercase text-on-surface-secondary">
                              Candidate Shelter
                            </th>
                            <th className="px-md py-xs font-label text-label-sm uppercase text-on-surface-secondary">
                              Urgency Score
                            </th>
                            <th className="px-md py-xs font-label text-label-sm uppercase text-on-surface-secondary">
                              Need / Residents
                            </th>
                            <th className="px-md py-xs font-label text-label-sm uppercase text-on-surface-secondary text-right">
                              Detour &amp; ETA
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-outline">
                          {displayedExplanation.candidatesRanked.map(
                            (c, idx) => (
                              <tr
                                key={c.shelterId}
                                className={
                                  idx === 0 ? "bg-primary-container/40" : ""
                                }
                              >
                                <td className="px-md py-xs font-mono text-mono-sm text-on-surface">
                                  #{idx + 1} {idx === 0 ? "(SELECTED)" : ""}
                                </td>
                                <td className="px-md py-xs font-body text-body-sm text-on-surface">
                                  {c.name}
                                </td>
                                <td className="px-md py-xs font-mono text-mono-sm text-on-surface tabular-nums">
                                  {c.urgencyScore}/100
                                </td>
                                <td className="px-md py-xs font-mono text-mono-sm text-on-surface-secondary tabular-nums">
                                  {c.remainingNeed} kits &middot;{" "}
                                  {c.vulnerableCount} people
                                </td>
                                <td className="px-md py-xs font-mono text-mono-sm text-on-surface-muted text-right tabular-nums">
                                  +{c.detourKm} km (+{c.etaDeltaMins}m)
                                </td>
                              </tr>
                            )
                          )}
                        </tbody>
                      </table>
                    </div>
                  )}
              </div>
            )}
          </div>

          {/* Right 4 Cols: Shelter Warden QR Handoff Card */}
          <div className="lg:col-span-4 bg-surface-elevated border border-outline rounded-md p-xl flex flex-col justify-between gap-md">
            <div className="flex flex-col gap-sm">
              <div className="flex items-center justify-between gap-sm">
                <span className="px-sm py-xs rounded-sm bg-primary-container text-on-primary-container font-mono text-mono-sm">
                  HMAC-SHA256 SIGNED QR
                </span>
                <span className="font-mono text-mono-sm text-on-surface-muted">
                  EN / తెలుగు / हिन्दी
                </span>
              </div>
              <h2 className="font-title text-title-md text-on-surface">
                Shelter Warden QR Handoff
              </h2>
              <p className="font-body text-body-sm text-on-surface-secondary">
                1. Point your phone camera at this code &rarr; 2. Pick English /
                తెలుగు / हिन्दी &rarr; 3. Tap Confirm Delivery &amp; hit Refresh
                here.
              </p>
            </div>

            <div className="flex flex-col items-center justify-center bg-surface border border-outline rounded-md p-lg gap-sm">
              {handoffUrl ? (
                <QRCodeSVG
                  value={handoffUrl}
                  size={156}
                  bgColor="#FFFFFF"
                  fgColor="#0F172A"
                  level="M"
                />
              ) : (
                <div className="w-[156px] h-[156px] bg-surface-muted rounded flex items-center justify-center font-mono text-mono-sm text-on-surface-muted">
                  Select a dispatch
                </div>
              )}
              {activeDispatch && (
                <span className="font-mono text-mono-sm text-on-surface-muted text-center">
                  {activeDispatch.dispatchId} &middot;{" "}
                  {activeDispatch.shelterName}
                </span>
              )}
            </div>

            <div className="flex items-center justify-between gap-sm pt-sm border-t border-outline">
              <span className="font-mono text-mono-sm text-on-surface-muted truncate">
                Token: {activeDispatch?.handoffToken?.slice(0, 12) || "—"}...
              </span>
              <a
                href={localHandoffPath}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-xs px-md py-xs rounded bg-primary text-on-primary font-label text-label-md hover:opacity-90 shrink-0"
              >
                <span className="material-symbols-outlined text-title-md">
                  open_in_new
                </span>
                <span>Open Mobile View</span>
              </a>
            </div>
          </div>
        </section>

        {/* Async Event Pipeline (SQS + DLQ + Worker Lambda -> Amazon SNS) */}
        <section className="bg-surface-elevated border border-outline-strong rounded-md p-xl flex flex-col gap-md">
          <div className="flex flex-wrap items-center justify-between gap-md border-b border-outline pb-md">
            <div className="flex flex-col gap-xs">
              <div className="flex items-center gap-sm">
                <span className="px-sm py-xs rounded-sm bg-secondary text-on-secondary font-mono text-mono-sm">
                  SQS + DLQ SAFETY NET
                </span>
                <h2 className="font-headline text-headline-md text-on-surface">
                  Background Alert Queue (SQS + Failed-Alert Box)
                </h2>
              </div>
              <p className="font-body text-body-sm text-on-surface-secondary">
                Alerts send in the background. If an alert fails 3 times, it
                lands in the Failed-Alert Box (DLQ) so the app never crashes.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-sm shrink-0">
              <button
                type="button"
                onClick={() => loadAll(true)}
                className="px-md py-sm rounded bg-surface-elevated border border-outline text-on-surface font-label text-label-md hover:bg-surface-muted"
              >
                Refresh Queue
              </button>
              <button
                type="button"
                disabled={testingDlq}
                onClick={handleTestDlq}
                title="Simulates a failed notification to verify DLQ isolation"
                className="inline-flex items-center gap-xs px-md py-sm rounded bg-warning-container border border-warning text-on-warning-container font-label text-label-md hover:opacity-90 disabled:opacity-50"
              >
                <span className="material-symbols-outlined text-title-md">
                  bug_report
                </span>
                <span>
                  {testingDlq
                    ? "Testing Safety Net..."
                    : "Test Failed-Alert Safety Net"}
                </span>
              </button>
              <button
                type="button"
                disabled={
                  purgingDlq ||
                  ((queueHealth?.dlqMessages ?? 0) === 0 &&
                    (queueHealth?.messagesVisible ?? 0) === 0)
                }
                onClick={handlePurgeDlq}
                title="Empty the DLQ safety bin"
                className="inline-flex items-center gap-xs px-md py-sm rounded bg-surface-elevated border border-outline text-on-surface font-label text-label-md hover:bg-surface-muted disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <span className="material-symbols-outlined text-title-md">
                  delete_sweep
                </span>
                <span>
                  {purgingDlq ? "Clearing..." : "Clear Failed-Alert Box"}
                </span>
              </button>
            </div>
          </div>

          {dlqNotice && (
            <div className="bg-warning-container border border-warning rounded-sm p-md font-body text-body-sm text-on-warning-container">
              {dlqNotice}
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-5 gap-md">
            <div className="bg-surface border border-outline rounded-sm p-md">
              <span className="font-label text-label-sm uppercase text-on-surface-muted block">
                Waiting in Queue
              </span>
              <span className="font-kpi text-headline-md text-on-surface tabular-nums">
                {queueHealth?.messagesVisible ?? 0}
              </span>
            </div>
            <div className="bg-surface border border-outline rounded-sm p-md">
              <span className="font-label text-label-sm uppercase text-on-surface-muted block">
                Sending Now
              </span>
              <span className="font-kpi text-headline-md text-on-surface tabular-nums">
                {queueHealth?.messagesInFlight ?? 0}
              </span>
            </div>
            <div className="bg-surface border border-outline rounded-sm p-md">
              <span className="font-label text-label-sm uppercase text-on-surface-muted block">
                Failed-Alert Box (DLQ)
              </span>
              <span className="font-kpi text-headline-md text-on-surface tabular-nums">
                {queueHealth?.dlqMessages ?? 0}
              </span>
            </div>
            <div className="bg-surface border border-outline rounded-sm p-md">
              <span className="font-label text-label-sm uppercase text-on-surface-muted block">
                Alerts Sent
              </span>
              <span className="font-kpi text-headline-md text-on-surface tabular-nums">
                {queueHealth?.processedCount ?? 0}
              </span>
            </div>
            <div className="bg-surface border border-outline rounded-sm p-md">
              <span className="font-label text-label-sm uppercase text-on-surface-muted block">
                Latest SNS ID
              </span>
              <span className="font-mono text-mono-sm text-on-surface truncate block mt-xs">
                {queueHealth?.lastAsyncSnsMessageId || "—"}
              </span>
            </div>
          </div>
        </section>

        {/* Tamper-Proof Audit Log */}
        <section className="flex flex-col gap-md">
          <div className="flex flex-wrap items-center justify-between gap-md">
            <div>
              <h2 className="font-headline text-headline-md text-on-surface">
                Tamper-Proof Activity Ledger
              </h2>
              <p className="font-body text-body-sm text-on-surface-muted">
                Every event in <span className="font-mono">WarmHands-Audit</span>{" "}
                is linked by a SHA-256 hash chain so no record can be silently
                altered.
              </p>
            </div>
            <div className="flex items-center gap-sm">
              <span className="font-mono text-mono-sm text-on-surface-secondary tabular-nums">
                {dashboard?.auditLogs.length ?? 0} blocks
              </span>
              <button
                type="button"
                disabled={verifying}
                onClick={handleVerifyIntegrity}
                title="Recompute every SHA-256 block hash to prove zero tampering"
                className="inline-flex items-center gap-xs px-md py-sm rounded bg-secondary text-on-secondary font-label text-label-md hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-opacity"
              >
                <span className="material-symbols-outlined text-title-md">
                  verified_user
                </span>
                <span>
                  {verifying
                    ? "Checking SHA-256 Chain..."
                    : "Check Log for Tampering"}
                </span>
              </button>
            </div>
          </div>

          {auditVerify && (
            <div
              className={`rounded-md p-md border flex flex-wrap items-center justify-between gap-md ${
                auditVerify.valid
                  ? "bg-success-container border-success text-on-success-container"
                  : "bg-error-container border-error text-on-error-container"
              }`}
            >
              <div className="flex items-center gap-sm">
                <span className="material-symbols-outlined text-title-md">
                  {auditVerify.valid ? "verified" : "gpp_bad"}
                </span>
                <span className="font-mono text-mono-md font-semibold">
                  {auditVerify.valid
                    ? `ZERO TAMPERING DETECTED — ${auditVerify.blocksChecked} SHA-256 Blocks Verified`
                    : `CHAIN BROKEN AT SEQ ${auditVerify.brokenAtSeq}`}
                </span>
              </div>
              <span className="font-mono text-mono-sm truncate max-w-[360px]">
                Head: {auditVerify.headHash}
              </span>
            </div>
          )}

          <div className="bg-surface-elevated border border-outline rounded-md overflow-x-auto w-full">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-muted border-b border-outline">
                <tr>
                  <th scope="col" className="px-lg py-md">
                    <span className="font-label text-label-sm uppercase text-on-surface-secondary">
                      Seq / Time (IST)
                    </span>
                  </th>
                  <th scope="col" className="px-md py-md">
                    <span className="font-label text-label-sm uppercase text-on-surface-secondary">
                      Event Type
                    </span>
                  </th>
                  <th scope="col" className="px-md py-md">
                    <span className="font-label text-label-sm uppercase text-on-surface-secondary">
                      SHA-256 Block Hash
                    </span>
                  </th>
                  <th scope="col" className="px-md py-md">
                    <span className="font-label text-label-sm uppercase text-on-surface-secondary">
                      Route / Batch Assignment
                    </span>
                  </th>
                  <th scope="col" className="px-lg py-md text-right">
                    <span className="font-label text-label-sm uppercase text-on-surface-secondary">
                      Delivery Status
                    </span>
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline">
                {loading ? (
                  <tr>
                    <td
                      colSpan={5}
                      className="px-lg py-xl text-center font-mono text-mono-sm text-on-surface-muted"
                    >
                      Loading WarmHands-Audit hash chain...
                    </td>
                  </tr>
                ) : (
                  dashboard?.auditLogs.map((log) => {
                    const statusBadge =
                      log.deliveryStatus === "409_PREVENTED"
                        ? "bg-error-container text-on-error-container"
                        : log.deliveryStatus === "IN_TRANSIT" ||
                          log.deliveryStatus === "REROUTED_SNS" ||
                          log.deliveryStatus === "QUEUED_SQS"
                        ? "bg-warning-container text-on-warning-container"
                        : "bg-success-container text-on-success-container";
                    return (
                      <tr
                        key={log.auditId || log.dispatchId}
                        className="hover:bg-surface transition-colors duration-state-change ease-state-change"
                      >
                        <td className="px-lg py-md">
                          <div className="flex items-center gap-sm">
                            <span className="font-mono text-mono-sm px-xs py-0.5 rounded-sm bg-surface-muted border border-outline text-on-surface">
                              #{log.seq ?? "-"}
                            </span>
                            <span className="font-mono text-mono-sm text-on-surface-secondary tabular-nums">
                              {log.clockIst || log.timestamp}
                            </span>
                          </div>
                        </td>
                        <td className="px-md py-md">
                          <span className="font-mono text-mono-md text-on-surface">
                            {log.eventType}
                          </span>
                        </td>
                        <td className="px-md py-md">
                          <div className="flex flex-col">
                            <span className="font-mono text-mono-sm text-on-surface">
                              {log.eventHash
                                ? `${log.eventHash.slice(0, 16)}...`
                                : "—"}
                            </span>
                            <span className="font-mono text-[10px] text-on-surface-muted">
                              SNS: {log.snsMessageId}
                            </span>
                          </div>
                        </td>
                        <td className="px-md py-md">
                          <span className="font-body text-body-md text-on-surface">
                            {log.route}
                          </span>
                        </td>
                        <td className="px-lg py-md text-right">
                          <span
                            className={`inline-flex px-sm py-xs rounded-sm font-mono text-mono-sm ${statusBadge}`}
                          >
                            {log.deliveryStatus}
                          </span>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* Estimated Cloud Cost Panel */}
        <section className="bg-surface-elevated border border-outline rounded-md p-xl flex flex-col gap-md">
          <div className="flex flex-wrap items-center justify-between gap-md">
            <div className="flex flex-col gap-xs">
              <div className="flex items-center gap-sm">
                <h2 className="font-headline text-headline-md text-on-surface">
                  Estimated Cloud Cost (per 10,000 Donations)
                </h2>
                <span className="px-sm py-xs rounded-sm bg-surface-muted border border-outline font-mono text-mono-sm text-on-surface-secondary">
                  FinOps &middot; ap-south-1
                </span>
              </div>
              <p className="font-body text-body-sm text-on-surface-muted">
                Estimated Free-Tier vs Post-Free-Tier AWS Mumbai cost (zero
                external API fees)
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-sm font-mono text-mono-sm">
              <span className="px-sm py-xs rounded-sm bg-success-container text-on-success-container">
                Free-Tier Est: ~$5.25
              </span>
              <span className="px-sm py-xs rounded-sm bg-surface-muted border border-outline text-on-surface">
                Post-Free-Tier Est: ~$12.28 ($0.0012 / pledge)
              </span>
            </div>
          </div>

          <div className="border border-outline rounded-sm overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead className="bg-surface-muted border-b border-outline">
                <tr>
                  <th className="px-md py-sm font-label text-label-sm uppercase text-on-surface-secondary">
                    AWS Service
                  </th>
                  <th className="px-md py-sm font-label text-label-sm uppercase text-on-surface-secondary">
                    Usage Assumption (10k Pledges)
                  </th>
                  <th className="px-md py-sm font-label text-label-sm uppercase text-on-surface-secondary">
                    Estimated Free-Tier
                  </th>
                  <th className="px-md py-sm font-label text-label-sm uppercase text-on-surface-secondary text-right">
                    Estimated Post-Free-Tier
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline">
                {FINOPS_ROWS.map((row) => (
                  <tr key={row.service}>
                    <td className="px-md py-sm font-body text-body-sm text-on-surface font-medium">
                      {row.service}
                    </td>
                    <td className="px-md py-sm font-body text-body-sm text-on-surface-secondary">
                      {row.assumption}
                    </td>
                    <td className="px-md py-sm font-mono text-mono-sm text-on-success-container">
                      {row.freeTier}
                    </td>
                    <td className="px-md py-sm font-mono text-mono-sm text-on-surface text-right tabular-nums">
                      {row.postFree}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <NextStepFooter
          backHref="/"
          backLabel="← Back to Live Map"
          onResetDemo={handleResetDemo}
          isResetting={resetting}
        />
      </main>
    </>
  );
}
