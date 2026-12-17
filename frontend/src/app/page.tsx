"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { TopBar } from "@/components/TopBar";
import {
  claimBatch,
  ClaimBatchResult,
  DashboardData,
  fetchDashboard,
  resetDemoState,
  Shelter,
} from "@/lib/api";

export default function CommandOverviewPage() {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [claimingShelterId, setClaimingShelterId] = useState<string | null>(
    null
  );
  const [claimBanner, setClaimBanner] = useState<string | null>(null);

  const [selectedRaceShelterId, setSelectedRaceShelterId] =
    useState<string>("");
  const [raceRunning, setRaceRunning] = useState(false);
  const [raceResult, setRaceResult] = useState<{
    winner: ClaimBatchResult | null;
    loser: ClaimBatchResult | null;
    rawResults: ClaimBatchResult[];
    shelterName: string;
    quantity: number;
  } | null>(null);

  const loadDashboard = useCallback(async (isManual = false) => {
    try {
      if (isManual) setRefreshing(true);
      const { data, latencyMs } = await fetchDashboard();
      setDashboard(data);
      setLastLatencyMs(latencyMs);
      setError(null);
      setSelectedRaceShelterId((prev) => {
        if (
          prev &&
          data.shelters.some(
            (s) =>
              s.shelterId === prev &&
              s.status === "OPEN" &&
              s.remainingNeed > 0
          )
        ) {
          return prev;
        }
        const firstOpen = data.shelters.find(
          (s) => s.status === "OPEN" && s.remainingNeed > 0
        );
        return firstOpen ? firstOpen.shelterId : "";
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load dashboard");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard(false);
  }, [loadDashboard]);

  const handleResetDemo = async () => {
    setResetting(true);
    setError(null);
    setClaimBanner(null);
    setRaceResult(null);
    try {
      const res = await resetDemoState();
      setClaimBanner(res.message);
      await loadDashboard(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to reset demo state");
    } finally {
      setResetting(false);
    }
  };

  const handleSingleClaim = async (shelter: Shelter) => {
    if (shelter.status !== "OPEN" || shelter.remainingNeed <= 0) return;
    setClaimingShelterId(shelter.shelterId);
    setClaimBanner(null);
    setError(null);
    try {
      const claimQty = Math.min(2, shelter.remainingNeed);
      const matchingPledge = dashboard?.pledges.find(
        (p) =>
          p.status === "PLEDGED" &&
          p.recommendedShelterId === shelter.shelterId
      );
      const res = await claimBatch({
        shelterId: shelter.shelterId,
        quantity: claimQty,
        volunteerName: "Ravi K.",
        pledgeId: matchingPledge?.pledgeId,
        requestTag: "overview-claim",
      });
      if (res.ok) {
        setClaimBanner(
          `HTTP 200 OK: Claimed ${claimQty} items for ${shelter.name} (Dispatch ${res.data.dispatch?.dispatchId}, SNS ${res.data.snsMessageId}).`
        );
      } else {
        setError(res.data.message || "Claim returned conflict (409).");
      }
      await loadDashboard(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Claim failed");
    } finally {
      setClaimingShelterId(null);
    }
  };

  const handleSimulateConcurrentClaim = async () => {
    if (!dashboard) return;
    const target = dashboard.shelters.find(
      (s) =>
        s.shelterId === selectedRaceShelterId &&
        s.status === "OPEN" &&
        s.remainingNeed > 0
    );
    if (!target) return;

    const testQty = target.remainingNeed;
    setRaceRunning(true);
    setError(null);
    setRaceResult(null);

    try {
      const [resA, resB] = await Promise.all([
        claimBatch({
          shelterId: target.shelterId,
          quantity: testQty,
          volunteerName: "Ravi K. (Thread-01)",
          requestTag: "concurrent-409-test-A",
        }),
        claimBatch({
          shelterId: target.shelterId,
          quantity: testQty,
          volunteerName: "Sneha M. (Thread-02)",
          requestTag: "concurrent-409-test-B",
        }),
      ]);

      const rawResults = [resA, resB];
      const winner = rawResults.find((r) => r.httpStatus === 200) || null;
      const loser = rawResults.find((r) => r.httpStatus === 409) || null;

      setRaceResult({
        winner,
        loser,
        rawResults,
        shelterName: target.name,
        quantity: testQty,
      });
      await loadDashboard(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Concurrent claim simulation failed"
      );
    } finally {
      setRaceRunning(false);
    }
  };

  const openShelters =
    dashboard?.shelters.filter(
      (s) => s.status === "OPEN" && s.remainingNeed > 0
    ) || [];
  const conflicts = dashboard?.summary.conflictsPrevented ?? 0;

  return (
    <>
      <TopBar
        onRefresh={() => loadDashboard(true)}
        isRefreshing={refreshing}
        lastLatencyMs={lastLatencyMs}
        onReset={handleResetDemo}
        isResetting={resetting}
      />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-xl py-xl flex flex-col gap-xl">
        {error && (
          <div className="bg-error-container border border-error rounded-md p-md flex items-center justify-between gap-md">
            <div className="flex items-center gap-sm">
              <span className="material-symbols-outlined text-on-error-container text-title-md">
                error
              </span>
              <span className="font-body text-body-sm text-on-error-container">
                {error}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setError(null)}
              className="font-mono text-mono-sm text-on-error-container underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {claimBanner && (
          <div className="bg-success-container border border-success rounded-md p-md flex items-center justify-between gap-md">
            <div className="flex items-center gap-sm">
              <span className="material-symbols-outlined text-on-success-container text-title-md">
                verified
              </span>
              <span className="font-body text-body-sm text-on-success-container">
                {claimBanner}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setClaimBanner(null)}
              className="font-mono text-mono-sm text-on-success-container underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Top KPI Strip */}
        <section
          aria-label="Operational KPIs"
          className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-lg items-stretch"
        >
          <article className="bg-surface-elevated border border-outline rounded-md p-lg flex flex-col gap-xs h-full">
            <header className="flex items-center justify-between gap-sm">
              <h2 className="font-label text-label-md text-on-surface-secondary">
                Active Hostel Pledges
              </h2>
              <span className="font-mono text-mono-sm text-on-surface-muted">
                SYNCED
              </span>
            </header>
            <p className="font-kpi text-kpi-value text-on-surface tabular-nums">
              {loading
                ? "..."
                : `${dashboard?.summary.totalPledgedItems ?? 0} items`}
            </p>
            <p className="font-body text-body-sm text-on-surface-muted">
              {dashboard?.summary.pledgesCount ?? 0} Rekognition-graded pledges
            </p>
          </article>

          <article className="bg-surface-elevated border border-outline rounded-md p-lg flex flex-col gap-xs h-full">
            <header className="flex items-center justify-between gap-sm">
              <h2 className="font-label text-label-md text-on-surface-secondary">
                Urgent Shelter Deficit
              </h2>
              <span className="px-sm py-xs rounded-sm bg-warning-container text-on-warning-container font-mono text-mono-sm">
                URGENT
              </span>
            </header>
            <p className="font-kpi text-kpi-value text-on-surface tabular-nums">
              {loading
                ? "..."
                : `${dashboard?.summary.totalRemainingNeed ?? 0} items`}
            </p>
            <p className="font-body text-body-sm text-on-surface-muted">
              Across {dashboard?.summary.openSheltersCount ?? 0} open Hyderabad night shelters
            </p>
          </article>

          <article className="bg-surface-elevated border border-outline rounded-md p-lg flex flex-col gap-xs h-full">
            <header className="flex items-center justify-between gap-sm">
              <h2 className="font-label text-label-md text-on-surface-secondary">
                Atomic Lock Integrity
              </h2>
              <span className="px-sm py-xs rounded-sm bg-success-container text-on-success-container font-mono text-mono-sm">
                VERIFIED
              </span>
            </header>
            <p className="font-kpi text-kpi-value text-on-surface tabular-nums">
              100%
            </p>
            <p className="font-body text-body-sm text-on-surface-muted">
              {conflicts}{" "}
              {conflicts === 1 ? "double-claim" : "double-claims"} rejected (409)
            </p>
          </article>

          <article className="bg-surface-elevated border border-outline rounded-md p-lg flex flex-col gap-xs h-full">
            <header className="flex items-center justify-between gap-sm">
              <h2 className="font-label text-label-md text-on-surface-secondary">
                Live API Gateway Latency
              </h2>
              <span className="font-mono text-mono-sm text-on-surface-muted">
                ap-south-1
              </span>
            </header>
            <p className="font-kpi text-kpi-value text-on-surface tabular-nums">
              {lastLatencyMs !== null ? `${lastLatencyMs}ms` : "..."}
            </p>
            <p className="font-body text-body-sm text-on-surface-muted">
              {dashboard?.summary.dispatchesCount ?? 0} SNS dispatches recorded
            </p>
          </article>
        </section>

        {/* Split Operational Console: 60% Left / 40% Right */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-xl items-start">
          {/* Left Column (7 cols): Live Hostel Inventory + Latest Live Events */}
          <div className="lg:col-span-7 flex flex-col gap-xl">
            <div className="flex flex-col gap-md">
              <div className="flex items-center justify-between gap-md">
                <div>
                  <h1 className="font-headline text-headline-md text-on-surface">
                    Live Hostel Inventory
                  </h1>
                  <p className="font-body text-body-sm text-on-surface-muted">
                    Amazon Rekognition verified winter pledges queued for dispatch
                  </p>
                </div>
                <div className="flex items-center gap-sm">
                  <span className="font-mono text-mono-sm text-on-surface-secondary tabular-nums">
                    {dashboard?.pledges.length ?? 0} rows live
                  </span>
                  <Link
                    href="/intake"
                    className="px-md py-xs rounded bg-surface-elevated border border-outline text-on-surface font-label text-label-md hover:bg-surface-muted transition-colors"
                  >
                    + Log Pledge
                  </Link>
                </div>
              </div>

              <div className="bg-surface-elevated border border-outline rounded-md overflow-hidden w-full">
                <table className="w-full text-left border-collapse">
                  <thead className="bg-surface-muted border-b border-outline">
                    <tr>
                      <th scope="col" className="px-lg py-md">
                        <span className="font-label text-label-sm uppercase text-on-surface-secondary">
                          Pledge
                        </span>
                      </th>
                      <th scope="col" className="px-md py-md">
                        <span className="font-label text-label-sm uppercase text-on-surface-secondary">
                          Hostel Zone
                        </span>
                      </th>
                      <th scope="col" className="px-md py-md">
                        <span className="font-label text-label-sm uppercase text-on-surface-secondary">
                          Rekognition &amp; Grade
                        </span>
                      </th>
                      <th scope="col" className="px-md py-md">
                        <span className="font-label text-label-sm uppercase text-on-surface-secondary">
                          Confidence
                        </span>
                      </th>
                      <th scope="col" className="px-lg py-md text-right">
                        <span className="font-label text-label-sm uppercase text-on-surface-secondary">
                          Status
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
                          Querying WarmHands-Pledges in ap-south-1...
                        </td>
                      </tr>
                    ) : dashboard?.pledges.length === 0 ? (
                      <tr>
                        <td
                          colSpan={5}
                          className="px-lg py-xl text-center font-body text-body-sm text-on-surface-muted"
                        >
                          No pledges found. Submit a garment pledge in Donor Pledge Portal.
                        </td>
                      </tr>
                    ) : (
                      dashboard?.pledges.map((pledge) => {
                        const statusClass =
                          pledge.status === "DELIVERED"
                            ? "bg-success-container text-on-success-container"
                            : pledge.status === "CLAIMED"
                            ? "bg-warning-container text-on-warning-container"
                            : "bg-primary-container text-on-primary-container";
                        const pct = Math.round(
                          Number(pledge.confidence || 0) * 100
                        );
                        return (
                          <tr
                            key={pledge.pledgeId}
                            className="hover:bg-surface transition-colors duration-state-change ease-state-change"
                          >
                            <td className="px-lg py-md">
                              <div className="flex items-center gap-md">
                                {pledge.imageUrl ? (
                                  <img
                                    src={pledge.imageUrl}
                                    alt={pledge.itemType}
                                    className="w-11 h-11 rounded object-cover border border-outline shrink-0"
                                  />
                                ) : (
                                  <div className="w-11 h-11 rounded bg-surface-muted border border-outline flex items-center justify-center shrink-0">
                                    <span className="material-symbols-outlined text-on-surface-secondary text-title-md">
                                      checkroom
                                    </span>
                                  </div>
                                )}
                                <div className="flex flex-col">
                                  <span className="font-mono text-mono-md text-on-surface tabular-nums">
                                    {pledge.pledgeId}
                                  </span>
                                  <span className="font-mono text-mono-sm text-on-surface-muted">
                                    Qty: {pledge.quantity}
                                  </span>
                                </div>
                              </div>
                            </td>
                            <td className="px-md py-md">
                              <div className="flex flex-col">
                                <span className="font-body text-body-md text-on-surface">
                                  {pledge.hostelZone}
                                </span>
                                <span className="font-mono text-mono-sm text-on-surface-muted">
                                  → {pledge.recommendedShelter}
                                </span>
                              </div>
                            </td>
                            <td className="px-md py-md">
                              <div className="flex flex-col gap-xs">
                                <span className="font-body text-body-md text-on-surface">
                                  {pledge.itemType}
                                </span>
                                <span className="font-mono text-mono-sm text-on-surface-muted">
                                  {pledge.warmthGrade} • Thermal{" "}
                                  {pledge.thermalRating}
                                </span>
                              </div>
                            </td>
                            <td className="px-md py-md">
                              <span className="inline-flex px-sm py-xs rounded-sm bg-surface-muted text-on-surface font-mono text-mono-sm tabular-nums">
                                {pct}% Match
                              </span>
                            </td>
                            <td className="px-lg py-md text-right">
                              <span
                                className={`inline-flex px-sm py-xs rounded-sm font-mono text-mono-sm ${statusClass}`}
                              >
                                {pledge.status}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Compact Latest Live SNS & Rekognition Events Panel */}
            <div className="flex flex-col gap-md">
              <div className="flex items-center justify-between gap-md">
                <div>
                  <h2 className="font-headline text-headline-md text-on-surface">
                    Latest Live SNS &amp; Rekognition Events
                  </h2>
                  <p className="font-body text-body-sm text-on-surface-muted">
                    Recent immutable events from WarmHands-Dispatches
                  </p>
                </div>
                <Link
                  href="/dispatch"
                  className="font-mono text-mono-sm text-primary hover:underline"
                >
                  View Full Audit Log →
                </Link>
              </div>

              <div className="bg-surface-elevated border border-outline rounded-md divide-y divide-outline">
                {loading ? (
                  <div className="p-lg font-mono text-mono-sm text-on-surface-muted">
                    Loading recent AWS event stream...
                  </div>
                ) : (dashboard?.auditLogs.length ?? 0) === 0 ? (
                  <div className="p-lg font-body text-body-sm text-on-surface-muted">
                    No events recorded yet.
                  </div>
                ) : (
                  dashboard?.auditLogs.slice(0, 5).map((log) => {
                    const badgeClass =
                      log.deliveryStatus === "409_PREVENTED"
                        ? "bg-error-container text-on-error-container"
                        : log.deliveryStatus === "IN_TRANSIT" ||
                          log.deliveryStatus === "REROUTED_SNS"
                        ? "bg-warning-container text-on-warning-container"
                        : "bg-success-container text-on-success-container";
                    return (
                      <div
                        key={log.dispatchId}
                        className="px-lg py-md flex items-center justify-between gap-md hover:bg-surface transition-colors"
                      >
                        <div className="flex flex-col gap-xs min-w-0">
                          <div className="flex items-center gap-sm">
                            <span className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
                              {log.clockIst || log.timestamp}
                            </span>
                            <span className="font-mono text-mono-md text-on-surface">
                              {log.eventType}
                            </span>
                          </div>
                          <span className="font-body text-body-sm text-on-surface-secondary truncate">
                            {log.route} • SNS:{" "}
                            <span className="font-mono text-mono-sm">
                              {log.snsMessageId}
                            </span>
                          </span>
                        </div>
                        <span
                          className={`inline-flex px-sm py-xs rounded-sm font-mono text-mono-sm shrink-0 ${badgeClass}`}
                        >
                          {log.deliveryStatus}
                        </span>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* Right Column (5 cols): Shelter Demand & Triage Feed */}
          <div className="lg:col-span-5 flex flex-col gap-md">
            <div className="flex items-center justify-between gap-md">
              <div>
                <h2 className="font-headline text-headline-md text-on-surface">
                  Shelter Demand &amp; Triage Feed
                </h2>
                <p className="font-body text-body-sm text-on-surface-muted">
                  Real-time capacity deficits across 5 Hyderabad shelters
                </p>
              </div>
              <span className="font-mono text-mono-sm text-on-surface-secondary">
                11°C Tonight
              </span>
            </div>

            {/* Concurrent Claim (409 Test) Inline Control Panel */}
            <div className="bg-surface-elevated border border-outline-strong rounded-md p-md flex flex-col gap-md">
              <div className="flex items-center justify-between gap-sm">
                <div className="flex flex-col">
                  <span className="font-mono text-mono-sm text-on-primary-container bg-primary-container px-sm py-xs rounded-sm w-fit">
                    ATOMIC LOCK VERIFICATION
                  </span>
                  <span className="font-body text-body-sm text-on-surface-secondary mt-xs">
                    Fires 2 simultaneous POST /claims requests (Promise.all) for full remaining batch
                  </span>
                </div>
              </div>

              {openShelters.length === 0 && !loading ? (
                <div className="bg-warning-container border border-warning rounded-sm p-sm flex items-center justify-between gap-sm">
                  <span className="font-body text-body-sm text-on-warning-container">
                    All shelters are FULFILLED. Click{" "}
                    <strong>Reset Demo State</strong> above to restore open batches.
                  </span>
                </div>
              ) : null}

              <div className="flex items-center gap-sm">
                <select
                  aria-label="Target shelter batch for concurrent 409 test"
                  value={selectedRaceShelterId}
                  onChange={(e) => setSelectedRaceShelterId(e.target.value)}
                  disabled={openShelters.length === 0}
                  className="flex-1 rounded bg-surface border border-outline text-on-surface font-body text-body-sm px-md py-sm focus:border-primary focus:outline-none disabled:opacity-50"
                >
                  {openShelters.length === 0 ? (
                    <option value="">No OPEN batches remaining</option>
                  ) : (
                    openShelters.map((s) => (
                      <option key={s.shelterId} value={s.shelterId}>
                        {s.batchCode} • {s.name} ({s.remainingNeed} left)
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  onClick={handleSimulateConcurrentClaim}
                  disabled={
                    raceRunning ||
                    openShelters.length === 0 ||
                    !selectedRaceShelterId
                  }
                  className="inline-flex items-center justify-center gap-xs px-md py-sm rounded bg-primary text-on-primary font-label text-label-md hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity shrink-0"
                >
                  <span className="material-symbols-outlined text-title-md">
                    bolt
                  </span>
                  <span>
                    {raceRunning
                      ? "Firing Promise.all..."
                      : "Simulate Concurrent Claim (409 Test)"}
                  </span>
                </button>
              </div>

              {raceResult && (
                <div className="grid grid-cols-1 gap-sm pt-xs border-t border-outline">
                  {raceResult.winner && (
                    <div className="px-md py-sm rounded-sm bg-success-container border border-success text-on-success-container flex flex-col gap-xs">
                      <div className="flex items-center justify-between font-mono text-mono-sm">
                        <span>
                          HTTP {raceResult.winner.httpStatus} DISPATCH CONFIRMED
                        </span>
                        <span>{raceResult.winner.latencyMs}ms</span>
                      </div>
                      <span className="font-body text-body-sm">
                        Winner: {raceResult.winner.data.dispatch?.volunteerName}{" "}
                        • Claimed {raceResult.quantity} items for{" "}
                        {raceResult.shelterName} (Status:{" "}
                        {raceResult.winner.data.shelter?.status} • SNS{" "}
                        {raceResult.winner.data.snsMessageId})
                      </span>
                    </div>
                  )}

                  {raceResult.loser && (
                    <div className="px-md py-sm rounded-sm bg-error-container border border-error text-on-error-container flex flex-col gap-xs">
                      <div className="flex items-center justify-between font-mono text-mono-sm">
                        <span>
                          HTTP {raceResult.loser.httpStatus} CONFLICT REJECTED
                        </span>
                        <span>{raceResult.loser.latencyMs}ms</span>
                      </div>
                      <span className="font-body text-body-sm">
                        {raceResult.loser.data.message}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* 5 Hyderabad Night Shelter Cards */}
            <div className="flex flex-col gap-md">
              {loading ? (
                <div className="bg-surface-elevated border border-outline rounded-md p-lg font-mono text-mono-sm text-on-surface-muted">
                  Loading Hyderabad shelters...
                </div>
              ) : (
                dashboard?.shelters.map((shelter) => {
                  const fulfilled = Math.max(
                    0,
                    shelter.totalCapacity - shelter.remainingNeed
                  );
                  const pct =
                    shelter.totalCapacity > 0
                      ? Math.round((fulfilled / shelter.totalCapacity) * 100)
                      : 100;
                  const isFulfilled =
                    shelter.status === "FULFILLED" || shelter.remainingNeed <= 0;

                  return (
                    <article
                      key={shelter.shelterId}
                      className="bg-surface-elevated border border-outline rounded-md p-lg flex flex-col gap-md"
                    >
                      <header className="flex items-start justify-between gap-sm">
                        <div>
                          <h3 className="font-title text-title-md text-on-surface">
                            {shelter.name} ({shelter.distanceKm} km)
                          </h3>
                          <p className="font-mono text-mono-sm text-on-surface-muted">
                            Zone: {shelter.zone} • Warden: {shelter.warden} •{" "}
                            {shelter.batchCode}
                          </p>
                        </div>
                        <span
                          className={`px-sm py-xs rounded-sm font-mono text-mono-sm shrink-0 ${
                            isFulfilled
                              ? "bg-success-container text-on-success-container"
                              : "bg-warning-container text-on-warning-container"
                          }`}
                        >
                          {isFulfilled
                            ? "FULFILLED"
                            : `${shelter.remainingNeed} DEFICIT`}
                        </span>
                      </header>

                      <div className="flex flex-col gap-sm">
                        <div className="flex flex-col gap-xs">
                          <div className="flex items-center justify-between">
                            <span className="font-body text-body-sm text-on-surface-secondary">
                              {shelter.itemNeedLabel}
                            </span>
                            <span className="font-mono text-mono-sm text-on-surface tabular-nums">
                              {fulfilled} / {shelter.totalCapacity} fulfilled
                            </span>
                          </div>
                          <div className="w-full h-2 bg-surface-muted rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full transition-all duration-panel-enter ${
                                isFulfilled ? "bg-success" : "bg-warning"
                              }`}
                              style={{ width: `${pct}%` }}
                            />
                          </div>
                        </div>
                        <p className="font-body text-body-sm text-on-surface-muted">
                          Priority: {shelter.prioritySummary}
                        </p>
                      </div>

                      <footer className="pt-md border-t border-outline flex items-center justify-between gap-sm">
                        <span className="font-mono text-mono-sm text-on-surface-muted">
                          Nearest: {shelter.nearestHostel}
                        </span>
                        <button
                          type="button"
                          disabled={
                            isFulfilled ||
                            claimingShelterId === shelter.shelterId
                          }
                          onClick={() => handleSingleClaim(shelter)}
                          className="inline-flex items-center justify-center gap-xs px-md py-sm rounded bg-primary text-on-primary font-label text-label-md hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
                        >
                          <span>
                            {isFulfilled
                              ? "Batch Fulfilled"
                              : claimingShelterId === shelter.shelterId
                              ? "Claiming..."
                              : `Claim ${Math.min(2, shelter.remainingNeed)} Items`}
                          </span>
                        </button>
                      </footer>
                    </article>
                  );
                })
              )}
            </div>
          </div>
        </section>
      </main>
    </>
  );
}
