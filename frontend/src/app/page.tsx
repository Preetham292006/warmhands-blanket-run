"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { motion } from "framer-motion";
import {
  ArrowRight,
  Camera,
  CheckCircle2,
  Cpu,
  Flame,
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
import {
  DashboardData,
  Shelter,
  fetchDashboard,
  resetDemoState,
} from "@/lib/api";

const HyderabadCommandMap = dynamic(
  () => import("@/components/HyderabadCommandMap"),
  {
    ssr: false,
    loading: () => (
      <div className="h-[420px] lg:h-[480px] w-full rounded-2xl border border-[#EAE7E1] bg-white flex items-center justify-center text-sm text-slate-500 shadow-card">
        Loading Hyderabad shelter map...
      </div>
    ),
  }
);

function getPriorityTier(shelter: Shelter) {
  if (shelter.status === "FULFILLED" || shelter.remainingNeed <= 0) {
    return {
      label: "Covered",
      badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
      barClass: "bg-emerald-500",
    };
  }
  if (shelter.urgencyScore >= 72) {
    return {
      label: "Critical",
      badgeClass: "bg-rose-50 text-rose-700 border-rose-200",
      barClass: "bg-rose-500",
    };
  }
  if (shelter.urgencyScore >= 48) {
    return {
      label: "High",
      badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
      barClass: "bg-amber-500",
    };
  }
  return {
    label: "Moderate",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
    barClass: "bg-emerald-500",
  };
}

export default function OverviewPage() {
  const [dashboard, setDashboard] = useState<DashboardData | null>(null);
  const [simulatedTempC, setSimulatedTempC] = useState<number | null>(null);
  const [selectedShelterId, setSelectedShelterId] = useState<string | null>(null);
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
    weather?.tonightMinTempC ?? weather?.minTempC ?? weather?.currentTempC ?? 14;
  const displayTemp =
    simulatedTempC !== null ? simulatedTempC : Math.round(liveTonightTemp * 10) / 10;

  const topPledge = pledges[0];
  const latestDelivered =
    dispatches.find((d) => d.status === "DELIVERED") ?? dispatches[0];
  const openSheltersCount =
    dashboard?.summary?.openSheltersCount ??
    shelters.filter((s) => s.status === "OPEN").length;

  function scrollToMap() {
    const el = document.getElementById("priority-map");
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#FAF9F7] text-slate-900">
      <TopBar onReset={handleReset} isResetting={isResetting} />

      <main className="flex-1">
        {/* HERO SECTION */}
        <section className="hero-atmosphere border-b border-[#EAE7E1]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-12 pb-16 lg:pt-16 lg:pb-20">
            {errorMsg && (
              <div className="mb-6 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
                {errorMsg}
              </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-10 items-center">
              {/* Left Editorial Copy */}
              <motion.div
                initial={{ opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
                className="lg:col-span-7"
              >
                <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-white border border-[#EAE7E1] shadow-sm text-xs font-medium text-slate-700 mb-6">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                  </span>
                  <span>
                    Live across {shelters.length || 5} Hyderabad shelters ({openSheltersCount} open tonight)
                  </span>
                </div>

                <h1 className="font-display text-4xl sm:text-5xl lg:text-[54px] font-extrabold text-slate-900 tracking-tight leading-[1.06] max-w-2xl">
                  Get warm blankets to the right shelter before midnight.
                </h1>

                <p className="mt-5 text-base sm:text-lg text-slate-600 leading-relaxed max-w-xl">
                  Check tonight&apos;s cold weather need, verify donated jackets
                  with AI, and coordinate volunteer pickups without double-booking.
                </p>

                <div className="mt-8 flex flex-wrap items-center gap-3.5">
                  <Link
                    href="/intake"
                    className="inline-flex items-center gap-2 px-6 py-3.5 rounded-full bg-[#D94E28] hover:bg-[#B83E1D] text-white text-sm font-semibold shadow-sm transition-colors"
                  >
                    Donate Winter Gear
                    <ArrowRight className="w-4 h-4" />
                  </Link>

                  <button
                    type="button"
                    onClick={scrollToMap}
                    className="inline-flex items-center gap-2 px-5 py-3.5 rounded-full bg-white hover:bg-slate-50 border border-[#EAE7E1] text-slate-800 text-sm font-semibold shadow-sm transition-colors"
                  >
                    <MapPin className="w-4 h-4 text-[#D94E28]" />
                    Explore Live Map
                  </button>

                  <Link
                    href="/race-lab"
                    className="inline-flex items-center gap-1.5 px-2 py-2 text-sm font-medium text-slate-600 hover:text-slate-900 transition-colors"
                  >
                    See how volunteers pick up
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </motion.div>

              {/* Right Live Animated Preview Card Stack */}
              <div className="lg:col-span-5">
                <div className="relative space-y-3.5">
                  {/* Card 1: Forecast Low */}
                  <motion.div
                    initial={{ opacity: 0, y: 18 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45, delay: 0.08 }}
                    className="rounded-2xl bg-white border border-[#EAE7E1] p-4 sm:p-5 shadow-card"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-xl bg-[#FFF2EE] text-[#D94E28] flex items-center justify-center shrink-0">
                          <ThermometerSnowflake className="w-5 h-5" />
                        </div>
                        <div>
                          <div className="text-xs font-medium text-slate-500">
                            Tonight&apos;s Forecast Low
                          </div>
                          <div className="text-sm font-semibold text-slate-900">
                            {simulatedTempC !== null
                              ? "Cold Snap Simulation Active"
                              : `Hyderabad · ${weather?.source === "cached" ? "Cached forecast" : "Live Open-Meteo"}`}
                          </div>
                        </div>
                      </div>
                      <div className="text-right">
                        <div className="font-display text-2xl font-bold text-slate-900">
                          {isLoading ? "—" : `${displayTemp}°C`}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {weather?.currentTempC !== undefined
                            ? `Now ${Math.round(weather.currentTempC)}°C`
                            : "Overnight min"}
                        </div>
                      </div>
                    </div>
                  </motion.div>

                  {/* Card 2: AI-Verified Jacket */}
                  <motion.div
                    initial={{ opacity: 0, y: 18 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45, delay: 0.16 }}
                    className="rounded-2xl bg-white border border-[#EAE7E1] p-4 sm:p-5 shadow-card sm:ml-4"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                          <ShieldCheck className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-500">
                            AI-Verified Gear
                          </div>
                          <div className="text-sm font-semibold text-slate-900 truncate">
                            {topPledge
                              ? `${topPledge.quantity}× ${topPledge.itemType} (${topPledge.warmthGrade})`
                              : "Winter Jackets Ready"}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {topPledge
                              ? `Matched to ${topPledge.recommendedShelter}`
                              : "Blocks fakes & duplicates automatically"}
                          </div>
                        </div>
                      </div>
                      <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-semibold shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Verified
                      </span>
                    </div>
                  </motion.div>

                  {/* Card 3: Warden QR Confirmed */}
                  <motion.div
                    initial={{ opacity: 0, y: 18 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.45, delay: 0.24 }}
                    className="rounded-2xl bg-white border border-[#EAE7E1] p-4 sm:p-5 shadow-card"
                  >
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
                          <QrCode className="w-5 h-5" />
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-medium text-slate-500">
                            Warden QR Handoff
                          </div>
                          <div className="text-sm font-semibold text-slate-900 truncate">
                            {latestDelivered?.shelterName
                              ? `${latestDelivered.shelterName} · ${latestDelivered.quantity ?? 2} kits`
                              : "Scan in English, తెలుగు, or हिन्दी"}
                          </div>
                          <div className="text-xs text-slate-500 truncate">
                            {latestDelivered?.status === "DELIVERED"
                              ? "Safely received & logged"
                              : "Instant mobile delivery sign-off"}
                          </div>
                        </div>
                      </div>
                      <Link
                        href="/dispatch"
                        className="text-xs font-semibold text-[#D94E28] hover:text-[#B83E1D] shrink-0"
                      >
                        Track →
                      </Link>
                    </div>
                  </motion.div>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ANIMATED LIVE METRICS STRIP */}
        <section className="border-b border-[#EAE7E1] bg-white">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-6 lg:gap-8">
              <div>
                <div className="text-xs font-medium text-slate-500">
                  Tonight&apos;s Low
                </div>
                <div className="mt-1 font-display text-3xl font-bold text-slate-900">
                  <AnimatedCounter value={displayTemp} decimals={1} suffix="°C" />
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  Forecast overnight minimum
                </div>
              </div>

              <div>
                <div className="text-xs font-medium text-slate-500">
                  Kits Still Needed
                </div>
                <div className="mt-1 font-display text-3xl font-bold text-[#D94E28]">
                  <AnimatedCounter
                    value={dashboard?.summary?.totalRemainingNeed ?? 0}
                  />
                </div>
                <div className="mt-1 text-xs text-slate-500">
                  Across {openSheltersCount} open shelters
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
                  Verified coats &amp; blankets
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
                  Always prevented ({dashboard?.summary?.conflictsPrevented ?? 0} blocked)
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* HOW WARMHANDS WORKS */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 lg:py-16">
          <div className="max-w-2xl mb-8">
            <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
              How WarmHands works
            </h2>
            <p className="mt-2 text-sm sm:text-base text-slate-600">
              Three quick steps take warm winter clothes from campus drop-off to a
              verified shelter doorstep.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              {
                step: "1. Donate",
                title: "Check gear with a photo",
                desc: "Take a photo of a jacket or blanket. Our AI checks it's warm winter gear and rejects duplicates.",
                href: "/intake",
                cta: "Try donating",
                icon: Camera,
                accent: "bg-[#FFF2EE] text-[#D94E28]",
              },
              {
                step: "2. Deliver",
                title: "Claim one shelter pickup",
                desc: "Volunteers claim one shelter batch. Even if 25 people tap at once, only one gets it.",
                href: "/race-lab",
                cta: "View open pickups",
                icon: Truck,
                accent: "bg-amber-50 text-amber-700",
              },
              {
                step: "3. Confirm",
                title: "Scan QR on arrival",
                desc: "Shelter wardens scan a QR code in English, తెలుగు, or हिन्दी to mark kits safely received.",
                href: "/dispatch",
                cta: "See live tracker",
                icon: QrCode,
                accent: "bg-emerald-50 text-emerald-700",
              },
            ].map((item, idx) => {
              const Icon = item.icon;
              return (
                <motion.div
                  key={item.step}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={{ once: true, amount: "some" }}
                  transition={{ duration: 0.35, delay: idx * 0.06 }}
                >
                  <Link
                    href={item.href}
                    className="group block h-full rounded-2xl bg-white border border-[#EAE7E1] p-6 shadow-card hover:shadow-card-hover hover:border-slate-300 transition-all"
                  >
                    <div className="flex items-center justify-between mb-4">
                      <span
                        className={`w-10 h-10 rounded-xl flex items-center justify-center ${item.accent}`}
                      >
                        <Icon className="w-5 h-5" />
                      </span>
                      <span className="text-xs font-semibold text-slate-400">
                        {item.step}
                      </span>
                    </div>
                    <h3 className="font-display text-lg font-bold text-slate-900">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-sm text-slate-600 leading-relaxed">
                      {item.desc}
                    </p>
                    <div className="mt-4 inline-flex items-center gap-1.5 text-sm font-semibold text-[#D94E28] group-hover:translate-x-0.5 transition-transform">
                      {item.cta}
                      <ArrowRight className="w-4 h-4" />
                    </div>
                  </Link>
                </motion.div>
              );
            })}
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
                <h2 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
                  Tonight&apos;s Priority Map
                </h2>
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
                      Ranked by tonight&apos;s temperature, shortage size, vulnerable
                      residents, and travel distance.
                    </div>
                  )}
                </div>
              </div>
              <p className="mt-1 text-sm text-slate-600">
                Click any shelter card or map pin to inspect tonight&apos;s live
                blanket shortage.
              </p>
            </div>

            {/* Sliding pill weather toggle */}
            <div className="inline-flex items-center p-1 rounded-full bg-white border border-[#EAE7E1] shadow-sm self-start md:self-auto">
              <button
                type="button"
                onClick={() => setSimulatedTempC(null)}
                className={`relative px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-medium transition-colors ${
                  simulatedTempC === null
                    ? "text-slate-900"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {simulatedTempC === null && (
                  <motion.span
                    layoutId="weather-mode-pill"
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                    className="absolute inset-0 rounded-full bg-slate-100"
                  />
                )}
                <span className="relative z-10">
                  Tonight&apos;s Weather ({Math.round(liveTonightTemp * 10) / 10}°C)
                </span>
              </button>

              <button
                type="button"
                onClick={() => setSimulatedTempC(9)}
                className={`relative px-3.5 py-1.5 rounded-full text-xs sm:text-sm font-medium transition-colors flex items-center gap-1.5 ${
                  simulatedTempC === 9
                    ? "text-white"
                    : "text-slate-500 hover:text-slate-800"
                }`}
              >
                {simulatedTempC === 9 && (
                  <motion.span
                    layoutId="weather-mode-pill"
                    transition={{ type: "spring", stiffness: 380, damping: 32 }}
                    className="absolute inset-0 rounded-full bg-[#D94E28]"
                  />
                )}
                <span className="relative z-10 flex items-center gap-1">
                  <Flame className="w-3.5 h-3.5" />
                  Simulate 9°C Cold Snap
                </span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Scrollable Shelter Cards */}
            <div className="lg:col-span-5 space-y-3 lg:max-h-[480px] lg:overflow-y-auto lg:pr-1">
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
                            (shelter.remainingNeed / shelter.totalCapacity) * 100
                          )
                        )
                      : 0;
                  const isSelected = selectedShelterId === shelter.shelterId;

                  return (
                    <div
                      key={shelter.shelterId}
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
                            {shelter.area} · {shelter.distanceKm} km from{" "}
                            {shelter.nearestHostel}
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
                              ? `${shelter.remainingNeed} kits needed`
                              : "All kits covered tonight"}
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

                      <div className="mt-3 pt-2.5 border-t border-slate-100 flex items-center justify-between text-xs">
                        <span className="text-slate-500">
                          {shelter.vulnerableCount} residents · Urgency{" "}
                          <strong className="text-slate-800">
                            {shelter.urgencyScore}/100
                          </strong>
                        </span>
                        <Link
                          href={`/race-lab?shelter=${encodeURIComponent(shelter.shelterId)}`}
                          onClick={(e) => e.stopPropagation()}
                          className="font-semibold text-[#D94E28] hover:text-[#B83E1D] inline-flex items-center gap-1"
                        >
                          Claim pickup
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {/* Right Leaflet Map */}
            <div className="lg:col-span-7">
              <HyderabadCommandMap
                shelters={shelters}
                hostelHubs={dashboard?.hostelHubs ?? []}
                dispatches={dispatches}
                selectedShelterId={selectedShelterId}
                onSelectShelter={(id) => setSelectedShelterId(id)}
              />
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 px-1">
                <span>
                  Map data: OpenStreetMap · Weather: Open-Meteo · Markers sized by
                  unmet blanket need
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

        {/* DARK EDITORIAL CONTRAST BAND — FOR JUDGES & ENGINEERS */}
        <section className="bg-[#0B1120] text-white border-t border-white/10">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
            <div className="max-w-2xl mb-10">
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/5 border border-white/10 text-xs font-medium text-slate-300 mb-4">
                <Cpu className="w-3.5 h-3.5 text-[#D94E28]" />
                Built for Reliability (Under the Hood)
              </div>
              <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-white">
                Engineered on serverless AWS — not just a mockup.
              </h2>
              <p className="mt-2 text-sm sm:text-base text-slate-400">
                Every button triggers real AWS Lambda, DynamoDB ACID transactions,
                Amazon Rekognition, SQS queues, and OpenStreetMap routing in{" "}
                <span className="whitespace-nowrap">ap-south-1</span>.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
              {[
                {
                  title: "AI Verification & Fraud Defense",
                  desc: "Amazon Rekognition detects coats & blankets with bounding boxes, rejects cups/phones with 422, and stops duplicate photos via SHA-256.",
                  href: "/intake",
                  tag: "Rekognition + S3 + SHA-256",
                  icon: ShieldCheck,
                },
                {
                  title: "Zero Double-Bookings Under Load",
                  desc: "DynamoDB TransactWriteItems conditional locks tested live with 25 simultaneous claim threads: 1 winner, 24 conflicts, 0 oversold.",
                  href: "/race-lab",
                  tag: "DynamoDB ACID · 25-Thread Test",
                  icon: Lock,
                },
                {
                  title: "Async Alerts & Tamper-Proof Log",
                  desc: "SQS + Dead-Letter Queue decoupled SNS alerts, HMAC-signed multilingual QR handoff, and a verifiable SHA-256 hash-chained audit ledger.",
                  href: "/dispatch",
                  tag: "SQS + DLQ + SHA-256 Chain",
                  icon: Zap,
                },
              ].map((card, i) => {
                const Icon = card.icon;
                return (
                  <motion.div
                    key={card.title}
                    initial={{ opacity: 0, y: 14 }}
                    whileInView={{ opacity: 1, y: 0 }}
                    viewport={{ once: true, amount: "some" }}
                    transition={{ duration: 0.35, delay: i * 0.06 }}
                  >
                    <Link
                      href={card.href}
                      className="group block h-full rounded-2xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/10 hover:border-white/20 p-6 transition-all"
                    >
                      <div className="w-10 h-10 rounded-xl bg-white/10 text-[#F27A5A] flex items-center justify-center mb-4">
                        <Icon className="w-5 h-5" />
                      </div>
                      <h3 className="font-display text-lg font-bold text-white">
                        {card.title}
                      </h3>
                      <p className="mt-2 text-sm text-slate-400 leading-relaxed">
                        {card.desc}
                      </p>
                      <div className="mt-5 pt-4 border-t border-white/10 flex items-center justify-between">
                        <span className="font-mono text-[11px] text-slate-400">
                          {card.tag}
                        </span>
                        <ArrowRight className="w-4 h-4 text-slate-300 group-hover:translate-x-1 transition-transform" />
                      </div>
                    </Link>
                  </motion.div>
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
