"use client";

import { useCallback, useEffect, useState } from "react";
import { TopBar } from "@/components/TopBar";
import {
  AuditVerifyResult,
  DashboardData,
  DecisionExplanation,
  fetchDashboard,
  performDispatchAction,
  verifyAuditChain,
} from "@/lib/api";

export default function LiveDispatchAuditPage() {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);
  const [selectedDispatchId, setSelectedDispatchId] = useState<string>("");
  const [acting, setActing] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [auditVerify, setAuditVerify] = useState<AuditVerifyResult | null>(
    null
  );
  const [latestDecision, setLatestDecision] =
    useState<DecisionExplanation | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadDashboard = useCallback(async (isManual = false) => {
    try {
      if (isManual) setRefreshing(true);
      const { data, latencyMs } = await fetchDashboard();
      setDashboard(data);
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
    loadDashboard(false);
  }, [loadDashboard]);

  const activeDispatch =
    dashboard?.dispatches.find((d) => d.dispatchId === selectedDispatchId) ||
    dashboard?.dispatches[0];
  const currentStage = Number(activeDispatch?.stage ?? 1);
  const displayedExplanation =
    latestDecision || activeDispatch?.decisionExplanation || null;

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
      await loadDashboard(false);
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

  return (
    <>
      <TopBar
        onRefresh={() => loadDashboard(true)}
        isRefreshing={refreshing}
        lastLatencyMs={lastLatencyMs}
      />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-xl py-xl flex flex-col gap-xl">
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

        {/* Top Section: Horizontal 4-stage logistics stepper + live controls */}
        <section className="bg-surface-elevated border border-outline rounded-md p-xl flex flex-col gap-lg">
          <header className="flex flex-wrap items-center justify-between gap-lg border-b border-outline pb-lg">
            <div className="flex flex-col gap-xs">
              <div className="flex items-center gap-sm">
                <h1 className="font-headline text-headline-lg text-on-surface">
                  Live Dispatch, Cost-Aware Optimizer &amp; Hash-Chained Audit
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
                    } • Qty: ${activeDispatch.quantity ?? 1})`
                  : "No active dispatches yet. Claim a shelter batch to create a dispatch."}
              </p>
            </div>

            <div className="flex items-center gap-md shrink-0">
              <button
                type="button"
                disabled={acting || !activeDispatch || currentStage >= 3}
                onClick={() => handleAction("ADVANCE_STAGE")}
                className="inline-flex items-center justify-center gap-xs px-md py-sm rounded bg-secondary text-on-secondary font-label text-label-md hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
              >
                <span className="material-symbols-outlined text-title-md">
                  skip_next
                </span>
                <span>{currentStage >= 3 ? "Delivered" : "Advance Stage"}</span>
              </button>
              <button
                type="button"
                disabled={acting || !activeDispatch}
                onClick={() => handleAction("REROUTE")}
                className="inline-flex items-center justify-center gap-sm px-lg py-sm rounded bg-warning-container border border-warning text-on-warning-container font-label text-label-md hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                <span className="material-symbols-outlined text-title-md">
                  alt_route
                </span>
                <span>
                  {acting
                    ? "Optimizing Route..."
                    : "Simulate Mid-Route Shelter Spike (Re-Route)"}
                </span>
              </button>
            </div>
          </header>

          {/* Horizontal 4-Stage Logistics Stepper */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-lg items-stretch">
            {[
              {
                stage: 0,
                code: "STAGE 01",
                label: "PLEDGED",
                desc: "Verified via Rekognition & Thermal Triage",
                icon: "check_circle",
              },
              {
                stage: 1,
                code: "STAGE 02",
                label: "BATCH_CLAIMED",
                desc: `TransactWrite lock won (${
                  activeDispatch?.volunteerName || "Pending"
                })`,
                icon: "lock",
              },
              {
                stage: 2,
                code: "STAGE 03",
                label: "PICKED_UP",
                desc: "Volunteer in transit to night shelter",
                icon: "local_shipping",
              },
              {
                stage: 3,
                code: "STAGE 04",
                label: "DELIVERED",
                desc: "Shelter warden handoff confirmed",
                icon: "verified",
              },
            ].map((step) => {
              const completed = currentStage > step.stage || currentStage === 3;
              const current = currentStage === step.stage && currentStage < 3;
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
                    <span className="font-mono text-mono-sm">{step.code}</span>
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
                    EXPLAINABLE OPTIMIZER DECISION
                  </span>
                  <h2 className="font-title text-title-md text-on-surface">
                    {displayedExplanation.oldShelterName} →{" "}
                    {displayedExplanation.newShelterName}
                  </h2>
                </div>
                <div className="flex items-center gap-md font-mono text-mono-sm text-on-surface-secondary">
                  <span>
                    Urgency: {displayedExplanation.oldUrgency} →{" "}
                    <strong className="text-primary">
                      {displayedExplanation.newUrgency}/100
                    </strong>
                  </span>
                  <span>Detour: +{displayedExplanation.detourKm} km</span>
                  <span>ETA Delta: +{displayedExplanation.etaDeltaMins} mins</span>
                </div>
              </div>

              <p className="font-body text-body-md text-on-surface">
                {displayedExplanation.reason}
              </p>

              {displayedExplanation.candidatesRanked &&
                displayedExplanation.candidatesRanked.length > 0 && (
                  <div className="bg-surface-elevated border border-outline rounded-sm overflow-hidden">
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
                            Deficit / Vulnerable
                          </th>
                          <th className="px-md py-xs font-label text-label-sm uppercase text-on-surface-secondary text-right">
                            Detour &amp; ETA
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-outline">
                        {displayedExplanation.candidatesRanked.map((c, idx) => (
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
                              {c.remainingNeed} kits • {c.vulnerableCount} people
                            </td>
                            <td className="px-md py-xs font-mono text-mono-sm text-on-surface-muted text-right tabular-nums">
                              +{c.detourKm} km (+{c.etaDeltaMins}m)
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
            </div>
          )}
        </section>

        {/* Bottom Section: Cryptographic Hash-Chained Audit Log Table */}
        <section className="flex flex-col gap-md">
          <div className="flex flex-wrap items-center justify-between gap-md">
            <div>
              <h2 className="font-headline text-headline-md text-on-surface">
                SHA-256 Hash-Chained Audit Ledger &amp; Amazon SNS Stream
              </h2>
              <p className="font-body text-body-sm text-on-surface-muted">
                Immutable sequential blocks in{" "}
                <span className="font-mono">WarmHands-Audit</span> linked by{" "}
                <span className="font-mono">prevHash → eventHash</span> • SNS:{" "}
                <span className="font-mono">
                  {dashboard?.snsTopicArn || "warmhands-dispatch-alerts"}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-sm">
              <span className="font-mono text-mono-sm text-on-surface-secondary tabular-nums">
                {dashboard?.auditLogs.length ?? 0} chained blocks
              </span>
              <button
                type="button"
                disabled={verifying}
                onClick={handleVerifyIntegrity}
                className="inline-flex items-center gap-xs px-md py-sm rounded bg-secondary text-on-secondary font-label text-label-md hover:opacity-90 disabled:opacity-50 transition-opacity"
              >
                <span className="material-symbols-outlined text-title-md">
                  verified_user
                </span>
                <span>
                  {verifying
                    ? "Verifying SHA-256 Chain..."
                    : "Verify Ledger Integrity"}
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
                    ? `CRYPTOGRAPHIC HASH CHAIN VALID — ${auditVerify.blocksChecked} Blocks Verified (0 Tampering)`
                    : `CHAIN BROKEN AT SEQ ${auditVerify.brokenAtSeq}`}
                </span>
              </div>
              <span className="font-mono text-mono-sm truncate max-w-[360px]">
                Head: {auditVerify.headHash}
              </span>
            </div>
          )}

          <div className="bg-surface-elevated border border-outline rounded-md overflow-hidden w-full">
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
                          log.deliveryStatus === "REROUTED_SNS"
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
      </main>
    </>
  );
}
