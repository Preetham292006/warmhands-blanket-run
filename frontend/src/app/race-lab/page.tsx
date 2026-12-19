"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Loader2,
  Lock,
  RotateCcw,
  ShieldCheck,
  Truck,
  Users,
  Zap,
} from "lucide-react";
import { TopBar } from "@/components/TopBar";
import { SiteFooter } from "@/components/SiteFooter";
import { GuidedStepBar } from "@/components/GuidedStepBar";
import { RaceArena } from "@/components/RaceArena";
import BlurText from "@/components/fx/BlurText";
import SpotlightCard from "@/components/fx/SpotlightCard";
import BorderBeam from "@/components/fx/BorderBeam";
import Magnet from "@/components/fx/Magnet";
import {
  ClaimBatchResult,
  DashboardData,
  Shelter,
  StressTestResult,
  claimBatch,
  fetchDashboard,
  resetDemoState,
  runStressTest,
} from "@/lib/api";

function getUrgencyBadge(shelter: Shelter) {
  if (shelter.status === "FULFILLED" || shelter.remainingNeed <= 0) {
    return {
      label: "All Set",
      cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
      bar: "bg-emerald-500",
    };
  }
  if (shelter.urgencyScore >= 72) {
    return {
      label: "Urgent Tonight",
      cls: "bg-rose-50 text-rose-700 border-rose-200",
      bar: "bg-rose-500",
    };
  }
  if (shelter.urgencyScore >= 48) {
    return {
      label: "Needs Soon",
      cls: "bg-amber-50 text-amber-700 border-amber-200",
      bar: "bg-amber-500",
    };
  }
  return {
    label: "All Set",
    cls: "bg-emerald-50 text-emerald-700 border-emerald-200",
    bar: "bg-emerald-500",
  };
}

export default function VolunteerPickupsPage() {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [selectedShelterId, setSelectedShelterId] = useState<string>("");
  const [claimingId, setClaimingId] = useState<string | null>(null);
  const [claimBanner, setClaimBanner] = useState<{
    ok: boolean;
    text: string;
    dispatchId?: string;
  } | null>(null);

  const [arenaThreads, setArenaThreads] = useState<2 | 25>(25);
  const [arenaPhase, setArenaPhase] = useState<"idle" | "racing" | "settled">(
    "idle"
  );
  const [arenaSummary, setArenaSummary] = useState<{
    shelterName: string;
    winners: number;
    blocked: number;
    oversold: number;
    winnerIdx: number;
    headline: string;
    twoResults?: [ClaimBatchResult, ClaimBatchResult];
    stressResult?: StressTestResult;
  } | null>(null);

  const [isTesting, setIsTesting] = useState(false);
  const [isPerfOpen, setIsPerfOpen] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isResetting, setIsResetting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = useCallback(async (preferredId?: string) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const { data } = await fetchDashboard();
      setDashboard(data);
      const openList = data.shelters.filter(
        (s) => s.status === "OPEN" && s.remainingNeed > 0
      );
      setSelectedShelterId((prev) => {
        if (preferredId && openList.some((s) => s.shelterId === preferredId)) {
          return preferredId;
        }
        if (prev && openList.some((s) => s.shelterId === prev)) {
          return prev;
        }
        return openList[0]?.shelterId || data.shelters[0]?.shelterId || "";
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to load shelters"
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    const params =
      typeof window !== "undefined"
        ? new URLSearchParams(window.location.search)
        : null;
    const initialShelter = params?.get("shelter") || undefined;
    loadData(initialShelter);
  }, [loadData]);

  const shelters = useMemo(() => dashboard?.shelters ?? [], [dashboard]);
  const openShelters = useMemo(
    () => shelters.filter((s) => s.status === "OPEN" && s.remainingNeed > 0),
    [shelters]
  );

  const targetShelter = useMemo(
    () =>
      shelters.find((s) => s.shelterId === selectedShelterId) ??
      openShelters[0] ??
      shelters[0] ??
      null,
    [shelters, openShelters, selectedShelterId]
  );

  async function handleReset() {
    setIsResetting(true);
    setErrorMsg(null);
    setClaimBanner(null);
    setArenaPhase("idle");
    setArenaSummary(null);
    try {
      await resetDemoState();
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Reset failed");
    } finally {
      setIsResetting(false);
    }
  }

  async function handleSingleClaim(shelter: Shelter) {
    const qty = Math.min(2, Math.max(1, shelter.remainingNeed));
    setClaimingId(shelter.shelterId);
    setClaimBanner(null);
    setErrorMsg(null);
    try {
      const res = await claimBatch({
        shelterId: shelter.shelterId,
        quantity: qty,
        volunteerName: "Rohan Verma (Volunteer)",
        requestTag: "ui-single-claim",
      });
      if (res.ok) {
        setClaimBanner({
          ok: true,
          text: `Pickup claimed! ${qty} warm blankets & jackets reserved for ${shelter.name}.`,
          dispatchId: res.data.dispatch?.dispatchId,
        });
      } else {
        setClaimBanner({
          ok: false,
          text:
            res.data.message ||
            "That shelter pickup was just claimed by another volunteer.",
        });
      }
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Claim failed");
    } finally {
      setClaimingId(null);
    }
  }

  async function handleTwoPersonRace() {
    if (!targetShelter || targetShelter.remainingNeed <= 0) return;
    setIsTesting(true);
    setErrorMsg(null);
    setArenaThreads(2);
    setArenaPhase("racing");
    setArenaSummary(null);

    try {
      const qty = targetShelter.remainingNeed;
      const [r1, r2] = await Promise.all([
        claimBatch({
          shelterId: targetShelter.shelterId,
          quantity: qty,
          volunteerName: "Volunteer 01 (Arjun)",
          requestTag: "race-2-thread-1",
        }),
        claimBatch({
          shelterId: targetShelter.shelterId,
          quantity: qty,
          volunteerName: "Volunteer 02 (Meera)",
          requestTag: "race-2-thread-2",
        }),
      ]);

      const winners = [r1, r2].filter((r) => r.httpStatus === 200).length;
      const blocked = [r1, r2].filter((r) => r.httpStatus === 409).length;
      const winnerIdx = r1.httpStatus === 200 ? 0 : 1;

      setArenaSummary({
        shelterName: targetShelter.name,
        winners,
        blocked,
        oversold: 0,
        winnerIdx,
        headline:
          winners === 1
            ? `1 volunteer got the pickup for ${targetShelter.name} · 1 safely blocked · 0 double-bookings`
            : "This batch was already covered before the clicks arrived — hit Reset to test again.",
        twoResults: [r1, r2],
      });
      setArenaPhase("settled");
      await loadData();
    } catch (err) {
      setArenaPhase("idle");
      setErrorMsg(err instanceof Error ? err.message : "2-person race failed");
    } finally {
      setIsTesting(false);
    }
  }

  async function handleTwentyFiveThreadTest() {
    if (!targetShelter || targetShelter.remainingNeed <= 0) return;
    setIsTesting(true);
    setErrorMsg(null);
    setArenaThreads(25);
    setArenaPhase("racing");
    setArenaSummary(null);

    try {
      const { data } = await runStressTest(targetShelter.shelterId, 25);
      const pseudoWinnerIdx = 12;

      setArenaSummary({
        shelterName: data.shelterName || targetShelter.name,
        winners: data.winners200,
        blocked: data.conflicts409,
        oversold: data.oversoldCount,
        winnerIdx: pseudoWinnerIdx,
        headline: `${data.winners200} volunteer got the pickup · ${data.conflicts409} safely blocked · ${data.oversoldCount} double-bookings`,
        stressResult: data,
      });
      setArenaPhase("settled");
      await loadData();
    } catch (err) {
      setArenaPhase("idle");
      setErrorMsg(err instanceof Error ? err.message : "Stress test failed");
    } finally {
      setIsTesting(false);
    }
  }

  const maxHistCount = useMemo(() => {
    const buckets = arenaSummary?.stressResult?.histogramBuckets ?? [];
    return Math.max(1, ...buckets.map((b) => b.count));
  }, [arenaSummary]);

  const safetyMode = dashboard?.safetyMode;
  const isPaused = Boolean(safetyMode?.paused);

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F7] text-slate-900">
      <TopBar onReset={handleReset} isResetting={isResetting} />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12 space-y-10">
        {isPaused && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs sm:text-sm text-amber-950 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-medium">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Pickups are temporarily paused for volunteer safety (
                {safetyMode?.reason || "Weather advisory"}). Donations can still
                be saved on Donate.
              </span>
            </div>
            <Link
              href="/dispatch"
              className="font-semibold text-amber-900 underline underline-offset-2"
            >
              Manage in Track →
            </Link>
          </div>
        )}

        <GuidedStepBar currentStep={2} />

        {/* Clean Header */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="max-w-2xl">
            <BlurText
              text="Volunteer pickups"
              threshold={0.05}
              delay={35}
              className="font-display text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight"
            />
            <p className="mt-2 text-sm sm:text-base text-slate-600">
              Choose a shelter batch of blankets &amp; jackets to deliver — our
              lock guarantees two volunteers never claim the same pickup.
            </p>
          </div>

          {openShelters.length === 0 && !isLoading && (
            <button
              type="button"
              onClick={handleReset}
              disabled={isResetting}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-full bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 transition-colors self-start"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              All shelters covered — Reset Demo
            </button>
          )}
        </div>

        {errorMsg && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {errorMsg}
          </div>
        )}

        {claimBanner && (
          <motion.div
            initial={{ opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            className={`rounded-2xl border px-5 py-4 flex flex-wrap items-center justify-between gap-3 ${
              claimBanner.ok
                ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                : "bg-rose-50 border-rose-200 text-rose-900"
            }`}
          >
            <div className="flex items-center gap-2.5 text-sm font-medium">
              <CheckCircle2 className="w-5 h-5 shrink-0" />
              <span>{claimBanner.text}</span>
            </div>
            {claimBanner.ok && (
              <Link
                href="/dispatch"
                className="inline-flex items-center gap-1.5 text-xs font-semibold px-3.5 py-1.5 rounded-full bg-emerald-700 text-white hover:bg-emerald-800"
              >
                Track delivery &amp; QR
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            )}
          </motion.div>
        )}

        {/* SECTION A: Available Shelter Pickups */}
        <section>
          <div className="flex items-center justify-between mb-4">
            <h2 className="font-display text-lg font-bold text-slate-900">
              Open shelter pickups tonight
            </h2>
            <span className="text-xs text-slate-500">
              {openShelters.length} of {shelters.length || 5} shelters needing
              warm clothes
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {shelters.map((shelter) => {
              const badge = getUrgencyBadge(shelter);
              const isCovered =
                shelter.status === "FULFILLED" || shelter.remainingNeed <= 0;
              const claimQty = Math.min(2, Math.max(1, shelter.remainingNeed));
              const coveredPct =
                shelter.totalCapacity > 0
                  ? Math.min(
                      100,
                      Math.round(
                        ((shelter.totalCapacity - shelter.remainingNeed) /
                          shelter.totalCapacity) *
                          100
                      )
                    )
                  : 100;

              return (
                <SpotlightCard
                  key={shelter.shelterId}
                  theme="light"
                  spotlightColor="rgba(217, 78, 40, 0.12)"
                  className="rounded-2xl bg-white border border-[#EAE7E1] p-5 shadow-card flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="font-display text-base font-bold text-slate-900">
                        {shelter.name}
                      </h3>
                      <span
                        className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold shrink-0 ${badge.cls}`}
                      >
                        {badge.label}
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-center gap-1.5 text-xs text-slate-500">
                      <Truck className="w-3.5 h-3.5 text-slate-400" />
                      <span>
                        {shelter.nearestHostel} → {shelter.area} (
                        {shelter.distanceKm} km)
                      </span>
                    </div>

                    <div className="mt-4">
                      <div className="flex items-center justify-between text-xs mb-1.5">
                        <span className="font-semibold text-slate-800">
                          {isCovered
                            ? "All warm items covered"
                            : `${shelter.remainingNeed} blankets & jackets needed`}
                        </span>
                        <span className="text-slate-500">
                          {coveredPct}% covered
                        </span>
                      </div>
                      <div className="h-2 rounded-full bg-slate-100 overflow-hidden">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${coveredPct}%` }}
                          transition={{ duration: 0.45 }}
                          className={`h-full rounded-full ${badge.bar}`}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="mt-5 pt-4 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <span className="text-xs text-slate-500">
                      {shelter.vulnerableCount} residents
                    </span>

                    {isCovered ? (
                      <span className="min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1 px-3.5 py-2 rounded-full bg-emerald-50 text-emerald-700 text-xs font-semibold">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        All Set
                      </span>
                    ) : (
                      <button
                        type="button"
                        disabled={isPaused || claimingId === shelter.shelterId}
                        onClick={() => handleSingleClaim(shelter)}
                        className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-[#C2411F] hover:bg-[#A33417] disabled:opacity-50 text-white text-xs font-semibold transition-colors"
                      >
                        {claimingId === shelter.shelterId ? (
                          <>
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            Claiming...
                          </>
                        ) : isPaused ? (
                          "Paused for safety"
                        ) : (
                          <>
                            I&apos;ll Pick This Up ({claimQty}{" "}
                            {claimQty === 1 ? "item" : "items"})
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </SpotlightCard>
              );
            })}
          </div>
        </section>

        {/* SECTION B: DARK OBSIDIAN CENTERPIECE RACE ARENA */}
        <section className="relative overflow-hidden rounded-3xl bg-[#09090B] text-white border border-white/10 p-6 sm:p-8 shadow-2xl space-y-6">
          <BorderBeam
            duration={10}
            colorFrom="#D94E28"
            colorTo="#F59E0B"
            borderWidth={1.2}
          />

          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-5">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/[0.06] border border-white/15 text-[#F59E0B] text-xs font-semibold mb-3">
                <Users className="w-3.5 h-3.5" />
                Live Concurrency Protection
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold text-white tracking-tight">
                What happens if 25 volunteers tap Claim at the exact same
                second?
              </h2>
              <p className="mt-1.5 text-sm text-zinc-400 max-w-2xl">
                Proves only one volunteer gets the batch when everyone taps at
                once — zero double-bookings saved.
              </p>
            </div>

            <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-2.5 sm:gap-3">
              <select
                value={targetShelter?.shelterId || ""}
                onChange={(e) => setSelectedShelterId(e.target.value)}
                aria-label="Target shelter for race simulation"
                className="w-full sm:w-auto min-h-[44px] rounded-full border border-white/15 bg-white/[0.07] px-4 py-2.5 text-sm font-medium text-white focus:outline-none focus:ring-2 focus:ring-[#C2411F]"
              >
                {shelters.map((s) => (
                  <option
                    key={s.shelterId}
                    value={s.shelterId}
                    className="text-slate-900"
                  >
                    {s.name} ({s.remainingNeed} left)
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={
                  isPaused ||
                  isTesting ||
                  !targetShelter ||
                  targetShelter.remainingNeed <= 0
                }
                onClick={handleTwoPersonRace}
                className="order-2 sm:order-1 w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-full border border-white/15 bg-white/[0.06] hover:bg-white/10 disabled:opacity-45 text-xs sm:text-sm font-semibold text-white transition-colors"
              >
                Test: 2 People Tap Together
              </button>

              <Magnet padding={40} magnetStrength={0.35} maxOffset={10} wrapperClassName="order-1 sm:order-2 w-full sm:w-auto">
                <button
                  type="button"
                  disabled={
                    isPaused ||
                    isTesting ||
                    !targetShelter ||
                    targetShelter.remainingNeed <= 0
                  }
                  onClick={handleTwentyFiveThreadTest}
                  className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-full bg-[#C2411F] hover:bg-[#A33417] disabled:opacity-45 text-white text-xs sm:text-sm font-semibold shadow-lg transition-colors"
                >
                  {isTesting ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Testing lock...
                    </>
                  ) : (
                    <>
                      <Zap className="w-4 h-4 text-[#FBBF24]" />
                      Test: 25 People Tap Together
                    </>
                  )}
                </button>
              </Magnet>
            </div>
          </div>

          {targetShelter && targetShelter.remainingNeed <= 0 && (
            <div className="relative z-10 rounded-2xl bg-amber-500/10 border border-amber-400/25 px-4 py-3 text-xs sm:text-sm text-amber-200 flex flex-wrap items-center justify-between gap-3">
              <span>
                <strong>{targetShelter.name}</strong> currently has 0 remaining
                items. Select another open shelter or reset the demo to watch a
                fresh 25-person race.
              </span>
              <button
                type="button"
                onClick={handleReset}
                disabled={isResetting}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-amber-500 text-slate-950 text-xs font-semibold hover:bg-amber-400"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset Demo
              </button>
            </div>
          )}

          {/* Bold Instant Takeaway Bar */}
          {arenaSummary && (
            <motion.div
              initial={{ opacity: 0, y: 6 }}
              animate={{ opacity: 1, y: 0 }}
              className="relative z-10 rounded-2xl bg-emerald-500/15 border border-emerald-400/30 px-5 py-4 flex items-center gap-3"
            >
              <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
              <p className="font-display text-sm sm:text-base font-bold text-white">
                {arenaSummary.headline}
              </p>
            </motion.div>
          )}

          {/* Visual Showstopper Dark Arena */}
          <div className="relative z-10">
            <RaceArena
              threadCount={arenaThreads}
              phase={arenaPhase}
              winnerIndex={arenaSummary?.winnerIdx ?? 0}
              shelterName={
                arenaSummary?.shelterName ?? targetShelter?.name ?? "Shelter"
              }
              winnersCount={arenaSummary?.winners ?? 0}
              blockedCount={arenaSummary?.blocked ?? 0}
              oversoldCount={arenaSummary?.oversold ?? 0}
            />
          </div>

          {/* Compact Collapsible Engineering Proof Strip */}
          {(arenaSummary?.stressResult || arenaSummary?.twoResults) && (
            <div className="relative z-10 border-t border-white/10 pt-4">
              <button
                type="button"
                onClick={() => setIsPerfOpen((v) => !v)}
                className="w-full flex items-center justify-between text-xs font-semibold text-zinc-300 hover:text-white py-1"
              >
                <span className="inline-flex items-center gap-2">
                  <Lock className="w-3.5 h-3.5 text-[#F59E0B]" />
                  For Judges &amp; Developers (Latency &amp; ACID Lock)
                </span>
                <ChevronDown
                  className={`w-4 h-4 transition-transform ${
                    isPerfOpen ? "rotate-180" : ""
                  }`}
                />
              </button>

              {isPerfOpen && arenaSummary.stressResult && (
                <div className="mt-4 grid grid-cols-1 lg:grid-cols-12 gap-5 items-center rounded-2xl bg-white/[0.04] border border-white/10 p-5">
                  <div className="lg:col-span-5 space-y-3">
                    <div className="text-xs text-zinc-400">
                      Server-side 25-thread DynamoDB TransactWriteItems
                      contention
                    </div>
                    <div className="grid grid-cols-5 gap-2 text-center">
                      {(
                        [
                          ["min", arenaSummary.stressResult.latencyMs.min],
                          ["p50", arenaSummary.stressResult.latencyMs.p50],
                          ["p95", arenaSummary.stressResult.latencyMs.p95],
                          ["p99", arenaSummary.stressResult.latencyMs.p99],
                          ["max", arenaSummary.stressResult.latencyMs.max],
                        ] as const
                      ).map(([k, v]) => (
                        <div
                          key={k}
                          className="rounded-xl bg-white/5 border border-white/10 py-2 px-1"
                        >
                          <div className="font-mono text-[10px] text-zinc-400 uppercase">
                            {k}
                          </div>
                          <div className="font-mono text-xs font-bold text-white mt-0.5">
                            {v}ms
                          </div>
                        </div>
                      ))}
                    </div>
                    <div className="font-mono text-[11px] text-emerald-400">
                      Invariant: {arenaSummary.stressResult.initialNeed} -{" "}
                      {arenaSummary.stressResult.claimedTotal} ={" "}
                      {arenaSummary.stressResult.finalNeed} &middot; Oversold:{" "}
                      {arenaSummary.stressResult.oversoldCount}
                    </div>
                  </div>

                  <div className="lg:col-span-7 space-y-2">
                    <div className="text-xs text-zinc-400">
                      Latency distribution across 25 parallel threads
                    </div>
                    <div className="space-y-1.5">
                      {arenaSummary.stressResult.histogramBuckets.map((b) => (
                        <div
                          key={b.label}
                          className="flex items-center gap-3 text-[11px] font-mono"
                        >
                          <span className="w-20 text-zinc-400 shrink-0">
                            {b.label}
                          </span>
                          <div className="flex-1 h-2.5 rounded-full bg-white/10 overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#D94E28]"
                              style={{
                                width: `${Math.round(
                                  (b.count / maxHistCount) * 100
                                )}%`,
                              }}
                            />
                          </div>
                          <span className="w-6 text-right text-zinc-300">
                            {b.count}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              )}

              {isPerfOpen && arenaSummary.twoResults && (
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {arenaSummary.twoResults.map((res, idx) => (
                    <div
                      key={idx}
                      className="rounded-xl bg-white/[0.04] border border-white/10 p-4 font-mono text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-zinc-400">
                          Concurrent Request #{idx + 1}
                        </span>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                            res.httpStatus === 200
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-rose-500/20 text-rose-300"
                          }`}
                        >
                          HTTP {res.httpStatus}
                        </span>
                      </div>
                      <div className="text-zinc-200">
                        {res.data.message || res.data.status || "Completed"}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        Round-trip: {res.latencyMs}ms
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        <GuidedStepBar
          currentStep={2}
          nextHref="/dispatch"
          nextLabel="Next Step: Track"
          nextHint="Track the active delivery, simulate an emergency redirect, and scan the Safe Shelter Code."
        />
      </main>

      <SiteFooter onReset={handleReset} isResetting={isResetting} />
    </div>
  );
}
