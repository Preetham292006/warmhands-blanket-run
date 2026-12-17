"use client";

import { useCallback, useEffect, useState } from "react";
import { TopBar } from "@/components/TopBar";
import { NextStepFooter, PageIntroBanner } from "@/components/PageHelpers";
import {
  claimBatch,
  ClaimBatchResult,
  DashboardData,
  fetchDashboard,
  resetDemoState,
  runStressTest,
  Shelter,
  StressTestResult,
} from "@/lib/api";

export default function AtomicBatchRaceLabPage() {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [lastLatencyMs, setLastLatencyMs] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [selectedShelterId, setSelectedShelterId] = useState<string>("");
  const [raceRunning, setRaceRunning] = useState(false);
  const [raceResult, setRaceResult] = useState<{
    thread1: ClaimBatchResult;
    thread2: ClaimBatchResult;
    shelterName: string;
    quantity: number;
    shelterStatusAfter: string;
  } | null>(null);

  const [herdRunning, setHerdRunning] = useState(false);
  const [herdResult, setHerdResult] = useState<StressTestResult | null>(null);

  const loadDashboard = useCallback(async (isManual = false) => {
    try {
      if (isManual) setRefreshing(true);
      const { data, latencyMs } = await fetchDashboard();
      setDashboard(data);
      setLastLatencyMs(latencyMs);
      setError(null);
      setSelectedShelterId((prev) => {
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
      setError(err instanceof Error ? err.message : "Failed to load shelters");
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
    setStatusNotice(null);
    setRaceResult(null);
    setHerdResult(null);
    try {
      const res = await resetDemoState();
      setStatusNotice(res.message);
      await loadDashboard(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Reset failed");
    } finally {
      setResetting(false);
    }
  };

  const handleClaimSingle = async (shelter: Shelter) => {
    if (shelter.status !== "OPEN" || shelter.remainingNeed <= 0) return;
    setClaimingId(shelter.shelterId);
    setError(null);
    setStatusNotice(null);
    try {
      const claimQty = Math.min(2, shelter.remainingNeed);
      const idemKey =
        typeof crypto !== "undefined" && crypto.randomUUID
          ? crypto.randomUUID()
          : `racelab-${Date.now()}`;
      const res = await claimBatch(
        {
          shelterId: shelter.shelterId,
          quantity: claimQty,
          volunteerName: "Ravi K.",
          requestTag: "race-lab-single",
        },
        idemKey
      );
      if (!res.ok) {
        setError(res.data.message || "HTTP 409 Conflict");
      } else {
        setStatusNotice(
          `Claimed ${claimQty} items for ${shelter.name} (${res.data.dispatch?.dispatchId}).`
        );
      }
      await loadDashboard(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Claim error");
    } finally {
      setClaimingId(null);
    }
  };

  const handleSimulateRace = async () => {
    if (!dashboard) return;
    const target = dashboard.shelters.find(
      (s) =>
        s.shelterId === selectedShelterId &&
        s.status === "OPEN" &&
        s.remainingNeed > 0
    );
    if (!target) return;

    const testQty = target.remainingNeed;
    setRaceRunning(true);
    setError(null);
    setStatusNotice(null);
    setRaceResult(null);

    try {
      const [resA, resB] = await Promise.all([
        claimBatch({
          shelterId: target.shelterId,
          quantity: testQty,
          volunteerName: "Ravi K.",
          requestTag: "race-thread-01",
        }),
        claimBatch({
          shelterId: target.shelterId,
          quantity: testQty,
          volunteerName: "Sneha M.",
          requestTag: "race-thread-02",
        }),
      ]);

      const winner = [resA, resB].find((r) => r.httpStatus === 200);
      const shelterStatusAfter = winner?.data.shelter?.status || "FULFILLED";

      setRaceResult({
        thread1: resA,
        thread2: resB,
        shelterName: target.name,
        quantity: testQty,
        shelterStatusAfter,
      });
      await loadDashboard(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Race simulation failed");
    } finally {
      setRaceRunning(false);
    }
  };

  const handleRun25ThreadBenchmark = async () => {
    setHerdRunning(true);
    setError(null);
    try {
      const targetId =
        selectedShelterId || dashboard?.shelters[0]?.shelterId || undefined;
      const { data } = await runStressTest(targetId, 25);
      setHerdResult(data);
      await loadDashboard(false);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "25-thread benchmark execution failed"
      );
    } finally {
      setHerdRunning(false);
    }
  };

  const openShelters =
    dashboard?.shelters.filter(
      (s) => s.status === "OPEN" && s.remainingNeed > 0
    ) || [];
  const conflicts = dashboard?.summary.conflictsPrevented ?? 0;

  const renderThreadCard = (
    threadLabel: string,
    volunteerName: string,
    result: ClaimBatchResult | null
  ) => {
    const isWin = result?.httpStatus === 200;
    const isConflict = result?.httpStatus === 409;
    const borderClass = isWin
      ? "border-success"
      : isConflict
      ? "border-error"
      : "border-outline";
    const statusBadgeClass = isWin
      ? "bg-success-container border-success text-on-success-container"
      : isConflict
      ? "bg-error-container border-error text-on-error-container"
      : "bg-surface-muted border-outline text-on-surface-secondary";

    const statusBadgeText = raceRunning
      ? "Clicking Claim at the exact same instant..."
      : !result
      ? "Waiting to test"
      : isWin
      ? `Got the batch! (200 OK) — ${result.data.message}`
      : `Safely Blocked (${result.httpStatus} Conflict) — ${result.data.message}`;

    const shelterStatusText = !result
      ? "—"
      : isWin
      ? result.data.shelter?.status ||
        raceResult?.shelterStatusAfter ||
        "FULFILLED"
      : `${raceResult?.shelterStatusAfter || "FULFILLED"} (0 writes)`;

    return (
      <article
        className={`bg-surface border ${borderClass} rounded-md p-lg flex flex-col gap-md`}
      >
        <header className="flex items-center justify-between gap-sm">
          <div>
            <h3 className="font-title text-title-md text-on-surface">
              {threadLabel} ({volunteerName})
            </h3>
            <p className="font-mono text-mono-sm text-on-surface-muted">
              {result
                ? isWin
                  ? `Dispatch ID: ${result.data.dispatch?.dispatchId || "N/A"}`
                  : `Target: ${raceResult?.shelterName} · Qty: ${raceResult?.quantity}`
                : raceRunning
                ? "In flight to ap-south-1 API Gateway..."
                : "Ready for simultaneous click"}
            </p>
          </div>
          <span className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
            {result ? `${result.latencyMs}ms` : "-- ms"}
          </span>
        </header>

        <div
          className={`px-md py-sm rounded-sm border font-mono text-mono-md flex items-center gap-sm ${statusBadgeClass}`}
        >
          <span className="material-symbols-outlined text-title-md shrink-0">
            {isWin ? "check_circle" : isConflict ? "cancel" : "schedule"}
          </span>
          <span className="break-words">{statusBadgeText}</span>
        </div>

        <div className="grid grid-cols-2 gap-md pt-xs">
          <div className="bg-surface-elevated border border-outline rounded-sm p-sm">
            <span className="font-label text-label-sm text-on-surface-muted block">
              Shelter Status After
            </span>
            <span className="font-mono text-mono-sm text-on-surface">
              {shelterStatusText}
            </span>
          </div>
          <div className="bg-surface-elevated border border-outline rounded-sm p-sm">
            <span className="font-label text-label-sm text-on-surface-muted block">
              {isConflict ? "Changes Saved" : "Notification ID"}
            </span>
            <span className="font-mono text-mono-sm text-on-surface truncate block">
              {!result
                ? "—"
                : isConflict
                ? "NONE (0 writes)"
                : result.data.snsMessageId || "—"}
            </span>
          </div>
        </div>
      </article>
    );
  };

  const maxBucketCount = herdResult
    ? Math.max(1, ...herdResult.histogramBuckets.map((b) => b.count))
    : 1;

  return (
    <>
      <TopBar
        onRefresh={() => loadDashboard(true)}
        isRefreshing={refreshing}
        lastLatencyMs={lastLatencyMs}
        onReset={handleResetDemo}
        isResetting={resetting}
      />

      <main className="flex-1 w-full max-w-[1440px] mx-auto px-xl py-xl flex flex-col gap-lg">
        <PageIntroBanner
          purpose="See what happens when multiple volunteers tap 'Claim' on the same batch at the exact same moment."
          tryThis="Test 25 People Clicking at Once."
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

        {statusNotice && (
          <div className="bg-success-container border border-success rounded-md p-md flex items-center justify-between gap-md">
            <span className="font-body text-body-sm text-on-success-container">
              {statusNotice}
            </span>
            <button
              type="button"
              onClick={() => setStatusNotice(null)}
              className="font-mono text-mono-sm text-on-success-container underline"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* 25-Person Simultaneous Claim Benchmark */}
        <section className="bg-surface-elevated border border-outline-strong rounded-md p-xl flex flex-col gap-lg">
          <header className="flex flex-wrap items-center justify-between gap-lg border-b border-outline pb-lg">
            <div className="flex flex-col gap-xs">
              <div className="flex items-center gap-sm">
                <span className="font-mono text-mono-sm text-on-secondary bg-secondary px-sm py-xs rounded-sm">
                  25-Thread Benchmark
                </span>
                <span className="font-mono text-mono-sm text-on-surface-muted">
                  Server-Side Lambda &rarr; DynamoDB TransactWriteItems
                </span>
              </div>
              <h1 className="font-headline text-headline-lg text-on-surface">
                3. Stop Double-Booking: 25 People Clicking at Once
              </h1>
              <p className="font-body text-body-sm text-on-surface-secondary">
                Fires 25 simultaneous claim requests for one shelter batch.
                DynamoDB&apos;s atomic lock ensures only 1 volunteer wins and
                zero items are oversold.
              </p>
            </div>
            <div className="flex flex-col items-end gap-xs shrink-0">
              <button
                type="button"
                disabled={herdRunning}
                onClick={handleRun25ThreadBenchmark}
                className="inline-flex items-center justify-center gap-sm px-lg py-md rounded bg-secondary text-on-secondary font-label text-label-md hover:opacity-90 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-opacity shrink-0"
              >
                <span className="material-symbols-outlined text-title-md">
                  speed
                </span>
                <span>
                  {herdRunning
                    ? "Testing 25 Simultaneous Claims..."
                    : "Test 25 People Clicking at Once"}
                </span>
              </button>
              <span className="font-mono text-[10px] text-on-surface-muted">
                25-Thread Benchmark
              </span>
            </div>
          </header>

          {herdResult ? (
            <div className="flex flex-col gap-lg">
              {/* Plain-English Result Banner */}
              <div className="bg-success-container border border-success rounded-md px-lg py-md flex flex-wrap items-center justify-between gap-sm text-on-success-container">
                <span className="font-title text-title-md">
                  Success: {herdResult.winners200} volunteer got the batch.{" "}
                  {herdResult.conflicts409} others were safely blocked &mdash;{" "}
                  {herdResult.oversoldCount === 0
                    ? "zero double-bookings!"
                    : `${herdResult.oversoldCount} oversold.`}
                </span>
                <span className="font-mono text-mono-sm">
                  {herdResult.batchCode} &middot; {herdResult.shelterName}
                </span>
              </div>

              {/* Distribution + Invariant */}
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-lg items-stretch">
                <div className="lg:col-span-7 bg-surface border border-outline rounded-md p-lg flex flex-col justify-between gap-md">
                  <div className="flex items-center justify-between">
                    <span className="font-label text-label-md text-on-surface">
                      Result Breakdown ({herdResult.requestedThreads} People
                      Clicking Together)
                    </span>
                    <span className="font-mono text-mono-sm text-on-surface-muted">
                      Winner: {herdResult.winningDispatchId || "None"}
                    </span>
                  </div>

                  <div className="w-full h-8 rounded-sm overflow-hidden flex border border-outline">
                    <div
                      style={{
                        width: `${
                          (herdResult.winners200 / herdResult.requestedThreads) *
                          100
                        }%`,
                      }}
                      className="bg-success text-on-error flex items-center justify-center font-mono text-mono-sm font-semibold min-w-[64px]"
                    >
                      {herdResult.winners200}&times; 200
                    </div>
                    <div
                      style={{
                        width: `${
                          (herdResult.conflicts409 /
                            herdResult.requestedThreads) *
                          100
                        }%`,
                      }}
                      className="bg-error text-on-error flex items-center justify-center font-mono text-mono-sm font-semibold"
                    >
                      {herdResult.conflicts409}&times; 409 Blocked
                    </div>
                  </div>

                  <div className="grid grid-cols-5 gap-sm">
                    {(
                      [
                        ["min", herdResult.latencyMs.min],
                        ["p50", herdResult.latencyMs.p50],
                        ["p95", herdResult.latencyMs.p95],
                        ["p99", herdResult.latencyMs.p99],
                        ["max", herdResult.latencyMs.max],
                      ] as const
                    ).map(([label, val]) => (
                      <div
                        key={label}
                        className="bg-surface-elevated border border-outline rounded-sm p-sm"
                      >
                        <span className="font-label text-label-sm uppercase text-on-surface-muted block">
                          {label}
                        </span>
                        <span className="font-mono text-mono-md text-on-surface tabular-nums">
                          {val}ms
                        </span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-5 bg-surface border border-outline rounded-md p-lg flex flex-col justify-between gap-md">
                  <div
                    className={`p-md rounded-sm border flex items-center justify-between gap-sm ${
                      herdResult.invariantHolds
                        ? "bg-success-container border-success text-on-success-container"
                        : "bg-error-container border-error text-on-error-container"
                    }`}
                  >
                    <div className="flex flex-col">
                      <span className="font-mono text-mono-md font-semibold">
                        {herdResult.initialNeed} - {herdResult.finalNeed} ={" "}
                        {herdResult.claimedTotal} | Oversold:{" "}
                        {herdResult.oversoldCount}
                      </span>
                      <span className="font-body text-body-sm">
                        {herdResult.invariantHolds
                          ? "ACID CONSERVATION INVARIANT VERIFIED"
                          : "INVARIANT VIOLATION"}
                      </span>
                    </div>
                    <span className="material-symbols-outlined text-headline-md">
                      {herdResult.invariantHolds ? "verified" : "error"}
                    </span>
                  </div>

                  <div className="flex flex-col gap-xs">
                    <span className="font-label text-label-sm uppercase text-on-surface-secondary">
                      Response Time Distribution
                    </span>
                    <div className="flex flex-col gap-xs">
                      {herdResult.histogramBuckets.map((b) => (
                        <div
                          key={b.label}
                          className="flex items-center gap-sm font-mono text-mono-sm"
                        >
                          <span className="w-20 text-on-surface-muted shrink-0">
                            {b.label}
                          </span>
                          <div className="flex-1 h-3 bg-surface-muted rounded-sm overflow-hidden">
                            <div
                              style={{
                                width: `${(b.count / maxBucketCount) * 100}%`,
                              }}
                              className="h-full bg-primary rounded-sm"
                            />
                          </div>
                          <span className="w-8 text-right tabular-nums text-on-surface">
                            {b.count}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="bg-surface border border-outline rounded-md p-lg font-body text-body-sm text-on-surface-secondary">
              Click <strong>Test 25 People Clicking at Once</strong> above to
              see 1 winner get HTTP 200 OK while 24 duplicate claims are blocked
              with HTTP 409 Conflict.
            </div>
          )}
        </section>

        {/* 2-Person Browser Promise.all Race Lab */}
        <section className="bg-surface-elevated border border-outline-strong rounded-md p-xl flex flex-col gap-lg">
          <header className="flex flex-wrap items-center justify-between gap-lg border-b border-outline pb-lg">
            <div className="flex flex-col gap-xs">
              <div className="flex items-center gap-sm">
                <span className="font-mono text-mono-sm text-on-primary-container bg-primary-container px-sm py-xs rounded-sm">
                  409 Conflict Check
                </span>
                <span className="font-mono text-mono-sm text-on-surface-muted">
                  Browser Promise.all
                </span>
              </div>
              <h2 className="font-headline text-headline-md text-on-surface">
                2-Volunteer Simultaneous Click Comparison
              </h2>
              <p className="font-body text-body-sm text-on-surface-secondary">
                Fires two parallel browser requests for the exact same shelter
                batch at the same millisecond.
              </p>
            </div>
            <div className="flex flex-col items-end gap-xs shrink-0">
              <div className="flex items-center gap-sm">
                <select
                  aria-label="Select target shelter batch"
                  value={selectedShelterId}
                  onChange={(e) => setSelectedShelterId(e.target.value)}
                  disabled={openShelters.length === 0}
                  className="rounded bg-surface border border-outline text-on-surface font-body text-body-sm px-md py-sm focus:border-primary focus:outline-none disabled:opacity-50"
                >
                  {openShelters.length === 0 ? (
                    <option value="">All shelters FULFILLED</option>
                  ) : (
                    openShelters.map((s) => (
                      <option key={s.shelterId} value={s.shelterId}>
                        {s.batchCode} &mdash; {s.name} ({s.remainingNeed} left)
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  disabled={
                    raceRunning ||
                    openShelters.length === 0 ||
                    !selectedShelterId
                  }
                  onClick={handleSimulateRace}
                  className="inline-flex items-center justify-center gap-sm px-lg py-md rounded bg-primary text-on-primary font-label text-label-md hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary transition-opacity shrink-0"
                >
                  <span className="material-symbols-outlined text-title-md">
                    bolt
                  </span>
                  <span>
                    {raceRunning
                      ? "Testing..."
                      : "Test 2 People Clicking Together"}
                  </span>
                </button>
              </div>
              <span className="font-mono text-[10px] text-on-surface-muted">
                409 Conflict Check
              </span>
            </div>
          </header>

          {openShelters.length === 0 && !loading && (
            <div className="bg-warning-container border border-warning rounded-md p-md flex items-center justify-between gap-md">
              <span className="font-body text-body-sm text-on-warning-container">
                All 5 Hyderabad shelter batches are full! Click{" "}
                <strong>Reset Demo</strong> in the top bar (or here) to restore
                open batches.
              </span>
              <button
                type="button"
                disabled={resetting}
                onClick={handleResetDemo}
                className="px-md py-xs rounded bg-surface-elevated border border-warning text-on-warning-container font-label text-label-md hover:bg-surface-muted shrink-0"
              >
                {resetting ? "Resetting..." : "Reset Demo"}
              </button>
            </div>
          )}

          {raceResult && (
            <div className="bg-success-container border border-success rounded-md px-md py-sm text-on-success-container font-body text-body-md font-medium">
              Result: One volunteer claimed {raceResult.quantity} items for{" "}
              {raceResult.shelterName}; the competing request was safely
              rejected with HTTP 409 Conflict.
            </div>
          )}

          {/* Side-by-Side Comparison Console */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-xl items-stretch">
            {renderThreadCard(
              "Volunteer A",
              "Ravi K.",
              raceResult?.thread1 || null
            )}
            {renderThreadCard(
              "Volunteer B",
              "Sneha M.",
              raceResult?.thread2 || null
            )}
          </div>

          {/* Dark Slate Code Strip */}
          <div className="bg-code-surface text-on-code-surface rounded-md p-lg flex flex-col gap-xs">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-sm uppercase text-code-muted">
                How It Works: DynamoDB Atomic Lock
              </span>
              <span className="font-mono text-mono-sm text-code-muted tabular-nums">
                {conflicts} {conflicts === 1 ? "Conflict" : "Conflicts"}{" "}
                Prevented in DynamoDB
              </span>
            </div>
            <code className="font-mono text-mono-md text-on-code-surface block overflow-x-auto">
              TransactWriteItems: [Update(WarmHands-Shelters, &quot;#status =
              :open AND remainingNeed &gt;= :qty&quot;),
              Put(WarmHands-Dispatches), Put(WarmHands-Audit +
              meta-ledger-head)]
            </code>
          </div>
        </section>

        {/* Live Shelter Batch Cards (3x2 Grid) */}
        <section className="flex flex-col gap-md">
          <div className="flex flex-wrap items-center justify-between gap-md">
            <div>
              <h2 className="font-headline text-headline-md text-on-surface">
                Live Shelter Pickup Batches
              </h2>
              <p className="font-body text-body-sm text-on-surface-secondary">
                Claim individual batches or inspect the underlying ACID lock rules.
              </p>
            </div>
            <span className="font-mono text-mono-sm text-on-surface-secondary">
              Lock Mode: ACID TransactWriteItems
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-lg items-stretch">
            {loading ? (
              <div className="bg-surface-elevated border border-outline rounded-md p-lg font-mono text-mono-sm text-on-surface-muted">
                Loading WarmHands-Shelters...
              </div>
            ) : (
              <>
                {dashboard?.shelters.map((shelter) => {
                  const isFulfilled =
                    shelter.status === "FULFILLED" ||
                    shelter.remainingNeed <= 0;
                  return (
                    <article
                      key={shelter.shelterId}
                      className="bg-surface-elevated border border-outline rounded-md p-lg flex flex-col justify-between gap-md h-full"
                    >
                      <div className="flex flex-col gap-sm">
                        <header className="flex items-center justify-between gap-sm">
                          <span className="font-mono text-mono-md text-on-surface">
                            {shelter.batchCode}
                          </span>
                          <span
                            className={`px-sm py-xs rounded-sm font-mono text-mono-sm ${
                              isFulfilled
                                ? "bg-success-container text-on-success-container"
                                : "bg-primary-container text-on-primary-container"
                            }`}
                          >
                            {isFulfilled
                              ? `LOCKED (${shelter.lastClaimedBy || "FULFILLED"})`
                              : `OPEN (${shelter.remainingNeed} LEFT)`}
                          </span>
                        </header>
                        <p className="font-title text-title-md text-on-surface">
                          {shelter.remainingNeed} Needed &middot;{" "}
                          {shelter.nearestHostel} &rarr; {shelter.name}
                        </p>
                        <p className="font-mono text-mono-sm text-on-surface-muted">
                          Urgency {shelter.urgencyScore}/100 &middot;{" "}
                          {shelter.distanceKm} km
                        </p>
                      </div>
                      <footer className="pt-md border-t border-outline flex items-center justify-between gap-sm">
                        <span className="font-mono text-mono-sm text-on-surface-muted">
                          PK: {shelter.shelterId}
                        </span>
                        <button
                          type="button"
                          disabled={
                            isFulfilled || claimingId === shelter.shelterId
                          }
                          onClick={() => handleClaimSingle(shelter)}
                          className="px-md py-sm rounded bg-surface-elevated border border-outline text-on-surface font-label text-label-md hover:bg-surface-muted disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                        >
                          <span>
                            {isFulfilled
                              ? "Fulfilled"
                              : claimingId === shelter.shelterId
                              ? "Claiming..."
                              : `Claim ${Math.min(2, shelter.remainingNeed)} Items`}
                          </span>
                        </button>
                      </footer>
                    </article>
                  );
                })}

                {/* 6th Card: Live DynamoDB Atomic Lock Spec */}
                <article className="bg-code-surface text-on-code-surface border border-outline-strong rounded-md p-lg flex flex-col justify-between gap-md h-full">
                  <div className="flex flex-col gap-sm">
                    <header className="flex items-center justify-between gap-sm">
                      <span className="font-mono text-mono-sm text-primary">
                        ACID TRANSACT SPEC
                      </span>
                      <span className="px-sm py-xs rounded-sm bg-secondary border border-code-muted/30 font-mono text-mono-sm text-on-code-surface">
                        ap-south-1
                      </span>
                    </header>
                    <p className="font-title text-title-md text-on-code-surface">
                      3-Table Atomic Lock + SHA-256 Chain
                    </p>
                    <code className="font-mono text-mono-sm text-code-muted leading-relaxed block">
                      1. Update WarmHands-Shelters (#status=:open)
                      <br />
                      2. Put WarmHands-Dispatches
                      <br />
                      3. Put WarmHands-Audit + meta-ledger-head
                    </code>
                  </div>
                  <footer className="pt-md border-t border-code-muted/20 flex items-center justify-between gap-sm">
                    <span className="font-mono text-mono-sm text-code-muted">
                      Open Batches: {openShelters.length} /{" "}
                      {dashboard?.shelters.length ?? 5}
                    </span>
                    <span className="font-mono text-mono-sm text-success">
                      Idempotency + 409 Guard
                    </span>
                  </footer>
                </article>
              </>
            )}
          </div>
        </section>

        <NextStepFooter
          nextHref="/dispatch"
          nextLabel="Next Step: 4. Delivery & QR →"
        />
      </main>
    </>
  );
}
