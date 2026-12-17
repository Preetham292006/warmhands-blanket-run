"use client";

import { useCallback, useEffect, useState } from "react";
import { TopBar } from "@/components/TopBar";
import {
  claimBatch,
  ClaimBatchResult,
  DashboardData,
  fetchDashboard,
  resetDemoState,
  Shelter,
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
      const res = await claimBatch({
        shelterId: shelter.shelterId,
        quantity: claimQty,
        volunteerName: "Ravi K.",
        requestTag: "race-lab-single",
      });
      if (!res.ok) {
        setError(res.data.message || "HTTP 409 Conflict");
      } else {
        setStatusNotice(
          `HTTP 200 OK: Claimed ${claimQty} items for ${shelter.name} (${res.data.dispatch?.dispatchId}).`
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
      const shelterStatusAfter =
        winner?.data.shelter?.status || "FULFILLED";

      setRaceResult({
        thread1: resA,
        thread2: resB,
        shelterName: target.name,
        quantity: testQty,
        shelterStatusAfter,
      });
      await loadDashboard(false);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Race simulation failed"
      );
    } finally {
      setRaceRunning(false);
    }
  };

  const openShelters =
    dashboard?.shelters.filter(
      (s) => s.status === "OPEN" && s.remainingNeed > 0
    ) || [];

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
      ? "Executing concurrent POST /claims..."
      : !result
      ? "Awaiting concurrent execution"
      : isWin
      ? `Lock Acquired (200 OK) — ${result.data.message}`
      : `Lock Rejected (${result.httpStatus} Conflict) — ${result.data.message}`;

    const shelterStatusText = !result
      ? "—"
      : isWin
      ? result.data.shelter?.status || raceResult?.shelterStatusAfter || "FULFILLED"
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
                  : `Target: ${raceResult?.shelterName} • Qty: ${raceResult?.quantity}`
                : raceRunning
                ? "In flight to ap-south-1 API Gateway..."
                : "Ready for simultaneous Promise.all dispatch"}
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
              {isConflict ? "Mutation Applied" : "SNS MessageId"}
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

        {/* Top Section: 5 Live Shelter Batch Cards + 1 Dark-Mode DynamoDB Lock Spec Card (Balanced 3x2 Grid) */}
        <section className="flex flex-col gap-md">
          <div className="flex flex-wrap items-center justify-between gap-md">
            <div>
              <h1 className="font-headline text-headline-lg text-on-surface">
                Atomic Batch &amp; Race Lab — Distributed Locking
              </h1>
              <p className="font-body text-body-md text-on-surface-secondary">
                Shelter pickup batches protected by DynamoDB conditional writes against double-claim race conditions.
              </p>
            </div>
            <span className="font-mono text-mono-sm text-on-surface-secondary">
              Lock Mode: Optimistic ConditionalCheck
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
                          {shelter.remainingNeed} Needed • {shelter.nearestHostel}{" "}
                          → {shelter.name}
                        </p>
                        <p className="font-mono text-mono-sm text-on-surface-muted">
                          {shelter.distanceKm} km • {shelter.prioritySummary}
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

                {/* 6th Card: Live DynamoDB Atomic Lock Spec (3x2 balance) */}
                <article className="bg-code-surface text-on-code-surface border border-outline-strong rounded-md p-lg flex flex-col justify-between gap-md h-full">
                  <div className="flex flex-col gap-sm">
                    <header className="flex items-center justify-between gap-sm">
                      <span className="font-mono text-mono-sm text-primary">
                        DYNAMODB LOCK SPEC
                      </span>
                      <span className="px-sm py-xs rounded-sm bg-secondary border border-code-muted/30 font-mono text-mono-sm text-on-code-surface">
                        ap-south-1
                      </span>
                    </header>
                    <p className="font-title text-title-md text-on-code-surface">
                      Single-Writer Atomic Decrement
                    </p>
                    <code className="font-mono text-mono-sm text-code-muted leading-relaxed block">
                      Operation: UpdateItem (WarmHands-Shelters)
                      <br />
                      Condition: #status = :open AND remainingNeed &gt;= :qty
                      <br />
                      On Zero: SET #status = &quot;FULFILLED&quot;
                    </code>
                  </div>
                  <footer className="pt-md border-t border-code-muted/20 flex items-center justify-between gap-sm">
                    <span className="font-mono text-mono-sm text-code-muted">
                      Open Batches: {openShelters.length} /{" "}
                      {dashboard?.shelters.length ?? 5}
                    </span>
                    <span className="font-mono text-mono-sm text-success">
                      409 Guard Active
                    </span>
                  </footer>
                </article>
              </>
            )}
          </div>
        </section>

        {/* Bottom Highlighted Engineering Panel: Concurrency & Race-Condition Stress Test */}
        <section className="bg-surface-elevated border border-outline-strong rounded-md p-xl flex flex-col gap-lg">
          <header className="flex flex-wrap items-center justify-between gap-lg border-b border-outline pb-lg">
            <div className="flex flex-col gap-xs">
              <span className="font-mono text-mono-sm text-on-primary-container bg-primary-container px-sm py-xs rounded-sm w-fit">
                ENGINEERING STRESS TEST
              </span>
              <h2 className="font-headline text-headline-md text-on-surface">
                Concurrency &amp; Race-Condition Stress Test
              </h2>
              <p className="font-body text-body-sm text-on-surface-secondary">
                Fires two parallel POST /claims requests (Promise.all) for the selected shelter&apos;s full remainingNeed to guarantee one HTTP 200 winner and one HTTP 409 Conflict.
              </p>
            </div>
            <div className="flex items-center gap-sm shrink-0">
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
                      {s.batchCode} — {s.name} ({s.remainingNeed} left)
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
                className="inline-flex items-center justify-center gap-sm px-lg py-md rounded bg-primary text-on-primary font-label text-label-md hover:opacity-90 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity shrink-0"
              >
                <span className="material-symbols-outlined text-title-md">
                  bolt
                </span>
                <span>
                  {raceRunning
                    ? "Running Promise.all..."
                    : "Simulate Concurrent Claim (409 Test)"}
                </span>
              </button>
            </div>
          </header>

          {openShelters.length === 0 && !loading && (
            <div className="bg-warning-container border border-warning rounded-md p-md flex items-center justify-between gap-md">
              <span className="font-body text-body-sm text-on-warning-container">
                All 5 Hyderabad shelter batches are currently FULFILLED. Click{" "}
                <strong>Reset Demo State</strong> in the top bar (or here) to restore OPEN inventory before running another [200, 409] race test.
              </span>
              <button
                type="button"
                disabled={resetting}
                onClick={handleResetDemo}
                className="px-md py-xs rounded bg-surface-elevated border border-warning text-on-warning-container font-label text-label-md hover:bg-surface-muted shrink-0"
              >
                {resetting ? "Resetting..." : "Reset Demo State"}
              </button>
            </div>
          )}

          {/* Side-by-Side Comparison Console */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-xl items-stretch">
            {renderThreadCard(
              "Thread-01",
              "Ravi K.",
              raceResult?.thread1 || null
            )}
            {renderThreadCard(
              "Thread-02",
              "Sneha M.",
              raceResult?.thread2 || null
            )}
          </div>

          {/* Dark Slate Code Strip */}
          <div className="bg-code-surface text-on-code-surface rounded-md p-lg flex flex-col gap-xs">
            <div className="flex items-center justify-between">
              <span className="font-label text-label-sm uppercase text-code-muted">
                DynamoDB UpdateItem ConditionExpression Executed
              </span>
              <span className="font-mono text-mono-sm text-code-muted tabular-nums">
                {dashboard?.summary.conflictsPrevented ?? 0}{" "}
                {(dashboard?.summary.conflictsPrevented ?? 0) === 1
                  ? "Conflict"
                  : "Conflicts"}{" "}
                Prevented in DynamoDB
              </span>
            </div>
            <code className="font-mono text-mono-md text-on-code-surface block overflow-x-auto">
              ConditionExpression: &quot;#status = :open AND remainingNeed &gt;= :qty&quot; | UpdateExpression: &quot;SET remainingNeed = remainingNeed - :qty, updatedAt = :ts&quot;
            </code>
          </div>
        </section>
      </main>
    </>
  );
}
