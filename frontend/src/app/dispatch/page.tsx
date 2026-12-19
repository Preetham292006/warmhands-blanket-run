"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { motion } from "framer-motion";
import { QRCodeSVG } from "qrcode.react";
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Check,
  CheckCircle2,
  ChevronDown,
  Clock,
  ExternalLink,
  History,
  Loader2,
  Lock,
  MapPin,
  PackageCheck,
  PauseCircle,
  PlayCircle,
  QrCode,
  RefreshCw,
  Route,
  ShieldCheck,
  Sparkles,
  Trash2,
  Truck,
  Wallet,
} from "lucide-react";
import { TopBar } from "@/components/TopBar";
import { SiteFooter } from "@/components/SiteFooter";
import { VoiceBriefButton } from "@/components/VoiceBriefButton";
import { TranslateNoteBar } from "@/components/TranslateNoteBar";
import { GuidedStepBar } from "@/components/GuidedStepBar";
import { WhyShelterChips } from "@/components/WhyShelterChips";
import { HonestyBadges } from "@/components/HonestyBadges";
import BlurText from "@/components/fx/BlurText";
import BorderBeam from "@/components/fx/BorderBeam";
import ClickSpark, { type ClickSparkHandle } from "@/components/fx/ClickSpark";
import TiltedCard from "@/components/fx/TiltedCard";
import {
  AuditVerifyResult,
  DashboardData,
  DecisionExplanation,
  DispatchRecord,
  EscalationResult,
  QueueHealth,
  fetchDashboard,
  fetchQueueHealth,
  performDispatchAction,
  purgeDlq,
  resetDemoState,
  setSafetyMode,
  simulateDispatchTimeout,
  subscribeEmailAlerts,
  triggerDlqTest,
  verifyAuditChain,
} from "@/lib/api";

const PUBLIC_ORIGIN = "https://main.d3rg44erd9tgz9.amplifyapp.com";

const STAGES = [
  { step: 1, label: "Packed", shortLabel: "Packed", icon: PackageCheck },
  { step: 2, label: "Claimed", shortLabel: "Claimed", icon: ShieldCheck },
  { step: 3, label: "On the Way", shortLabel: "Transit", icon: Truck },
  { step: 4, label: "Delivered", shortLabel: "Done", icon: CheckCircle2 },
];

const FINOPS_ROWS = [
  {
    service: "API Gateway (HTTP API v2)",
    usage: "40,000 requests",
    freeTier: "$0.00",
    postFree: "$0.04",
  },
  {
    service: "AWS Lambda (API + SQS Worker)",
    usage: "50,000 invocations (512 MB)",
    freeTier: "$0.00",
    postFree: "$0.11",
  },
  {
    service: "Amazon S3 (Uploads & Static Assets)",
    usage: "10,000 PUT + 2 GB storage",
    freeTier: "$0.00",
    postFree: "$0.10",
  },
  {
    service: "Amazon Rekognition (DetectLabels)",
    usage: "10,000 photo inspections",
    freeTier: "$5.00 (5k free/mo)",
    postFree: "$10.00",
  },
  {
    service: "DynamoDB On-Demand (TransactWriteItems)",
    usage: "40,000 WCU + 100,000 RCU",
    freeTier: "$0.00",
    postFree: "$0.13",
  },
  {
    service: "Amazon SQS + DLQ + SNS",
    usage: "20,000 async dispatch alerts",
    freeTier: "$0.00",
    postFree: "$0.02",
  },
  {
    service: "AWS Amplify Hosting",
    usage: "Static SPA (~2 GB egress)",
    freeTier: "$0.00",
    postFree: "$0.30",
  },
];

function formatSigned(val: number | undefined | null, decimals = 1): string {
  const num = Number(val ?? 0);
  const factor = Math.pow(10, decimals);
  const rounded = Math.round(num * factor) / factor;
  if (Object.is(rounded, -0)) return "0";
  return rounded >= 0 ? `+${rounded}` : `${rounded}`;
}

const LANG_LABEL_MAP: Record<string, string> = {
  en: "English",
  te: "తెలుగు",
  hi: "हिन्दी",
};

const SAFETY_REASONS = [
  "Heavy Rain",
  "Roadblock",
  "After-Hours Safety",
] as const;

function formatResponseTime(dispatch: DispatchRecord | null): string {
  if (!dispatch) return "Demo run";
  const startRaw = dispatch.createdAt || dispatch.claimedAt || dispatch.timestamp;
  const endRaw = dispatch.deliveredAt || dispatch.timestamp;
  const sMs = startRaw ? Date.parse(startRaw) : NaN;
  const eMs = endRaw ? Date.parse(endRaw) : NaN;
  if (!Number.isNaN(sMs) && !Number.isNaN(eMs) && eMs >= sMs) {
    const mins = Math.max(1, Math.round((eMs - sMs) / 60000));
    return `${mins} min`;
  }
  return "Demo run · <1 min";
}

function getStageNumber(dispatch: DispatchRecord | null): number {
  if (!dispatch) return 1;
  if (dispatch.status === "DELIVERED") return 4;
  if (typeof dispatch.stage === "number" && dispatch.stage >= 1) {
    return Math.min(4, dispatch.stage);
  }
  if (dispatch.status === "IN_TRANSIT" || dispatch.status === "REROUTED")
    return 3;
  if (dispatch.status === "CLAIMED") return 2;
  return 1;
}

function getFriendlyEventTitle(ev: DispatchRecord): string {
  switch (ev.eventType) {
    case "DISPATCH_CLAIMED":
    case "BATCH_CLAIMED":
      return `Volunteer claimed ${ev.quantity ?? ""} warm items for ${
        ev.shelterName || ev.route
      }`.trim();
    case "STAGE_ADVANCED":
      return `Delivery moved to ${ev.status || "next stage"} (${
        ev.shelterName || ev.route
      })`;
    case "MID_ROUTE_REROUTE":
    case "REROUTED":
      return `Emergency redirect: ${ev.route}`;
    case "WARDEN_QR_DELIVERED":
      return `Shelter warden confirmed delivery via QR (${
        ev.shelterName || ev.route
      })`;
    case "ESC_TIMEOUT_RELEASED":
      return `Ghost-volunteer timeout: lock released back to queue (${ev.route})`;
    case "ASYNC_SNS_DISPATCHED":
      return `Background SNS alert delivered for ${
        ev.shelterName || ev.route
      }`;
    default:
      return `${ev.eventType.replaceAll("_", " ")} · ${ev.route}`;
  }
}

export default function TrackDeliveryPage() {
  const sparkRef = useRef<ClickSparkHandle | null>(null);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [selectedDispatchId, setSelectedDispatchId] = useState<string>("");
  const [activeTab, setActiveTab] = useState<"history" | "alerts" | "cost">(
    "history"
  );
  const [safetyReason, setSafetyReason] = useState<string>("Heavy Rain");
  const [isTogglingSafety, setIsTogglingSafety] = useState(false);
  const [isJudgeOpen, setIsJudgeOpen] = useState(false);

  const [lastRedirect, setLastRedirect] = useState<DecisionExplanation | null>(
    null
  );
  const [auditVerify, setAuditVerify] = useState<AuditVerifyResult | null>(
    null
  );
  const [queueHealth, setQueueHealth] = useState<QueueHealth | null>(null);

  const [isLoading, setIsLoading] = useState(true);
  const [isActing, setIsActing] = useState<
    "advance" | "reroute" | "timeout" | null
  >(null);
  const [escalationResult, setEscalationResult] =
    useState<EscalationResult | null>(null);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [subEmail, setSubEmail] = useState("");
  const [isSubscribing, setIsSubscribing] = useState(false);
  const [subMessage, setSubMessage] = useState<string | null>(null);
  const [isVerifyingAudit, setIsVerifyingAudit] = useState(false);
  const [isQueueActing, setIsQueueActing] = useState<
    "refresh" | "test" | "purge" | null
  >(null);
  const [isResetting, setIsResetting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [queueNotice, setQueueNotice] = useState<string | null>(null);

  const loadAll = useCallback(async (preferredId?: string) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const [{ data }, qh] = await Promise.all([
        fetchDashboard(),
        fetchQueueHealth().catch(() => null),
      ]);
      setDashboard(data);
      if (qh) setQueueHealth(qh);

      const list = data.dispatches ?? [];
      setSelectedDispatchId((prev) => {
        if (preferredId && list.some((d) => d.dispatchId === preferredId)) {
          return preferredId;
        }
        if (prev && list.some((d) => d.dispatchId === prev)) {
          return prev;
        }
        return list[0]?.dispatchId || "";
      });
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to load deliveries"
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  const dispatches = useMemo(() => dashboard?.dispatches ?? [], [dashboard]);
  const auditLogs = useMemo(() => dashboard?.auditLogs ?? [], [dashboard]);

  const selectedDispatch = useMemo(
    () =>
      dispatches.find((d) => d.dispatchId === selectedDispatchId) ??
      dispatches[0] ??
      null,
    [dispatches, selectedDispatchId]
  );

  const activeExplanation =
    lastRedirect ?? selectedDispatch?.decisionExplanation ?? null;

  const currentStage = getStageNumber(selectedDispatch);
  const isDelivered = selectedDispatch?.status === "DELIVERED";
  const isClaimed =
    selectedDispatch?.status === "CLAIMED" ||
    selectedDispatch?.status === "BATCH_CLAIMED";

  const pickupWindowLabel = useMemo(() => {
    if (!isClaimed || !selectedDispatch?.claimExpiresAt) return null;
    const expMs = Date.parse(selectedDispatch.claimExpiresAt);
    if (Number.isNaN(expMs)) return null;
    const remSec = Math.max(0, Math.floor((expMs - nowMs) / 1000));
    const mins = Math.floor(remSec / 60);
    const secs = remSec % 60;
    return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }, [isClaimed, selectedDispatch?.claimExpiresAt, nowMs]);

  const qrPath = selectedDispatch?.dispatchId
    ? `/handoff/?id=${encodeURIComponent(
        selectedDispatch.dispatchId
      )}&token=${encodeURIComponent(selectedDispatch.handoffToken || "")}`
    : "/handoff/";
  const qrFullUrl = `${PUBLIC_ORIGIN}${qrPath}`;

  async function handleReset() {
    setIsResetting(true);
    setErrorMsg(null);
    setLastRedirect(null);
    setEscalationResult(null);
    setAuditVerify(null);
    setQueueNotice(null);
    setSubMessage(null);
    try {
      await resetDemoState();
      await loadAll();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Reset failed");
    } finally {
      setIsResetting(false);
    }
  }

  async function handleSimulateTimeout() {
    if (!selectedDispatch?.dispatchId) return;
    setIsActing("timeout");
    setErrorMsg(null);
    try {
      const res = await simulateDispatchTimeout(selectedDispatch.dispatchId);
      setEscalationResult(res);
      await loadAll(selectedDispatch.dispatchId);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Timeout escalation failed"
      );
    } finally {
      setIsActing(null);
    }
  }

  async function handleSubscribeEmail(e: React.FormEvent) {
    e.preventDefault();
    if (!subEmail.trim()) return;
    setIsSubscribing(true);
    setSubMessage(null);
    setErrorMsg(null);
    try {
      const res = await subscribeEmailAlerts(subEmail.trim());
      setSubMessage(res.message);
      setSubEmail("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Subscription failed");
    } finally {
      setIsSubscribing(false);
    }
  }

  async function handleAction(action: "ADVANCE_STAGE" | "REROUTE") {
    if (!selectedDispatch?.dispatchId) return;
    setIsActing(action === "ADVANCE_STAGE" ? "advance" : "reroute");
    setErrorMsg(null);
    try {
      const res = await performDispatchAction(
        selectedDispatch.dispatchId,
        action
      );
      if (action === "REROUTE" && res.decisionExplanation) {
        setLastRedirect(res.decisionExplanation);
      } else if (action === "ADVANCE_STAGE") {
        setLastRedirect(null);
        if (res.dispatch?.status === "DELIVERED") {
          setTimeout(() => sparkRef.current?.spark(), 120);
        }
      }
      await loadAll(selectedDispatch.dispatchId);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Delivery action failed"
      );
    } finally {
      setIsActing(null);
    }
  }

  async function handleVerifyLedger() {
    setIsVerifyingAudit(true);
    setErrorMsg(null);
    try {
      const res = await verifyAuditChain();
      setAuditVerify(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Tamper check failed");
    } finally {
      setIsVerifyingAudit(false);
    }
  }

  async function handleRefreshQueue() {
    setIsQueueActing("refresh");
    setQueueNotice(null);
    try {
      const qh = await fetchQueueHealth();
      setQueueHealth(qh);
    } finally {
      setIsQueueActing(null);
    }
  }

  async function handleTestDlq() {
    setIsQueueActing("test");
    setQueueNotice(null);
    try {
      const res = await triggerDlqTest();
      setQueueNotice(
        `Sent failing test alert (${res.testId}). It will retry 3 times (~30s) and land safely in the Failed-Alert Box.`
      );
      const qh = await fetchQueueHealth();
      setQueueHealth(qh);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "DLQ test failed");
    } finally {
      setIsQueueActing(null);
    }
  }

  async function handlePurgeDlq() {
    setIsQueueActing("purge");
    setQueueNotice(null);
    try {
      const qh = await purgeDlq();
      setQueueHealth(qh);
      setQueueNotice("Backup Box cleared cleanly.");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Purge failed");
    } finally {
      setIsQueueActing(null);
    }
  }

  async function handleToggleSafetyPause(nextPaused: boolean) {
    setIsTogglingSafety(true);
    setErrorMsg(null);
    try {
      await setSafetyMode(nextPaused, nextPaused ? safetyReason : "");
      await loadAll(selectedDispatch?.dispatchId);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Could not update safety switch"
      );
    } finally {
      setIsTogglingSafety(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F7] text-slate-900">
      <TopBar onReset={handleReset} isResetting={isResetting} />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-12 space-y-8">
        {dashboard?.safetyMode?.paused && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs sm:text-sm text-amber-950 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 font-medium">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              <span>
                Pickups are paused right now ({dashboard.safetyMode.reason || "Safety"}
                ). Open For Judges &amp; Developers below to resume pickups.
              </span>
            </div>
            <button
              type="button"
              disabled={isTogglingSafety}
              onClick={() => handleToggleSafetyPause(false)}
              className="px-3 py-1 rounded-full bg-amber-900 text-white text-xs font-semibold"
            >
              Resume Pickups
            </button>
          </div>
        )}

        <GuidedStepBar currentStep={3} />

        {/* Header + Dispatch Switcher */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div>
            <BlurText
              text="Track & confirm delivery"
              threshold={0.05}
              delay={35}
              className="font-display text-3xl sm:text-4xl font-extrabold text-slate-900 tracking-tight"
            />
            <p className="mt-2 text-sm sm:text-base text-slate-600">
              Follow blankets &amp; jackets in real time, redirect during
              emergencies, or scan the warden QR code on arrival.
            </p>
          </div>

          {dispatches.length > 0 && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2 w-full md:w-auto">
              <label
                htmlFor="dispatch-select"
                className="text-xs font-medium text-slate-500 shrink-0"
              >
                Active delivery
              </label>
              <select
                id="dispatch-select"
                value={selectedDispatch?.dispatchId || ""}
                onChange={(e) => {
                  setSelectedDispatchId(e.target.value);
                  setLastRedirect(null);
                }}
                className="w-full md:w-auto min-h-[44px] rounded-2xl sm:rounded-full border border-[#EAE7E1] bg-white px-4 py-2 text-sm font-medium text-slate-900 shadow-sm focus:outline-none focus:ring-2 focus:ring-[#C2411F]/25"
              >
                {dispatches.map((d) => (
                  <option key={d.dispatchId} value={d.dispatchId}>
                    {d.shelterName || d.route} &middot; {d.quantity ?? 2} warm
                    items &middot; {d.status || "OPEN"}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        {errorMsg && (
          <div className="rounded-2xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
            {errorMsg}
          </div>
        )}

        {/* TOP PRIMARY VIEW: Tracker + Tilted QR Handoff */}
        {isLoading && !selectedDispatch ? (
          <div className="rounded-2xl bg-white border border-[#EAE7E1] p-8 text-sm text-slate-500 shadow-card">
            Loading live deliveries...
          </div>
        ) : !selectedDispatch ? (
          <div className="rounded-2xl bg-white border border-[#EAE7E1] p-8 text-center shadow-card">
            <p className="text-sm text-slate-600 mb-4">
              No active deliveries right now. Claim a shelter batch first to
              watch live tracking and QR confirmation.
            </p>
            <Link
              href="/race-lab"
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#D94E28] text-white text-sm font-semibold"
            >
              Go to Volunteer Pickups
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* LEFT: Live Delivery Tracker */}
            <div className="lg:col-span-7 rounded-2xl bg-white border border-[#EAE7E1] p-6 sm:p-7 shadow-card space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="text-xs font-medium text-slate-500">
                    Active Delivery Route
                  </div>
                  <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 mt-0.5">
                    {selectedDispatch.originHostel || "Hostel-A"} →{" "}
                    {selectedDispatch.shelterName || selectedDispatch.route}
                  </h2>
                  <div className="mt-1.5 text-sm text-slate-600">
                    Volunteer:{" "}
                    <strong className="text-slate-900">
                      {selectedDispatch.volunteerName || "Campus Volunteer"}
                    </strong>{" "}
                    &middot; {selectedDispatch.quantity ?? 2} blankets &amp;
                    jackets
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {pickupWindowLabel && (
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-xs font-semibold">
                      <Clock className="w-3.5 h-3.5" />
                      Pickup window: {pickupWindowLabel} left
                    </span>
                  )}
                  <motion.span
                    layout
                    key={isDelivered ? "all-set" : "urgent"}
                    initial={{ scale: 0.94, opacity: 0.8 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={{ duration: 0.35 }}
                    className={`px-3 py-1 rounded-full text-xs font-semibold border ${
                      isDelivered
                        ? "bg-emerald-50 text-emerald-700 border-emerald-200"
                        : "bg-rose-50 text-rose-700 border-rose-200"
                    }`}
                  >
                    {isDelivered ? "All Set" : "Urgent Tonight"}
                  </motion.span>
                </div>
              </div>

              {/* Animated Glowing SVG Route Arc between Hostel Pin & Shelter Pin */}
              <div className="rounded-2xl bg-[#FAF9F7] border border-[#EAE7E1] px-4 py-3">
                <div className="flex items-center justify-between text-xs font-semibold text-slate-700 mb-1">
                  <span className="inline-flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-slate-500" />
                    {selectedDispatch.originHostel || "Hostel-A"}
                  </span>
                  <span className="inline-flex items-center gap-1.5 text-[#D94E28]">
                    <MapPin className="w-3.5 h-3.5" />
                    {selectedDispatch.shelterName || "Shelter"}
                  </span>
                </div>
                <svg
                  viewBox="0 0 400 36"
                  className="w-full h-7 overflow-visible"
                  aria-hidden="true"
                >
                  <path
                    d="M 16 26 Q 200 2 384 26"
                    fill="none"
                    stroke="#E2DFD7"
                    strokeWidth="2.5"
                    strokeDasharray="6 6"
                  />
                  <motion.path
                    d="M 16 26 Q 200 2 384 26"
                    fill="none"
                    stroke={isDelivered ? "#059669" : "#D94E28"}
                    strokeWidth="2.5"
                    strokeDasharray="6 6"
                    initial={{ pathLength: 0.25 }}
                    animate={{
                      pathLength: currentStage / 4,
                    }}
                    transition={{ duration: 0.6 }}
                  />
                  <circle cx="16" cy="26" r="4.5" fill="#0F172A" />
                  <circle
                    cx="384"
                    cy="26"
                    r="4.5"
                    fill={isDelivered ? "#059669" : "#D94E28"}
                  />
                </svg>
              </div>

              {/* Animated 4-Stage Horizontal Progress Track */}
              <div className="pt-1">
                <div className="relative">
                  <div className="absolute top-5 left-6 right-6 h-1 bg-slate-100 rounded-full" />
                  <motion.div
                    initial={{ width: "0%" }}
                    animate={{
                      width: `${Math.max(
                        0,
                        ((currentStage - 1) / (STAGES.length - 1)) * 100
                      )}%`,
                    }}
                    transition={{ duration: 0.45 }}
                    className="absolute top-5 left-6 h-1 bg-emerald-500 rounded-full max-w-[calc(100%-3rem)]"
                  />

                  <div className="relative grid grid-cols-4 gap-2">
                    {STAGES.map((s) => {
                      const Icon = s.icon;
                      const done = currentStage >= s.step;
                      const active = currentStage === s.step;
                      return (
                        <div
                          key={s.step}
                          className="flex flex-col items-center text-center"
                        >
                          <div
                            className={`w-10 h-10 rounded-full border-2 flex items-center justify-center transition-colors ${
                              done
                                ? "bg-emerald-600 border-emerald-600 text-white"
                                : "bg-white border-slate-200 text-slate-400"
                            } ${
                              active && !isDelivered
                                ? "ring-4 ring-emerald-100"
                                : ""
                            }`}
                          >
                            <Icon className="w-4 h-4" />
                          </div>
                          <span
                            className={`mt-2 text-[11px] sm:text-xs font-semibold ${
                              done ? "text-slate-900" : "text-slate-400"
                            }`}
                          >
                            <span className="sm:hidden">{s.shortLabel}</span>
                            <span className="hidden sm:inline">{s.label}</span>
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* 3-Check Safe Close Checklist */}
              <div className="rounded-2xl bg-[#FAF9F7] border border-[#EAE7E1] p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-slate-700">
                    3-Check Safe Close Checklist
                  </span>
                  <span
                    className={`text-[11px] font-semibold ${
                      isDelivered ? "text-emerald-700" : "text-amber-700"
                    }`}
                  >
                    {isDelivered
                      ? "All 3 passed — shelter marked All Set"
                      : "Waiting for shelter confirmation"}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    { label: "Warm item photo checked", done: true },
                    { label: "Safe Shelter Code matched", done: isDelivered },
                    {
                      label: "Shelter count updated & receipt locked",
                      done: isDelivered,
                    },
                  ].map((chk) => (
                    <div
                      key={chk.label}
                      className={`rounded-xl border px-3 py-2 flex items-center gap-2 text-xs font-medium transition-colors ${
                        chk.done
                          ? "bg-emerald-50/70 border-emerald-200 text-emerald-800"
                          : "bg-white border-[#EAE7E1] text-slate-600"
                      }`}
                    >
                      {chk.done ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                      ) : (
                        <Clock className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                      )}
                      <span>{chk.label}</span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Final Shareable Rescue Receipt Card when DELIVERED */}
              {isDelivered && (
                <ClickSpark
                  ref={sparkRef}
                  sparkColor={["#059669", "#10B981", "#F59E0B"]}
                  sparkCount={18}
                  sparkRadius={30}
                  duration={500}
                >
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-2xl bg-emerald-50/60 border border-emerald-200 p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="inline-flex items-center gap-2 text-xs font-bold text-emerald-800">
                        <ShieldCheck className="w-4 h-4 text-emerald-600" />
                        Verified Rescue Receipt
                      </div>
                      <span className="font-mono text-[11px] px-2.5 py-0.5 rounded-full bg-white border border-emerald-200 text-emerald-800">
                        {selectedDispatch.receiptId || selectedDispatch.dispatchId}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
                      <div className="rounded-xl bg-white border border-emerald-100 p-2.5">
                        <div className="text-slate-500">From</div>
                        <div className="font-semibold text-slate-900 mt-0.5">
                          {selectedDispatch.originHostel || "Hostel-C"}
                        </div>
                      </div>
                      <div className="rounded-xl bg-white border border-emerald-100 p-2.5">
                        <div className="text-slate-500">Volunteer</div>
                        <div className="font-semibold text-slate-900 mt-0.5">
                          {selectedDispatch.volunteerName || "Campus Volunteer"}
                        </div>
                      </div>
                      <div className="rounded-xl bg-white border border-emerald-100 p-2.5">
                        <div className="text-slate-500">Total Time</div>
                        <div className="font-semibold text-emerald-700 mt-0.5">
                          {formatResponseTime(selectedDispatch)}
                        </div>
                      </div>
                      <div className="rounded-xl bg-white border border-emerald-100 p-2.5">
                        <div className="text-slate-500">Confirm Language</div>
                        <div className="font-semibold text-slate-900 mt-0.5">
                          {LANG_LABEL_MAP[selectedDispatch.handoffLanguage || "en"] ||
                            "English"}
                        </div>
                      </div>
                    </div>

                    <VoiceBriefButton
                      label="Play Receipt Summary:"
                      textEn={`Rescue receipt verified for ${selectedDispatch.shelterName}. ${selectedDispatch.quantity ?? 2} warm items delivered by ${selectedDispatch.volunteerName || "our volunteer"} in ${formatResponseTime(selectedDispatch)}.`}
                    />
                  </motion.div>
                </ClickSpark>
              )}

              {/* Primary Actions */}
              <div className="pt-2 space-y-3">
                <div className="flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3">
                  <button
                    type="button"
                    disabled={isDelivered || isActing !== null}
                    onClick={() => handleAction("ADVANCE_STAGE")}
                    className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold transition-colors"
                  >
                    {isActing === "advance" ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Updating...
                      </>
                    ) : isDelivered ? (
                      <>
                        <CheckCircle2 className="w-4 h-4" />
                        Already Delivered
                      </>
                    ) : (
                      <>
                        Move to Next Stage
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={isDelivered || isActing !== null}
                    onClick={() => handleAction("REROUTE")}
                    className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-[#FFF2EE] hover:bg-[#FCE2D9] border border-[#F7CFC1] disabled:opacity-50 text-[#B83E1D] text-xs sm:text-sm font-semibold transition-colors"
                  >
                    {isActing === "reroute" ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" />
                        Redirecting...
                      </>
                    ) : (
                      <>
                        <Route className="w-4 h-4" />
                        Test: Move to a More Urgent Shelter
                      </>
                    )}
                  </button>

                  {isClaimed && (
                    <button
                      type="button"
                      disabled={isActing !== null}
                      onClick={handleSimulateTimeout}
                      className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-amber-50 hover:bg-amber-100 border border-amber-200 disabled:opacity-50 text-amber-900 text-xs sm:text-sm font-semibold transition-colors"
                    >
                      {isActing === "timeout" ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" />
                          Releasing lock...
                        </>
                      ) : (
                        <>
                          <Clock className="w-4 h-4" />
                          Test: Volunteer Never Showed Up
                        </>
                      )}
                    </button>
                  )}
                </div>

                <p className="text-xs text-slate-500">
                  Redirects live if another shelter spikes overnight, or releases
                  stale claims automatically after 20 minutes.
                </p>

                {/* Escalation Alert Card */}
                {escalationResult && (
                  <motion.div
                    initial={{ opacity: 0, y: 8 }}
                    animate={{ opacity: 1, y: 0 }}
                    className="rounded-2xl bg-amber-50 border border-amber-300 p-4 space-y-3"
                  >
                    <div className="flex items-center gap-2 text-xs font-bold text-amber-900">
                      <AlertTriangle className="w-4 h-4 text-amber-700" />
                      Ghost-Volunteer Timeout Escalation Triggered
                    </div>
                    <p className="text-sm text-amber-950 leading-relaxed">
                      {escalationResult.message}
                    </p>
                    <VoiceBriefButton
                      label="Play Urgent Voice Alert:"
                      textEn={escalationResult.voiceSummaryEn}
                      textHi={escalationResult.voiceSummaryHi}
                    />
                  </motion.div>
                )}

                {/* Polly Voice Brief + Live Amazon Translate Shelter Note */}
                <div className="pt-2 space-y-3 border-t border-slate-100">
                  <VoiceBriefButton
                    label="Listen to Delivery Brief:"
                    textEn={`WarmHands pickup for ${selectedDispatch.shelterName || selectedDispatch.route}. ${selectedDispatch.quantity ?? 2} warm blankets and jackets from ${selectedDispatch.originHostel || "Hostel-A"}. Stage is ${selectedDispatch.status}.`}
                  />
                  <TranslateNoteBar
                    sourceText={`Deliver ${selectedDispatch.quantity ?? 2} blankets & jackets to ${selectedDispatch.shelterName || selectedDispatch.route} and scan the warden QR code on arrival.`}
                  />
                </div>
              </div>

              {/* Redirect Decision Card */}
              {activeExplanation && (
                <motion.div
                  initial={{ opacity: 0, y: 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="rounded-2xl bg-[#FAF9F7] border border-[#EAE7E1] p-4 space-y-3"
                >
                  <div className="flex items-center gap-2 text-xs font-semibold text-[#D94E28]">
                    <Sparkles className="w-4 h-4" />
                    Smart Redirect Decision
                  </div>

                  <p className="text-sm text-slate-800 leading-relaxed">
                    {activeExplanation.originStatusLabel === "FULFILLED" ? (
                      <>
                        Original shelter (
                        <strong>{activeExplanation.oldShelterName}</strong>) is
                        already covered, so remaining blankets &amp; jackets
                        routed to{" "}
                        <strong>{activeExplanation.newShelterName}</strong>{" "}
                        (urgency{" "}
                        <strong>{activeExplanation.newUrgency}/100</strong>)
                        &middot; {formatSigned(activeExplanation.detourKm)} km
                        detour (
                        {formatSigned(activeExplanation.etaDeltaMins, 0)} min).
                      </>
                    ) : (
                      <>
                        Redirected from{" "}
                        <strong>{activeExplanation.oldShelterName}</strong> to{" "}
                        <strong>{activeExplanation.newShelterName}</strong>{" "}
                        because urgency jumped to{" "}
                        <strong>{activeExplanation.newUrgency}/100</strong> (
                        {formatSigned(
                          activeExplanation.urgencyDelta ??
                            activeExplanation.newUrgency -
                              activeExplanation.oldUrgency
                        )}{" "}
                        pts) &middot; {formatSigned(activeExplanation.detourKm)}{" "}
                        km extra drive (
                        {formatSigned(activeExplanation.etaDeltaMins, 0)} min).
                      </>
                    )}
                  </p>

                    {/* Why This Shelter? Evidence Chips */}
                    <WhyShelterChips
                      shelterName={activeExplanation.newShelterName}
                      tempC={activeExplanation.effectiveTempC}
                      remainingNeed={
                        activeExplanation.candidatesRanked?.[0]?.remainingNeed ?? 8
                      }
                      distanceKm={Math.max(0.5, Math.abs(activeExplanation.detourKm || 2.1))}
                      etaMins={Math.max(5, Math.abs(activeExplanation.etaDeltaMins || 7))}
                    />

                  {activeExplanation.candidatesRanked?.length > 0 && (
                    <>
                      <div className="hidden md:block overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead>
                            <tr className="border-b border-[#EAE7E1] text-slate-500">
                              <th className="py-1.5 pr-3 font-medium">
                                Candidate Shelter
                              </th>
                              <th className="py-1.5 px-2 font-medium">
                                Urgency
                              </th>
                              <th className="py-1.5 px-2 font-medium">Need</th>
                              <th className="py-1.5 pl-2 font-medium">
                                Detour
                              </th>
                            </tr>
                          </thead>
                          <tbody>
                            {activeExplanation.candidatesRanked
                              .slice(0, 4)
                              .map((cand) => (
                                <tr
                                  key={cand.shelterId}
                                  className="border-b border-[#EAE7E1]/60 last:border-0"
                                >
                                  <td className="py-1.5 pr-3 font-medium text-slate-800">
                                    {cand.name}
                                  </td>
                                  <td className="py-1.5 px-2 text-slate-700">
                                    {cand.urgencyScore}/100
                                  </td>
                                  <td className="py-1.5 px-2 text-slate-600">
                                    {cand.remainingNeed} warm items
                                  </td>
                                  <td className="py-1.5 pl-2 text-slate-600">
                                    {formatSigned(cand.detourKm)} km
                                  </td>
                                </tr>
                              ))}
                          </tbody>
                        </table>
                      </div>

                      <div className="md:hidden space-y-2">
                        {activeExplanation.candidatesRanked
                          .slice(0, 4)
                          .map((cand) => (
                            <div
                              key={cand.shelterId}
                              className="rounded-xl bg-white border border-[#EAE7E1] p-3 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="min-w-0">
                                <div className="font-semibold text-slate-900 truncate">
                                  {cand.name}
                                </div>
                                <div className="text-slate-500 mt-0.5">
                                  {cand.remainingNeed} warm items &middot;{" "}
                                  {formatSigned(cand.detourKm)} km detour
                                </div>
                              </div>
                              <span className="font-bold text-slate-800 shrink-0">
                                {cand.urgencyScore}/100
                              </span>
                            </div>
                          ))}
                      </div>
                    </>
                  )}
                </motion.div>
              )}
            </div>

            {/* RIGHT: Safe Shelter Code QR Card */}
            <div id="warden-qr" className="lg:col-span-5">
              <TiltedCard
                containerWidth="100%"
                imageWidth="100%"
                containerHeight={420}
                imageHeight={420}
                rotateAmplitude={6}
                scaleOnHover={1.01}
                glare={0.14}
                glareColor="#D94E28"
                flipOnClick={false}
                showTooltip={false}
                radius={18}
              >
                <div className="relative h-full w-full rounded-[18px] bg-white border border-[#EAE7E1] p-6 shadow-card flex flex-col items-center justify-between text-center overflow-hidden">
                  <BorderBeam
                    duration={9}
                    colorFrom="#D94E28"
                    colorTo="#10B981"
                    borderWidth={1.2}
                  />

                  <div className="relative z-10 w-full flex flex-col items-center">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-slate-100 text-slate-700 text-xs font-semibold mb-2.5">
                      <QrCode className="w-3.5 h-3.5" />
                      Safe Shelter Code
                    </div>

                    <h3 className="font-display text-lg font-bold text-slate-900">
                      Shelter staff scan this on arrival
                    </h3>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Works on any phone camera — no app login needed.
                    </p>

                    <div className="mt-3 grid grid-cols-3 gap-2 w-full text-[11px] text-slate-600">
                      <div className="rounded-xl bg-[#FAF9F7] border border-[#EAE7E1] px-2 py-1.5">
                        <strong className="text-slate-900">1.</strong> Scan
                        phone
                      </div>
                      <div className="rounded-xl bg-[#FAF9F7] border border-[#EAE7E1] px-2 py-1.5">
                        <strong className="text-slate-900">2.</strong> Language
                      </div>
                      <div className="rounded-xl bg-[#FAF9F7] border border-[#EAE7E1] px-2 py-1.5">
                        <strong className="text-slate-900">3.</strong> Tap
                        Received
                      </div>
                    </div>
                  </div>

                  <div className="relative z-10 p-3.5 rounded-2xl bg-white border border-[#EAE7E1] shadow-sm">
                    <QRCodeSVG
                      value={qrFullUrl}
                      size={184}
                      bgColor="#FFFFFF"
                      fgColor="#0F172A"
                      level="M"
                    />
                  </div>

                  <div className="relative z-10 flex flex-col items-center gap-2 w-full">
                    <Link
                      href={qrPath}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full sm:w-auto min-h-[44px] inline-flex items-center justify-center gap-1.5 px-5 py-2 rounded-full border border-[#EAE7E1] bg-[#FAF9F7] hover:bg-slate-100 text-xs font-semibold text-slate-800 transition-colors"
                    >
                      Open Mobile View
                      <ExternalLink className="w-3.5 h-3.5" />
                    </Link>

                    <p className="text-[11px] text-slate-500">
                      Works in English, తెలుగు, and हिन्दी &mdash; no app
                      required.
                    </p>
                  </div>
                </div>
              </TiltedCard>
            </div>
          </div>
        )}

        {/* FOR JUDGES & DEVELOPERS: Collapsible Safety Controls & Verification Tabs */}
        <section className="space-y-4">
          <div className="rounded-2xl bg-white border border-[#EAE7E1] p-5 shadow-card">
            <button
              type="button"
              onClick={() => setIsJudgeOpen((v) => !v)}
              className="w-full flex flex-wrap items-center justify-between gap-3 text-left"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                  <Lock className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-display text-base sm:text-lg font-bold text-slate-900">
                    For Judges &amp; Developers
                  </h2>
                  <p className="text-xs text-slate-500">
                    Tamper-Proof Receipt Book, Backup Box for Failed Alerts, Safety Pause Switch, and Cost Estimate.
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-3">
                <HonestyBadges
                  sheltersCount={dashboard?.shelters?.length || 5}
                  weatherSource={dashboard?.weather?.source}
                />
                <ChevronDown
                  className={`w-5 h-5 text-slate-500 transition-transform ${
                    isJudgeOpen ? "rotate-180" : ""
                  }`}
                />
              </div>
            </button>

            {isJudgeOpen && (
              <div className="mt-6 pt-5 border-t border-[#EAE7E1] space-y-6">
                {/* Volunteer Safety Pause Control */}
                <div className="rounded-2xl bg-[#FAF9F7] border border-[#EAE7E1] p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
                  <div>
                    <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                      <AlertTriangle className="w-4 h-4 text-amber-600" />
                      Safety Mode: Pause Pickups
                    </div>
                    <p className="text-xs text-slate-600 mt-0.5">
                      Freeze volunteer batch claims during heavy rain or roadblocks while still letting donors save pledges.
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <select
                      aria-label="Safety pause reason"
                      value={safetyReason}
                      onChange={(e) => setSafetyReason(e.target.value)}
                      className="min-h-[40px] rounded-full border border-[#EAE7E1] bg-white px-3.5 py-1.5 text-xs font-medium text-slate-800"
                    >
                      {SAFETY_REASONS.map((r) => (
                        <option key={r} value={r}>
                          {r}
                        </option>
                      ))}
                    </select>
                    {dashboard?.safetyMode?.paused ? (
                      <button
                        type="button"
                        disabled={isTogglingSafety}
                        onClick={() => handleToggleSafetyPause(false)}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                      >
                        <PlayCircle className="w-3.5 h-3.5" />
                        Resume Pickups
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={isTogglingSafety}
                        onClick={() => handleToggleSafetyPause(true)}
                        className="min-h-[40px] inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-amber-600 hover:bg-amber-700 text-white text-xs font-semibold"
                      >
                        <PauseCircle className="w-3.5 h-3.5" />
                        Pause Pickups
                      </button>
                    )}
                  </div>
                </div>

          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div>
              <h3 className="font-display text-lg font-bold text-slate-900 tracking-tight">
                Verification &amp; System Health
              </h3>
              <p className="text-xs text-slate-500">
                Inspect tamper-proof receipts, failed-alert backup queue, and AWS running cost estimates.
              </p>
            </div>

            {/* 3-Tab Segmented Switcher */}
            <div className="grid grid-cols-3 w-full md:w-auto md:inline-flex items-center p-1 rounded-2xl md:rounded-full bg-white border border-[#EAE7E1] shadow-sm self-start">
              {(
                [
                  {
                    id: "history",
                    label: "Tamper-Proof Receipt Book",
                    shortLabel: "Receipts",
                    icon: History,
                  },
                  {
                    id: "alerts",
                    label: "Backup Box for Failed Alerts",
                    shortLabel: "Backup Box",
                    icon: AlertTriangle,
                  },
                  {
                    id: "cost",
                    label: "Running Cost Estimate",
                    shortLabel: "Cost",
                    icon: Wallet,
                  },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative min-h-[44px] px-2 sm:px-3.5 py-2 rounded-xl md:rounded-full text-xs font-semibold transition-colors flex items-center justify-center gap-1.5 ${
                      active
                        ? "text-slate-900"
                        : "text-slate-500 hover:text-slate-800"
                    }`}
                  >
                    {active && (
                      <motion.span
                        layoutId="dispatch-proof-tab"
                        transition={{
                          type: "spring",
                          stiffness: 380,
                          damping: 32,
                        }}
                        className="absolute inset-0 rounded-xl md:rounded-full bg-[#FAF9F7] border border-[#EAE7E1]"
                      />
                    )}
                    <Icon className="w-3.5 h-3.5 relative z-10 shrink-0" />
                    <span className="relative z-10 whitespace-nowrap md:hidden">
                      {tab.shortLabel}
                    </span>
                    <span className="relative z-10 whitespace-nowrap hidden md:inline">
                      {tab.label}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* TAB 1: Delivery History */}
          {activeTab === "history" && (
            <div className="rounded-2xl bg-white border border-[#EAE7E1] p-6 shadow-card space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Tamper-Proof Receipt Book
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Every pickup, redirect, and delivery is linked with a
                    SHA-256 fingerprint so nothing can be secretly altered.
                  </p>
                </div>

                <button
                  type="button"
                  disabled={isVerifyingAudit}
                  onClick={handleVerifyLedger}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-slate-900 hover:bg-slate-800 disabled:opacity-50 text-white text-xs font-semibold transition-colors"
                >
                  {isVerifyingAudit ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                  )}
                  Check Nothing Changed
                </button>
              </div>

              {auditVerify && (
                <div
                  className={`rounded-xl border px-4 py-3 text-xs sm:text-sm flex flex-wrap items-center justify-between gap-2 ${
                    auditVerify.valid
                      ? "bg-emerald-50 border-emerald-200 text-emerald-900"
                      : "bg-rose-50 border-rose-200 text-rose-900"
                  }`}
                >
                  <span className="font-semibold">
                    {auditVerify.valid
                      ? `Verified: ${auditVerify.blocksChecked} records untouched`
                      : `Mismatch detected at block #${auditVerify.brokenAtSeq}`}
                  </span>
                  <span className="font-mono text-[11px] opacity-80">
                    Head: {auditVerify.headHash?.slice(0, 18)}...
                  </span>
                </div>
              )}

              <div className="divide-y divide-[#EAE7E1]">
                {auditLogs.slice(0, 12).map((ev, i) => (
                  <div
                    key={ev.auditId || `${ev.eventType}-${i}`}
                    className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-slate-900">
                        {getFriendlyEventTitle(ev)}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>{ev.clockIst || ev.timestamp}</span>
                        {ev.eventHash && (
                          <span className="font-mono text-[11px] text-slate-400">
                            sha256:{ev.eventHash.slice(0, 14)}
                          </span>
                        )}
                      </div>
                    </div>

                    <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-100 text-slate-700 text-[11px] font-medium shrink-0 self-start sm:self-center">
                      {ev.deliveryStatus || "Logged"}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* TAB 2: Background Alerts (Safety Net) */}
          {activeTab === "alerts" && (
            <div className="rounded-2xl bg-white border border-[#EAE7E1] p-6 shadow-card space-y-6">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Backup Box for Failed Alerts
                  </h3>
                  <p className="text-xs sm:text-sm text-slate-600 mt-1">
                    If an alert fails 3 times, it waits safely here instead of
                    crashing the app.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={isQueueActing !== null}
                    onClick={handleTestDlq}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full bg-[#FFF2EE] hover:bg-[#FCE2D9] border border-[#F7CFC1] text-[#B83E1D] text-xs font-semibold"
                  >
                    {isQueueActing === "test" && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    )}
                    Test a Broken Alert
                  </button>

                  <button
                    type="button"
                    disabled={
                      isQueueActing !== null ||
                      ((queueHealth?.dlqMessages ?? 0) === 0 &&
                        (queueHealth?.messagesVisible ?? 0) === 0)
                    }
                    onClick={handlePurgeDlq}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#EAE7E1] bg-white hover:bg-slate-50 disabled:opacity-45 text-slate-700 text-xs font-semibold"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Clear Backup Box
                  </button>

                  <button
                    type="button"
                    disabled={isQueueActing !== null}
                    onClick={handleRefreshQueue}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-full border border-[#EAE7E1] bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
                  >
                    <RefreshCw
                      className={`w-3.5 h-3.5 ${
                        isQueueActing === "refresh" ? "animate-spin" : ""
                      }`}
                    />
                    Refresh
                  </button>
                </div>
              </div>

              {queueNotice && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 px-4 py-3 text-xs text-amber-900">
                  {queueNotice}
                </div>
              )}

              {/* Visual Pipeline Diagram with Animated Flowing Packet Dots */}
              <div className="rounded-2xl bg-[#0B0A09] text-white border border-white/10 p-5">
                <div className="grid grid-cols-1 md:grid-cols-7 items-center gap-2 text-xs font-semibold">
                  <div className="md:col-span-1 rounded-xl bg-white/10 border border-white/15 px-3 py-2.5 text-center">
                    1. Saved
                  </div>

                  <div className="hidden md:flex items-center justify-center relative h-6">
                    <div className="w-full h-px bg-white/20" />
                    <motion.span
                      animate={{ x: [-18, 18] }}
                      transition={{
                        duration: 1.4,
                        repeat: Infinity,
                        ease: "linear",
                      }}
                      className="w-2 h-2 rounded-full bg-[#F59E0B] absolute"
                    />
                  </div>

                  <div className="md:col-span-1 rounded-xl bg-white/10 border border-white/15 px-3 py-2.5 text-center">
                    2. Queue
                  </div>

                  <div className="hidden md:flex items-center justify-center relative h-6">
                    <div className="w-full h-px bg-white/20" />
                    <motion.span
                      animate={{ x: [-18, 18] }}
                      transition={{
                        duration: 1.4,
                        delay: 0.4,
                        repeat: Infinity,
                        ease: "linear",
                      }}
                      className="w-2 h-2 rounded-full bg-[#D94E28] absolute"
                    />
                  </div>

                  <div className="md:col-span-1 rounded-xl bg-white/10 border border-white/15 px-3 py-2.5 text-center">
                    3. Worker
                  </div>

                  <div className="hidden md:flex items-center justify-center relative h-6">
                    <div className="w-full h-px bg-white/20" />
                    <motion.span
                      animate={{ x: [-18, 18] }}
                      transition={{
                        duration: 1.4,
                        delay: 0.8,
                        repeat: Infinity,
                        ease: "linear",
                      }}
                      className="w-2 h-2 rounded-full bg-emerald-400 absolute"
                    />
                  </div>

                  <div className="md:col-span-1 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 px-3 py-2.5 text-center">
                    4. Alert Sent
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="rounded-xl bg-[#FAF9F7] border border-[#EAE7E1] p-4">
                  <div className="text-xs text-slate-500">Waiting in Queue</div>
                  <div className="mt-1 font-display text-2xl font-bold text-slate-900">
                    {queueHealth?.messagesVisible ?? 0}
                  </div>
                </div>
                <div className="rounded-xl bg-[#FAF9F7] border border-[#EAE7E1] p-4">
                  <div className="text-xs text-slate-500">
                    Currently Sending
                  </div>
                  <div className="mt-1 font-display text-2xl font-bold text-slate-900">
                    {queueHealth?.messagesInFlight ?? 0}
                  </div>
                </div>
                <div className="rounded-xl bg-[#FAF9F7] border border-[#EAE7E1] p-4">
                  <div className="text-xs text-slate-500">
                    Failed-Alert Box (DLQ)
                  </div>
                  <div
                    className={`mt-1 font-display text-2xl font-bold ${
                      (queueHealth?.dlqMessages ?? 0) > 0
                        ? "text-[#D94E28]"
                        : "text-emerald-600"
                    }`}
                  >
                    {queueHealth?.dlqMessages ?? 0}
                  </div>
                </div>
              </div>

              {queueHealth?.lastAsyncSnsMessageId && (
                <div className="font-mono text-[11px] text-slate-500 break-all">
                  Last SNS MessageId: {queueHealth.lastAsyncSnsMessageId}{" "}
                  &middot; Worker: {queueHealth.workerFunction}
                </div>
              )}

              {/* Get Real Alerts on Your Phone (SNS Email + Telegram webhook status) */}
              <div className="rounded-2xl bg-[#FAF9F7] border border-[#EAE7E1] p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Bell className="w-4 h-4 text-[#C2411F]" />
                    <h4 className="font-display text-sm font-bold text-slate-900">
                      Get Real Alerts on Your Phone
                    </h4>
                  </div>
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-semibold border ${
                      queueHealth?.telegramConfigured
                        ? "bg-emerald-50 border-emerald-200 text-emerald-700"
                        : "bg-white border-[#EAE7E1] text-slate-600"
                    }`}
                  >
                    Telegram Bot:{" "}
                    {queueHealth?.telegramConfigured
                      ? "Connected"
                      : "Optional — set env vars"}
                  </span>
                </div>

                <p className="text-xs text-slate-600">
                  Enter your email to subscribe directly to{" "}
                  <span className="font-mono">warmhands-dispatch-alerts</span>{" "}
                  via Amazon SNS for instant pickup &amp; escalation messages.
                </p>

                <form
                  onSubmit={handleSubscribeEmail}
                  className="flex flex-col sm:flex-row gap-2.5"
                >
                  <input
                    type="email"
                    required
                    value={subEmail}
                    onChange={(e) => setSubEmail(e.target.value)}
                    placeholder="volunteer@example.com"
                    className="flex-1 rounded-full border border-[#EAE7E1] bg-white px-4 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#C2411F]/25"
                  />
                  <button
                    type="submit"
                    disabled={isSubscribing}
                    className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold transition-colors shrink-0"
                  >
                    {isSubscribing ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Bell className="w-3.5 h-3.5" />
                    )}
                    Subscribe via AWS SNS
                  </button>
                </form>

                {subMessage && (
                  <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-900">
                    {subMessage}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* TAB 3: Running Cost Estimate */}
          {activeTab === "cost" && (
            <div className="rounded-2xl bg-white border border-[#EAE7E1] p-5 sm:p-6 shadow-card space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Estimated Cloud Cost per 10,000 Donations
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Serverless unit economics in AWS Mumbai (
                    <span className="whitespace-nowrap">ap-south-1</span>)
                  </p>
                </div>
                <span className="px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold">
                  ~₹430 / 10k donations (Post-Free-Tier ~$10.60)
                </span>
              </div>

              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left text-xs sm:text-sm">
                  <thead>
                    <tr className="border-b border-[#EAE7E1] text-slate-500">
                      <th className="py-2.5 pr-4 font-medium">AWS Service</th>
                      <th className="py-2.5 px-3 font-medium">Volume</th>
                      <th className="py-2.5 px-3 font-medium">
                        With Free Tier
                      </th>
                      <th className="py-2.5 pl-3 font-medium">
                        Post Free Tier
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAE7E1]/70">
                    {FINOPS_ROWS.map((r) => (
                      <tr key={r.service}>
                        <td className="py-2.5 pr-4 font-medium text-slate-900">
                          {r.service}
                        </td>
                        <td className="py-2.5 px-3 text-slate-600">
                          {r.usage}
                        </td>
                        <td className="py-2.5 px-3 font-semibold text-emerald-700">
                          {r.freeTier}
                        </td>
                        <td className="py-2.5 pl-3 text-slate-700">
                          {r.postFree}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="md:hidden space-y-2.5">
                {FINOPS_ROWS.map((r) => (
                  <div
                    key={r.service}
                    className="rounded-xl bg-[#FAF9F7] border border-[#EAE7E1] p-3.5 space-y-1.5"
                  >
                    <div className="text-sm font-semibold text-slate-900">
                      {r.service}
                    </div>
                    <div className="text-xs text-slate-500">{r.usage}</div>
                    <div className="flex items-center justify-between pt-1 text-xs">
                      <span className="font-semibold text-emerald-700">
                        Free Tier: {r.freeTier}
                      </span>
                      <span className="text-slate-700">
                        Post-Free: {r.postFree}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
              </div>
            )}
          </div>
        </section>

        <GuidedStepBar
          currentStep={3}
          nextHref="/"
          nextLabel="Back to Overview"
          nextHint="See all 5 Hyderabad shelters update live on the map, or reset the demo for the next person."
        />
      </main>

      <SiteFooter onReset={handleReset} isResetting={isResetting} />
    </div>
  );
}
