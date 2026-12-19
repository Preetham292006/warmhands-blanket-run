"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { motion } from "framer-motion";
import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  Camera,
  CheckCircle2,
  Cpu,
  Flame,
  HandHeart,
  Info,
  Lock,
  MapPin,
  QrCode,
  ShieldCheck,
  ThermometerSnowflake,
  Truck,
  Zap,
} from "lucide-react";
import { TopBar } from "@/components/TopBar";
import { SiteFooter } from "@/components/SiteFooter";
import { AnimatedCounter } from "@/components/AnimatedCounter";
import { WhyShelterChips } from "@/components/WhyShelterChips";
import { HonestyBadges } from "@/components/HonestyBadges";
import Grainient from "@/components/fx/Grainient";
import EmberField from "@/components/fx/EmberField";
import SplitText from "@/components/fx/SplitText";
import BlurText from "@/components/fx/BlurText";
import Magnet from "@/components/fx/Magnet";
import BorderBeam from "@/components/fx/BorderBeam";
import SpotlightCard from "@/components/fx/SpotlightCard";
import TiltedCard from "@/components/fx/TiltedCard";
import BorderGlow from "@/components/fx/BorderGlow";
import {
  DashboardData,
  Shelter,
  fetchDashboard,
  resetDemoState,
} from "@/lib/api";

if (typeof window !== "undefined") {
  gsap.registerPlugin(ScrollTrigger);
}

const HyderabadCommandMap = dynamic(
  () => import("@/components/HyderabadCommandMap"),
  {
    ssr: false,
    loading: () => (
      <div className="h-[420px] lg:h-[490px] w-full rounded-2xl border border-[#EAE7E1] bg-white flex items-center justify-center text-sm text-slate-500 shadow-card">
        Loading Hyderabad shelter map...
      </div>
    ),
  }
);

function getPriorityTier(shelter: Shelter) {
  if (shelter.status === "FULFILLED" || shelter.remainingNeed <= 0) {
    return {
      label: "All Set",
      badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
      barClass: "bg-emerald-500",
    };
  }
  if (shelter.urgencyScore >= 68) {
    return {
      label: "Urgent Tonight",
      badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
      barClass: "bg-rose-500",
    };
  }
  if (shelter.urgencyScore >= 48) {
    return {
      label: "Needs Soon",
      badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
      barClass: "bg-amber-500",
    };
  }
  return {
    label: "All Set",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    barClass: "bg-emerald-500",
  };
}

export default function OverviewPage() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [simulatedTempC, setSimulatedTempC] = useState<number | null>(null);
  const [selectedShelterId, setSelectedShelterId] = useState<string | null>(
    null
  );
  const [isLoading, setIsLoading] = useState(true);
  const [isResetting, setIsResetting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [showRankInfo, setShowRankInfo] = useState(false);

  const loadData = useCallback(async (simTemp: number | null) => {
    setIsLoading(true);
    setErrorMsg(null);
    try {
      const { data } = await fetchDashboard(simTemp);
      setDashboard(data);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to load live dashboard"
      );
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData(simulatedTempC);
  }, [loadData, simulatedTempC]);

  // Subtle GSAP scroll stagger for bento workflow cards (always cleans up & stays visible on reduced motion)
  useEffect(() => {
    if (!rootRef.current) return;
    const reduce =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduce) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        ".bento-step-card",
        { y: 18, opacity: 0.92 },
        {
          y: 0,
          opacity: 1,
          duration: 0.55,
          stagger: 0.1,
          ease: "power2.out",
          scrollTrigger: {
            trigger: ".bento-steps-grid",
            start: "top 88%",
            once: true,
          },
        }
      );
    }, rootRef);

    return () => ctx.revert();
  }, []);

  async function handleReset() {
    setIsResetting(true);
    setErrorMsg(null);
    try {
      await resetDemoState();
      setSimulatedTempC(null);
      setSelectedShelterId(null);
      await loadData(null);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Reset failed");
    } finally {
      setIsResetting(false);
    }
  }

  const shelters = useMemo(() => dashboard?.shelters ?? [], [dashboard]);
  const pledges = useMemo(() => dashboard?.pledges ?? [], [dashboard]);
  const dispatches = useMemo(() => dashboard?.dispatches ?? [], [dashboard]);
  const weather = dashboard?.weather;

  const liveTonightTemp =
    weather?.tonightMinTempC ??
    weather?.minTempC ??
    weather?.currentTempC ??
    14;
  const displayTemp =
    simulatedTempC !== null
      ? simulatedTempC
      : Math.round(liveTonightTemp * 10) / 10;

  const topPledge = pledges[0];
  const latestDelivered =
    dispatches.find((d) => d.status === "DELIVERED") ?? dispatches[0];
  const openSheltersCount =
    dashboard?.summary?.openSheltersCount ??
    shelters.filter((s) => s.status === "OPEN").length;
  const safetyMode = dashboard?.safetyMode;

  function scrollToMap() {
    const el = document.getElementById("priority-map");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  return (
    <div
      ref={rootRef}
      className="min-h-screen flex flex-col bg-[#FAF9F7] text-slate-900"
    >
      <TopBar darkHero onReset={handleReset} isResetting={isResetting} />

      <main className="flex-1">
        {safetyMode?.paused && (
          <div className="bg-amber-50 border-b border-amber-200 px-4 py-2.5 text-amber-950">
            <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm">
              <div className="flex items-center gap-2 font-medium">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
                <span>
                  Pickups are temporarily paused for volunteer safety (
                  {safetyMode.reason || "Weather advisory"}). Donations can still
                  be saved for later.
                </span>
              </div>
              <Link
                href="/dispatch"
                className="font-semibold text-amber-900 underline underline-offset-2"
              >
                Manage in Track →
              </Link>
            </div>
          </div>
        )}
        {/* CINEMATIC FULL-VIEWPORT DARK EDITORIAL HERO */}
        <section className="relative overflow-hidden bg-[#0B0A09] text-white border-b border-white/10 min-h-[calc(100svh-58px)] lg:min-h-0 flex flex-col justify-center">
          {/* Static CSS Radial Gradient Fallback beneath WebGL */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-[radial-gradient(ellipse_75%_65%_at_72%_22%,rgba(217,78,40,0.38),rgba(245,158,11,0.12)_42%,rgba(11,10,9,0.96)_78%)]"
          />

          {/* Flowing Low-GPU Warm WebGL Shader */}
          <div className="absolute inset-0 opacity-85 pointer-events-none">
            <Grainient
              colors={["#0B0A09", "#24110B", "#7C2D12", "#D94E28", "#F59E0B"]}
              type="radial"
              speed={0.55}
              flow={0.45}
              silk={0.65}
              grainAmount={0.04}
              grainAnimated={false}
              contrast={1.08}
              interactive={true}
              stir={0.35}
            />
          </div>

          {/* Subtle Rising Warm Embers */}
          <EmberField className="opacity-75" />

          {/* Dark readability scrim */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-b from-[#0B0A09]/35 via-transparent to-[#0B0A09]/90 pointer-events-none"
          />

          <div className="relative z-10 w-full max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8 pb-12 lg:pt-20 lg:pb-24">
            {errorMsg && (
              <div className="mb-6 rounded-xl border border-rose-400/30 bg-rose-950/60 px-4 py-3 text-sm text-rose-200">
                {errorMsg}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
              {/* Left Kinetic Editorial Copy */}
              <div className="lg:col-span-7">
                <div className="relative inline-flex flex-wrap items-center gap-2 px-3 sm:px-3.5 py-1.5 rounded-full bg-white/[0.06] border border-white/15 backdrop-blur-md text-[11px] sm:text-xs font-medium text-zinc-200 mb-7 overflow-hidden max-w-full">
                  <BorderBeam
                    duration={8}
                    colorFrom="#D94E28"
                    colorTo="#F59E0B"
                    borderWidth={1}
                  />
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-400" />
                  </span>
                  <span>
                    Live &middot; {shelters.length || 5} Hyderabad Night Shelters
                    &middot; Tonight {isLoading ? "..." : `${displayTemp}°C`}
                  </span>
                </div>

                <div>
                  <SplitText
                    text="Warm blankets & jackets, delivered before midnight."
                    tag="h1"
                    splitType="words"
                    effect="rise"
                    trigger="load"
                    duration={0.75}
                    delay={35}
                    textAlign="left"
                    className="font-display font-extrabold tracking-tight text-white leading-[1.08] text-[2.15rem] sm:text-5xl lg:text-[4.15rem]"
                  />
                </div>

                <p className="mt-6 text-base sm:text-lg text-zinc-300 leading-relaxed max-w-xl">
                  See which Hyderabad shelter is coldest tonight, check donated
                  clothes with AI, and pick up a batch without two volunteers
                  claiming the same one.
                </p>

                <div className="mt-7 sm:mt-9 flex flex-col sm:flex-row sm:flex-wrap items-stretch sm:items-center gap-3 sm:gap-4">
                  <Magnet padding={50} magnetStrength={0.38} maxOffset={12} wrapperClassName="w-full sm:w-auto">
                    <Link
                      href="/intake"
                      className="relative w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-full bg-[#C2411F] hover:bg-[#A33417] text-white text-sm font-semibold shadow-lg transition-colors overflow-hidden"
                    >
                      <BorderBeam
                        duration={5}
                        colorFrom="#F59E0B"
                        colorTo="#FFFFFF"
                        borderWidth={1.2}
                      />
                      <span className="relative z-10 flex items-center gap-2">
                        Donate Blankets &amp; Jackets
                        <ArrowRight className="w-4 h-4" />
                      </span>
                    </Link>
                  </Magnet>

                  <Link
                    href="/outreach"
                    className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-full bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/35 backdrop-blur-md text-amber-200 text-sm font-semibold transition-colors"
                  >
                    <Flame className="w-4 h-4 text-[#F59E0B]" />
                    Spot Someone in the Cold
                  </Link>

                  <button
                    type="button"
                    onClick={scrollToMap}
                    className="w-full sm:w-auto min-h-[46px] inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-full bg-white/10 hover:bg-white/15 border border-white/20 backdrop-blur-md text-white text-sm font-semibold transition-colors"
                  >
                    <MapPin className="w-4 h-4 text-[#F59E0B]" />
                    Explore Live Map
                  </button>
                </div>
              </div>

              {/* Mobile Horizontal Snap-Scroll Preview Carousel (<1024px) */}
              <div className="lg:hidden -mx-4 px-4 flex overflow-x-auto snap-x snap-mandatory gap-3 pb-2">
                <div className="w-[82vw] max-w-[330px] shrink-0 snap-center rounded-2xl bg-white/[0.08] backdrop-blur-xl border border-white/15 p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-[#D94E28]/25 border border-[#D94E28]/40 text-[#FBBF24] flex items-center justify-center shrink-0">
                      <ThermometerSnowflake className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs text-zinc-400">Tonight&apos;s Low</div>
                      <div className="text-sm font-semibold text-white truncate">
                        {simulatedTempC !== null ? "9°C Cold Snap" : "Hyderabad Live"}
                      </div>
                    </div>
                  </div>
                  <div className="font-display text-2xl font-bold text-white shrink-0">
                    {isLoading ? "—" : `${displayTemp}°C`}
                  </div>
                </div>

                <div className="w-[82vw] max-w-[330px] shrink-0 snap-center rounded-2xl bg-white/[0.08] backdrop-blur-xl border border-white/15 p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 flex items-center justify-center shrink-0">
                      <ShieldCheck className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs text-zinc-400">AI Check Passed</div>
                      <div className="text-sm font-semibold text-white truncate">
                        {topPledge
                          ? `${topPledge.quantity}× ${topPledge.itemType}`
                          : "Jacket Verified"}
                      </div>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-full bg-emerald-500/20 text-emerald-200 text-xs font-semibold shrink-0">
                    Verified
                  </span>
                </div>

                <div className="w-[82vw] max-w-[330px] shrink-0 snap-center rounded-2xl bg-white/[0.08] backdrop-blur-xl border border-white/15 p-4 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 text-zinc-100 flex items-center justify-center shrink-0">
                      <QrCode className="w-5 h-5" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-xs text-zinc-400">Shelter QR</div>
                      <div className="text-sm font-semibold text-white truncate">
                        {latestDelivered?.shelterName || "తెలుగు / EN / हिन्दी"}
                      </div>
                    </div>
                  </div>
                  <Link
                    href="/dispatch"
                    className="text-xs font-semibold text-[#FBBF24] shrink-0"
                  >
                    Track →
                  </Link>
                </div>
              </div>

              {/* Right 3 Layered 3D TiltedCard Frosted Stack (Desktop >=1024px) */}
              <div className="hidden lg:block lg:col-span-5 space-y-4">
                {/* Card 1 */}
                <TiltedCard
                  containerWidth="100%"
                  imageWidth="100%"
                  containerHeight={102}
                  imageHeight={102}
                  rotateAmplitude={8}
                  scaleOnHover={1.02}
                  glare={0.22}
                  glareColor="#F59E0B"
                  flipOnClick={false}
                  showTooltip={false}
                  radius={18}
                  floating
                >
                  <div className="h-full w-full rounded-[18px] bg-white/[0.08] backdrop-blur-xl border border-white/15 px-5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-[#D94E28]/25 border border-[#D94E28]/40 text-[#FBBF24] flex items-center justify-center shrink-0">
                        <ThermometerSnowflake className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-zinc-400">
                          Tonight&apos;s Low
                        </div>
                        <div className="text-sm font-semibold text-white truncate">
                          {simulatedTempC !== null
                            ? "9°C Cold Snap Simulation"
                            : `Hyderabad · ${weather?.source === "cached" ? "Cached forecast" : "Live Open-Meteo"}`}
                        </div>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="font-display text-2xl font-bold text-white">
                        {isLoading ? "—" : `${displayTemp}°C`}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {weather?.currentTempC !== undefined
                          ? `Now ${Math.round(weather.currentTempC)}°C`
                          : "Overnight min"}
                      </div>
                    </div>
                  </div>
                </TiltedCard>

                {/* Card 2 */}
                <div className="sm:ml-5">
                  <TiltedCard
                    containerWidth="100%"
                    imageWidth="100%"
                    containerHeight={102}
                    imageHeight={102}
                    rotateAmplitude={8}
                    scaleOnHover={1.02}
                    glare={0.22}
                    glareColor="#10B981"
                    flipOnClick={false}
                    showTooltip={false}
                    radius={18}
                  >
                    <div className="h-full w-full rounded-[18px] bg-white/[0.08] backdrop-blur-xl border border-white/15 px-5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3.5 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-emerald-500/20 border border-emerald-400/35 text-emerald-300 flex items-center justify-center shrink-0">
                          <ShieldCheck className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-zinc-400">
                            AI Check Passed
                          </div>
                          <div className="text-sm font-semibold text-white truncate">
                            {topPledge
                              ? `${topPledge.quantity}× ${topPledge.itemType} (${topPledge.warmthGrade})`
                              : "Winter Jacket Verified"}
                          </div>
                          <div className="text-xs text-zinc-400 truncate">
                            {topPledge
                              ? `Matched to ${topPledge.recommendedShelter}`
                              : "Blocks mugs & duplicate photos"}
                          </div>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-200 text-xs font-semibold shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Verified
                      </span>
                    </div>
                  </TiltedCard>
                </div>

                {/* Card 3 */}
                <TiltedCard
                  containerWidth="100%"
                  imageWidth="100%"
                  containerHeight={102}
                  imageHeight={102}
                  rotateAmplitude={8}
                  scaleOnHover={1.02}
                  glare={0.22}
                  glareColor="#FFFFFF"
                  flipOnClick={false}
                  showTooltip={false}
                  radius={18}
                >
                  <div className="h-full w-full rounded-[18px] bg-white/[0.08] backdrop-blur-xl border border-white/15 px-5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-10 h-10 rounded-xl bg-white/10 border border-white/15 text-zinc-100 flex items-center justify-center shrink-0">
                        <QrCode className="w-5 h-5" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-medium text-zinc-400">
                          Shelter QR Confirmed
                        </div>
                        <div className="text-sm font-semibold text-white truncate">
                          {latestDelivered?.shelterName
                            ? `${latestDelivered.shelterName} · ${latestDelivered.quantity ?? 2} warm items`
                            : "Scan in తెలుగు / EN / हिन्दी"}
                        </div>
                        <div className="text-xs text-zinc-400 truncate">
                          No app needed · live mobile drop-off
                        </div>
                      </div>
                    </div>
                    <Link
                      href="/dispatch"
                      className="text-xs font-semibold text-[#FBBF24] hover:text-white shrink-0"
                    >
                      Track →
                    </Link>
                  </div>
                </TiltedCard>
              </div>
            </div>

            {/* Subtle Scroll Cue */}
            <div className="mt-12 flex justify-center">
              <button
                type="button"
                onClick={scrollToMap}
                className="inline-flex items-center gap-2 text-xs font-medium text-zinc-400 hover:text-white transition-colors"
              >
                <span>Scroll to explore Hyderabad shelters</span>
                <ArrowDown className="w-3.5 h-3.5 animate-bounce" />
              </button>
            </div>
          </div>
        </section>

        {/* WHAT DO YOU WANT TO DO? 3-CARD QUICK-START STRIP */}
        <section className="border-b border-[#EAE7E1] bg-[#FAF9F7]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
              <div>
                <h2 className="font-display text-lg sm:text-xl font-bold text-slate-900">
                  What do you want to do?
                </h2>
                <p className="text-xs sm:text-sm text-slate-600 mt-0.5">
                  Pick a path below — no account or setup required.
                </p>
              </div>
              <HonestyBadges
                weatherSource={weather?.source}
                sheltersCount={shelters.length || 5}
              />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Link
                href="/intake"
                className="group rounded-2xl bg-white border border-[#EAE7E1] hover:border-[#D94E28]/50 p-5 shadow-card hover:shadow-card-hover transition-all flex items-start gap-4"
              >
                <div className="w-10 h-10 rounded-xl bg-[#FFF2EE] text-[#D94E28] flex items-center justify-center shrink-0">
                  <HandHeart className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-display text-sm sm:text-base font-bold text-slate-900 group-hover:text-[#D94E28] transition-colors">
                    I have blankets or jackets to give
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Snap a quick photo — we match it to tonight&apos;s coldest
                    shelter.
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#D94E28] group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
              </Link>

              <Link
                href="/race-lab"
                className="group rounded-2xl bg-white border border-[#EAE7E1] hover:border-emerald-500/50 p-5 shadow-card hover:shadow-card-hover transition-all flex items-start gap-4"
              >
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                  <Truck className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-display text-sm sm:text-base font-bold text-slate-900 group-hover:text-emerald-700 transition-colors">
                    I can pick up and deliver a batch
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Claim open shelter batches safely with zero double-bookings.
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-700 group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
              </Link>

              <Link
                href="/outreach"
                className="group rounded-2xl bg-white border border-[#EAE7E1] hover:border-amber-500/50 p-5 shadow-card hover:shadow-card-hover transition-all flex items-start gap-4"
              >
                <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center shrink-0">
                  <Flame className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-display text-sm sm:text-base font-bold text-slate-900 group-hover:text-amber-700 transition-colors">
                    I saw someone sleeping in the cold
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    Drop a street pin for fast rescue, ETA, and Elderline 14567.
                  </p>
                </div>
                <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-amber-700 group-hover:translate-x-0.5 transition-all shrink-0 mt-1" />
              </Link>
            </div>
          </div>
        </section>

        {/* ANIMATED STAT BAR */}
        <section className="border-b border-[#EAE7E1] bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8">
              <div>
                <div className="text-xs font-medium text-slate-500">
                  Tonight&apos;s Low
                </div>
                <div className="mt-1 font-display text-3xl font-bold text-slate-900">
                  <AnimatedCounter
                    value={displayTemp}
                    decimals={1}
                    suffix="°C"
                  />
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  Forecast overnight minimum
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-500">
                  Warm Items Still Needed
                </div>
                <div className="mt-1 font-display text-3xl font-bold text-[#C2411F]">
                  <AnimatedCounter
                    value={dashboard?.summary?.totalRemainingNeed ?? 0}
                  />
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  Blankets &amp; jackets across {openSheltersCount} shelters
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-500">
                  Ready to Pick Up
                </div>
                <div className="mt-1 font-display text-3xl font-bold text-slate-900">
                  <AnimatedCounter
                    value={dashboard?.summary?.totalPledgedItems ?? 0}
                  />
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  AI-checked coats &amp; blankets
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-500">
                  Double-Bookings
                </div>
                <div className="mt-1 font-display text-3xl font-bold text-emerald-600">
                  0
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  Always prevented ({dashboard?.summary?.conflictsPrevented ?? 0}{" "}
                  blocked)
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* BENTO SHOWCASE: HOW IT WORKS IN 3 CLICKS */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-16">
          <div className="max-w-2xl mb-9">
            <BlurText
              text="How it works in 3 clicks"
              threshold={0.05}
              delay={40}
              className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight"
            />
            <p className="mt-2 text-sm sm:text-base text-slate-600">
              Three everyday steps take warm blankets &amp; jackets from campus
              drop-off to a verified shelter doorstep.
            </p>
          </div>

          <div className="bento-steps-grid grid grid-cols-1 md:grid-cols-3 gap-5">
            {/* Card 1: Snap a photo */}
            <div className="bento-step-card">
              <BorderGlow
                borderRadius={18}
                backgroundColor="#FFFFFF"
                glowColor="15 80 55"
                colors={["#D94E28", "#F59E0B", "#EA580C"]}
                glowIntensity={0.35}
                className="h-full border border-[#EAE7E1] shadow-card"
              >
                <SpotlightCard
                  theme="light"
                  spotlightColor="rgba(217, 78, 40, 0.14)"
                  className="h-full rounded-[18px] p-6 border-0 shadow-none bg-transparent"
                >
                  <Link href="/intake" className="group block h-full">
                    {/* Crisp SVG micro-illustration: AI photo scan */}
                    <div className="mb-5 h-24 rounded-xl bg-[#FAF9F7] border border-[#EAE7E1] p-3 flex items-center justify-between overflow-hidden relative">
                      <div className="flex items-center gap-3">
                        <div className="w-11 h-11 rounded-xl bg-[#FFF2EE] text-[#D94E28] flex items-center justify-center">
                          <Camera className="w-5 h-5" />
                        </div>
                        <div className="space-y-1">
                          <div className="text-xs font-semibold text-slate-800">
                            Winter Jacket
                          </div>
                          <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-semibold">
                            Warmth Grade A
                          </div>
                        </div>
                      </div>
                      <motion.div
                        animate={{ y: [-18, 22, -18] }}
                        transition={{
                          duration: 2.8,
                          repeat: Infinity,
                          ease: "easeInOut",
                        }}
                        className="absolute left-3 right-3 h-0.5 bg-gradient-to-r from-transparent via-[#D94E28] to-transparent opacity-70"
                      />
                    </div>

                    <div className="text-xs font-semibold text-[#D94E28] mb-1">
                      1. Snap a photo
                    </div>
                    <h3 className="font-display text-lg font-bold text-slate-900">
                      AI confirms warm clothes
                    </h3>
                    <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                      Upload a blanket or jacket photo. AI verifies it keeps
                      people warm and blocks fake or repeat uploads.
                    </p>
                    <div className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-[#C2411F] group-hover:translate-x-0.5 transition-transform">
                      Donate now
                      <ArrowRight className="w-4 h-4" />
                    </div>
                  </Link>
                </SpotlightCard>
              </BorderGlow>
            </div>

            {/* Card 2: Claim one shelter */}
            <div className="bento-step-card">
              <BorderGlow
                borderRadius={18}
                backgroundColor="#FFFFFF"
                glowColor="38 90 55"
                colors={["#D97706", "#D94E28", "#F59E0B"]}
                glowIntensity={0.35}
                className="h-full border border-[#EAE7E1] shadow-card"
              >
                <SpotlightCard
                  theme="light"
                  spotlightColor="rgba(245, 158, 11, 0.14)"
                  className="h-full rounded-[18px] p-6 border-0 shadow-none bg-transparent"
                >
                  <Link href="/race-lab" className="group block h-full">
                    {/* Crisp micro-illustration: 1 winner dot locking batch */}
                    <div className="mb-5 h-24 rounded-xl bg-[#FAF9F7] border border-[#EAE7E1] px-4 flex items-center justify-between">
                      <div className="flex items-center gap-1.5">
                        <span className="w-3 h-3 rounded-full bg-rose-200 border border-rose-400" />
                        <span className="w-3 h-3 rounded-full bg-rose-200 border border-rose-400" />
                        <span className="w-3 h-3 rounded-full bg-emerald-500 ring-4 ring-emerald-100" />
                        <span className="w-3 h-3 rounded-full bg-rose-200 border border-rose-400" />
                      </div>
                      <ArrowRight className="w-4 h-4 text-slate-400" />
                      <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-emerald-200 text-xs font-semibold text-emerald-700 shadow-sm">
                        <Lock className="w-3.5 h-3.5" />
                        1 Winner Only
                      </div>
                    </div>

                    <div className="text-xs font-semibold text-amber-700 mb-1">
                      2. Claim one shelter
                    </div>
                    <h3 className="font-display text-lg font-bold text-slate-900">
                      Zero double-bookings
                    </h3>
                    <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                      Volunteers claim one open pickup batch. Even if 25 people
                      tap Claim at once, only one gets it.
                    </p>
                    <div className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-[#C2411F] group-hover:translate-x-0.5 transition-transform">
                      Try volunteer test
                      <ArrowRight className="w-4 h-4" />
                    </div>
                  </Link>
                </SpotlightCard>
              </BorderGlow>
            </div>

            {/* Card 3: Scan to confirm */}
            <div className="bento-step-card">
              <BorderGlow
                borderRadius={18}
                backgroundColor="#FFFFFF"
                glowColor="155 75 45"
                colors={["#059669", "#10B981", "#34D399"]}
                glowIntensity={0.35}
                className="h-full border border-[#EAE7E1] shadow-card"
              >
                <SpotlightCard
                  theme="light"
                  spotlightColor="rgba(5, 150, 105, 0.14)"
                  className="h-full rounded-[18px] p-6 border-0 shadow-none bg-transparent"
                >
                  <Link href="/dispatch" className="group block h-full">
                    {/* Crisp micro-illustration: QR check */}
                    <div className="mb-5 h-24 rounded-xl bg-[#FAF9F7] border border-[#EAE7E1] px-4 flex items-center justify-between">
                      <div className="w-11 h-11 rounded-xl bg-white border border-[#EAE7E1] flex items-center justify-center text-slate-800">
                        <QrCode className="w-6 h-6" />
                      </div>
                      <div className="text-right">
                        <div className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="w-4 h-4" />
                          Delivered
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">
                          English &middot; తెలుగు &middot; हिन्दी
                        </div>
                      </div>
                    </div>

                    <div className="text-xs font-semibold text-emerald-700 mb-1">
                      3. Scan to confirm
                    </div>
                    <h3 className="font-display text-lg font-bold text-slate-900">
                      Phone sign-off at arrival
                    </h3>
                    <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                      Shelter wardens scan a QR code in English, తెలుగు, or
                      हिन्दी to mark blankets &amp; jackets received.
                    </p>
                    <div className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-[#C2411F] group-hover:translate-x-0.5 transition-transform">
                      Open live tracker
                      <ArrowRight className="w-4 h-4" />
                    </div>
                  </Link>
                </SpotlightCard>
              </BorderGlow>
            </div>
          </div>
        </section>

        {/* TONIGHT'S PRIORITY MAP (SPLIT SCREEN) */}
        <section
          id="priority-map"
          className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16 lg:pb-20 scroll-mt-20"
        >
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 mb-6">
            <div>
              <div className="flex items-center gap-2">
                <BlurText
                  text="Tonight's Priority Map"
                  threshold={0.05}
                  delay={40}
                  className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight"
                />
                <div className="relative">
                  <button
                    type="button"
                    onClick={() => setShowRankInfo((v) => !v)}
                    onMouseEnter={() => setShowRankInfo(true)}
                    onMouseLeave={() => setShowRankInfo(false)}
                    aria-label="How shelter priority is ranked"
                    className="p-1.5 rounded-full text-slate-400 hover:text-slate-700 hover:bg-white transition-colors"
                  >
                    <Info className="w-4 h-4" />
                  </button>
                  {showRankInfo && (
                    <div className="absolute left-0 top-9 z-30 w-72 rounded-xl bg-slate-900 text-white p-3 text-xs leading-relaxed shadow-lg">
                      Ranked by tonight&apos;s temperature, shortage size,
                      vulnerable residents, and travel distance.
                    </div>
                  )}
                </div>
              </div>
              <p className="mt-1 text-sm text-slate-600">
                Click any shelter card or map pin to see how many blankets
                &amp; jackets are still needed tonight.
              </p>
            </div>

            {/* Tactile sliding pill weather toggle */}
            <div className="grid grid-cols-2 w-full sm:w-auto sm:inline-flex items-center p-1 rounded-2xl sm:rounded-full bg-white border border-[#EAE7E1] shadow-sm self-start md:self-auto">
              <button
                type="button"
                onClick={() => setSimulatedTempC(null)}
                className={`relative min-h-[44px] px-3 sm:px-3.5 py-1.5 rounded-xl sm:rounded-full text-xs sm:text-sm font-medium transition-colors text-center ${
                  simulatedTempC === null
                    ? "text-slate-900"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {simulatedTempC === null && (
                  <motion.span
                    layoutId="weather-mode-pill"
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                    className="absolute inset-0 rounded-xl sm:rounded-full bg-slate-100"
                  />
                )}
                <span className="relative z-10">
                  <span className="sm:hidden">
                    Real ({Math.round(liveTonightTemp * 10) / 10}°C)
                  </span>
                  <span className="hidden sm:inline">
                    Tonight&apos;s Real Weather (
                    {Math.round(liveTonightTemp * 10) / 10}°C)
                  </span>
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSimulatedTempC(9)}
                className={`relative min-h-[44px] px-3 sm:px-3.5 py-1.5 rounded-xl sm:rounded-full text-xs sm:text-sm font-medium transition-colors flex items-center justify-center gap-1.5 ${
                  simulatedTempC === 9
                    ? "text-white"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                {simulatedTempC === 9 && (
                  <motion.span
                    layoutId="weather-mode-pill"
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                    className="absolute inset-0 rounded-xl sm:rounded-full bg-[#C2411F]"
                  />
                )}
                <span className="relative z-10 flex items-center gap-1">
                  <Flame className="w-3.5 h-3.5 shrink-0" />
                  <span className="sm:hidden">9°C Cold Snap</span>
                  <span className="hidden sm:inline">
                    Pretend It&apos;s 9°C Tonight
                  </span>
                </span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Scrollable Shelter Cards (Order 2 on mobile so Map appears first) */}
            <div className="order-2 lg:order-1 lg:col-span-5 space-y-3 lg:max-h-[490px] lg:overflow-y-auto lg:pr-1">
              {isLoading && shelters.length === 0 ? (
                <div className="rounded-2xl bg-white border border-[#EAE7E1] p-6 text-sm text-slate-500">
                  Loading live shelters from Hyderabad...
                </div>
              ) : (
                shelters.map((shelter) => {
                  const tier = getPriorityTier(shelter);
                  const covered = Math.max(
                    0,
                    shelter.totalCapacity - shelter.remainingNeed
                  );
                  const fillPct =
                    shelter.totalCapacity > 0
                      ? Math.min(
                          100,
                          Math.round(
                            (shelter.remainingNeed / shelter.totalCapacity) *
                              100
                          )
                        )
                      : 0;
                  const isSelected = selectedShelterId === shelter.shelterId;

                  return (
                    <motion.div
                      layout
                      key={shelter.shelterId}
                      transition={{ duration: 0.28 }}
                    >
                      <SpotlightCard
                        theme="light"
                        spotlightColor="rgba(217, 78, 40, 0.12)"
                        onClick={() => setSelectedShelterId(shelter.shelterId)}
                        role="button"
                        tabIndex={0}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            setSelectedShelterId(shelter.shelterId);
                          }
                        }}
                        className={`rounded-2xl bg-white border p-4 cursor-pointer transition-all ${
                          isSelected
                            ? "border-[#D94E28] ring-2 ring-[#D94E28]/15 shadow-card-hover"
                            : "border-[#EAE7E1] shadow-card hover:border-slate-300"
                        }`}
                      >
                        <div className="flex items-start justify-between gap-3">
                          <div className="min-w-0">
                            <h3 className="font-display text-base font-bold text-slate-900 truncate">
                              {shelter.name}
                            </h3>
                            <div className="mt-0.5 text-xs text-slate-500">
                              {shelter.area} &middot; {shelter.distanceKm} km
                              from {shelter.nearestHostel}
                            </div>
                          </div>
                          <span
                            className={`px-2.5 py-0.5 rounded-full border text-[11px] font-semibold shrink-0 ${tier.badgeClass}`}
                          >
                            {tier.label}
                          </span>
                        </div>

                        <div className="mt-3">
                          <div className="flex items-center justify-between text-xs mb-1.5">
                            <span className="font-medium text-slate-700">
                              {shelter.remainingNeed > 0
                                ? `${shelter.remainingNeed} warm items needed`
                                : "Fully covered tonight"}
                              {shelter.remainingNeed > 0 && (
                                <span className="text-slate-400 font-normal">
                                  {" "}
                                  (blankets &amp; jackets)
                                </span>
                              )}
                            </span>
                            <span className="text-slate-500">
                              {covered}/{shelter.totalCapacity} filled
                            </span>
                          </div>
                          <div className="h-2 w-full rounded-full bg-slate-100 overflow-hidden">
                            <motion.div
                              initial={{ width: 0 }}
                              animate={{ width: `${fillPct}%` }}
                              transition={{ duration: 0.45 }}
                              className={`h-full rounded-full ${tier.barClass}`}
                            />
                          </div>
                        </div>

                        <div className="mt-3 pt-2.5 border-t border-slate-100 space-y-2.5 text-xs">
                          <WhyShelterChips
                            shelterName={shelter.name}
                            tempC={shelter.effectiveTempC ?? displayTemp}
                            remainingNeed={shelter.remainingNeed}
                            distanceKm={shelter.distanceKm}
                            compact
                          />
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1">
                            <span className="text-slate-500">
                              {shelter.vulnerableCount} people staying tonight
                              &middot; {shelter.nearestHostel}
                            </span>
                            {safetyMode?.paused ? (
                              <span className="text-xs font-medium text-amber-700">
                                Pickups paused for safety
                              </span>
                            ) : (
                              <Link
                                href={`/race-lab?shelter=${encodeURIComponent(
                                  shelter.shelterId
                                )}`}
                                onClick={(e) => e.stopPropagation()}
                                className="min-h-[44px] sm:min-h-0 px-3 sm:px-0 rounded-xl sm:rounded-none bg-[#FFF2EE] sm:bg-transparent font-semibold text-[#C2411F] hover:text-[#A33417] inline-flex items-center justify-center sm:justify-start gap-1"
                              >
                                I&apos;ll Pick This Up
                                <ArrowRight className="w-3.5 h-3.5" />
                              </Link>
                            )}
                          </div>
                        </div>
                      </SpotlightCard>
                    </motion.div>
                  );
                })
              )}
            </div>

            {/* Right Leaflet Map (Order 1 on mobile) */}
            <div className="order-1 lg:order-2 lg:col-span-7">
              <div className="rounded-2xl shadow-card overflow-hidden border border-[#EAE7E1] bg-white">
                <HyderabadCommandMap
                  shelters={shelters}
                  hostelHubs={dashboard?.hostelHubs ?? []}
                  dispatches={dispatches}
                  outreach={dashboard?.outreach ?? []}
                  selectedShelterId={selectedShelterId}
                  onSelectShelter={(id) => setSelectedShelterId(id)}
                />
              </div>
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 px-1">
                <span>
                  Map: OpenStreetMap &middot; Weather: Open-Meteo &middot; Amber
                  dots: live street sightings
                </span>
                {simulatedTempC !== null && (
                  <span className="font-medium text-[#D94E28]">
                    Showing 9°C simulated cold snap urgency
                  </span>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* SLEEK OBSIDIAN CONTRAST FINALE — POWERED BY REAL AWS CLOUD */}
        <section className="relative overflow-hidden bg-[#09090B] text-white border-t border-white/10">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_60%_50%_at_50%_0%,rgba(217,78,40,0.16),transparent_70%)]"
          />
          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
            <div className="max-w-2xl mb-10">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-xs font-medium text-zinc-300 mb-4">
                <Cpu className="w-3.5 h-3.5 text-[#D94E28]" />
                Powered by Real AWS Cloud (Not a Mockup)
              </div>
              <BlurText
                text="Live serverless checks on every single click."
                threshold={0.05}
                delay={35}
                className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white"
              />
              <p className="mt-2 text-sm sm:text-base text-zinc-400">
                Every action runs live AWS Lambda, DynamoDB transactions, Amazon
                Rekognition, SQS queues, and OpenStreetMap routing in{" "}
                <span className="whitespace-nowrap">ap-south-1</span>.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[
                {
                  title: "AI Coat Check & Duplicate Defense",
                  desc: "Amazon Rekognition spots jackets & blankets with bounding boxes, rejects coffee cups with 422, and stops duplicate photos via SHA-256.",
                  href: "/intake",
                  tag: "Rekognition + S3 + SHA-256",
                  icon: ShieldCheck,
                },
                {
                  title: "Zero Double-Bookings Under Load",
                  desc: "DynamoDB TransactWriteItems locks tested live with 25 simultaneous volunteers: 1 approved, 24 blocked, 0 oversold.",
                  href: "/race-lab",
                  tag: "DynamoDB ACID · 25-Thread Test",
                  icon: Truck,
                },
                {
                  title: "Async Alerts & Tamper-Proof Log",
                  desc: "SQS + Dead-Letter Queue background alerts, multilingual QR handoff, and a SHA-256 hash-chained delivery ledger.",
                  href: "/dispatch",
                  tag: "SQS + DLQ + SHA-256 Chain",
                  icon: Zap,
                },
              ].map((card) => {
                const Icon = card.icon;
                return (
                  <SpotlightCard
                    key={card.title}
                    theme="dark"
                    spotlightColor="rgba(217, 78, 40, 0.25)"
                    className="rounded-2xl bg-white/[0.03] border border-white/10 hover:border-white/25 p-6 transition-colors"
                  >
                    <Link href={card.href} className="group block h-full">
                      <div className="w-10 h-10 rounded-xl bg-white/10 text-[#F59E0B] flex items-center justify-center mb-4">
                        <Icon className="w-5 h-5" />
                      </div>
                      <h3 className="font-display text-lg font-bold text-white">
                        {card.title}
                      </h3>
                      <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
                        {card.desc}
                      </p>
                      <div className="mt-5 pt-4 border-t border-white/10 flex items-center justify-between">
                        <span className="font-mono text-[11px] text-zinc-400">
                          {card.tag}
                        </span>
                        <ArrowRight className="w-4 h-4 text-zinc-300 group-hover:translate-x-1 transition-transform" />
                      </div>
                    </Link>
                  </SpotlightCard>
                );
              })}
            </div>
          </div>
        </section>
      </main>

      <SiteFooter onReset={handleReset} isResetting={isResetting} />
    </div>
  );
}
