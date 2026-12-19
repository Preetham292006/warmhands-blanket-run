"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  ArrowRight,
  HelpCircle,
  Menu,
  RotateCcw,
  ShieldCheck,
  X,
} from "lucide-react";
import Magnet from "@/components/fx/Magnet";

interface TopBarProps {
  onReset?: () => void;
  isResetting?: boolean;
  darkHero?: boolean;
}

const NAV_ITEMS = [
  { href: "/", label: "Overview", mobileTitle: "Overview & Live Map" },
  { href: "/outreach", label: "Spot Help", mobileTitle: "Spot Someone in the Cold" },
  {
    href: "/intake",
    label: "Donate",
    mobileTitle: "Donate Blankets & Jackets",
  },
  { href: "/race-lab", label: "Volunteer", mobileTitle: "Volunteer Pickups" },
  { href: "/dispatch", label: "Track", mobileTitle: "Track & QR" },
];

const HOW_IT_WORKS = [
  {
    step: "1",
    title: "Spot someone in the cold",
    href: "/outreach",
    summary:
      "Pin a street location with 1 tap to calculate the closest shelter, scooter ETA, and Elderline 14567 help.",
  },
  {
    step: "2",
    title: "Donate & AI-check clothes",
    href: "/intake",
    summary:
      "Snap a photo of a jacket or blanket. Our AI verifies it is warm winter clothing and blocks duplicates.",
  },
  {
    step: "3",
    title: "Claim without double-booking",
    href: "/race-lab",
    summary:
      "Even if 25 volunteers tap Claim at the exact same second, only one gets the pickup batch.",
  },
  {
    step: "4",
    title: "Track & scan warden QR",
    href: "/dispatch",
    summary:
      "Hear Polly voice briefs, trigger backup escalation if a volunteer ghosts, and confirm via multilingual QR.",
  },
];

export function TopBar({
  onReset,
  isResetting = false,
  darkHero = false,
}: TopBarProps) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [scrolledPastHero, setScrolledPastHero] = useState(false);

  const isOverDarkHero = darkHero && !scrolledPastHero;

  useEffect(() => {
    if (!darkHero) {
      setScrolledPastHero(true);
      return;
    }
    const handleScroll = () => {
      setScrolledPastHero(window.scrollY > 460);
    };
    handleScroll();
    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => window.removeEventListener("scroll", handleScroll);
  }, [darkHero]);

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!drawerOpen && !mobileMenuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDrawerOpen(false);
        setMobileMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen, mobileMenuOpen]);

  return (
    <>
      <header
        className={`sticky top-0 z-40 transition-colors duration-300 backdrop-blur-xl border-b ${
          isOverDarkHero
            ? "bg-[#0B0A09]/80 border-white/10 text-white"
            : "bg-[#FAF9F7]/90 border-[#EAE7E1] text-slate-900"
        }`}
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-[58px] md:h-16 flex items-center justify-between gap-2 sm:gap-3">
          {/* Left: Brand Mark */}
          <Link
            href="/"
            className="flex items-center gap-2.5 shrink-0 min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C2411F] rounded-lg"
          >
            <svg
              width="30"
              height="30"
              viewBox="0 0 32 32"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect
                width="32"
                height="32"
                rx="9"
                fill={isOverDarkHero ? "#181512" : "#0F172A"}
              />
              <path
                d="M16 7.5L23.5 11.2V16.8C23.5 21.1 20.3 24.4 16 25.5C11.7 24.4 8.5 21.1 8.5 16.8V11.2L16 7.5Z"
                stroke="#D94E28"
                strokeWidth="2"
                strokeLinejoin="round"
              />
              <path
                d="M12.5 16.5L16 13L19.5 16.5"
                stroke="#FFFFFF"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <div className="flex items-baseline gap-2">
              <span
                className={`font-display font-bold text-[17px] tracking-tight whitespace-nowrap ${
                  isOverDarkHero ? "text-white" : "text-slate-900"
                }`}
              >
                WarmHands
              </span>
              <span
                className={`hidden xl:inline text-xs font-medium whitespace-nowrap ${
                  isOverDarkHero ? "text-zinc-400" : "text-slate-500"
                }`}
              >
                Hyderabad
              </span>
            </div>
          </Link>

          {/* Center: Desktop/Tablet Nav (>=768px) */}
          <nav
            aria-label="Primary navigation"
            className={`hidden md:flex items-center gap-1 rounded-full p-1 border transition-colors ${
              isOverDarkHero
                ? "bg-white/[0.06] border-white/10"
                : "bg-slate-100/80 border-[#EAE7E1]"
            }`}
          >
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative px-2.5 lg:px-3.5 py-1.5 rounded-full text-xs lg:text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C2411F] ${
                    active
                      ? isOverDarkHero
                        ? "text-white"
                        : "text-slate-900"
                      : isOverDarkHero
                      ? "text-zinc-300 hover:text-white"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="nav-active-pill"
                      transition={{
                        type: "spring",
                        stiffness: 420,
                        damping: 32,
                      }}
                      className={`absolute inset-0 rounded-full ${
                        isOverDarkHero
                          ? "bg-white/15 border border-white/15 shadow-sm"
                          : "bg-white border border-[#EAE7E1] shadow-sm"
                      }`}
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Desktop/Tablet Right Controls (>=768px) */}
          <div className="hidden md:flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              title="How this works in 30 seconds"
              aria-label="Open 30-second guide"
              className={`inline-flex items-center gap-1.5 px-2.5 lg:px-3 min-h-[38px] rounded-full border text-xs font-medium transition-colors whitespace-nowrap ${
                isOverDarkHero
                  ? "bg-white/[0.06] border-white/15 text-zinc-200 hover:bg-white/10"
                  : "bg-white border-[#EAE7E1] text-slate-600 hover:text-slate-900 hover:border-slate-300"
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5 text-emerald-500" />
              <span className="hidden lg:inline">Guide</span>
            </button>

            {onReset && (
              <button
                type="button"
                onClick={onReset}
                disabled={isResetting}
                title="Reset Demo Shelters"
                aria-label="Reset Demo Shelters"
                className={`inline-flex items-center gap-1.5 px-2.5 lg:px-3 min-h-[38px] rounded-full border text-xs font-medium disabled:opacity-50 transition-colors whitespace-nowrap ${
                  isOverDarkHero
                    ? "bg-white/[0.06] border-white/15 text-zinc-200 hover:bg-white/10"
                    : "bg-white border-[#EAE7E1] text-slate-600 hover:text-slate-900 hover:border-slate-300"
                }`}
              >
                <RotateCcw
                  className={`w-3.5 h-3.5 ${isResetting ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span className="hidden lg:inline">
                  {isResetting ? "Resetting..." : "Reset"}
                </span>
              </button>
            )}

            <Magnet padding={24} magnetStrength={0.3} maxOffset={8}>
              <Link
                href="/intake"
                className="inline-flex items-center gap-1.5 px-3 lg:px-4 min-h-[38px] rounded-full bg-[#C2411F] hover:bg-[#A33417] text-white text-xs lg:text-sm font-semibold shadow-sm transition-colors whitespace-nowrap"
              >
                <span className="lg:hidden">Donate</span>
                <span className="hidden lg:inline">Donate Blankets</span>
              </Link>
            </Magnet>
          </div>

          {/* Mobile App-Style Right Controls (<768px): Compact Donate Pill + Menu Icon */}
          <div className="flex md:hidden items-center gap-2 shrink-0">
            <Link
              href="/intake"
              className="inline-flex items-center justify-center min-h-[44px] px-4 rounded-full bg-[#C2411F] hover:bg-[#A33417] text-white text-xs font-semibold shadow-sm transition-colors whitespace-nowrap"
            >
              Donate
            </Link>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-expanded={mobileMenuOpen}
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              className={`inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-full border transition-colors ${
                isOverDarkHero
                  ? "bg-white/[0.08] border-white/15 text-white hover:bg-white/15"
                  : "bg-white border-[#EAE7E1] text-slate-800 hover:bg-slate-50"
              }`}
            >
              {mobileMenuOpen ? (
                <X className="w-5 h-5" />
              ) : (
                <Menu className="w-5 h-5" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Mobile Slide-Down Frosted App Drawer (<768px) */}
      <AnimatePresence>
        {mobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="fixed inset-0 z-50 md:hidden bg-slate-950/50 backdrop-blur-sm flex flex-col justify-start"
            onClick={() => setMobileMenuOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: -18 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -18 }}
              transition={{ type: "spring", stiffness: 360, damping: 32 }}
              onClick={(e) => e.stopPropagation()}
              className="bg-[#FAF9F7] border-b border-[#EAE7E1] rounded-b-3xl shadow-2xl px-4 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))] text-slate-900 space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="inline-flex items-center gap-2 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-1 rounded-full">
                  <span className="relative flex h-2 w-2">
                    <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75" />
                    <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald-500" />
                  </span>
                  Live Hyderabad Sandbox
                </div>

                <button
                  type="button"
                  onClick={() => setMobileMenuOpen(false)}
                  aria-label="Close navigation menu"
                  className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-full bg-white border border-[#EAE7E1] text-slate-700"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="grid grid-cols-1 gap-2.5">
                {NAV_ITEMS.map((item) => {
                  const active = pathname === item.href;
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMobileMenuOpen(false)}
                      className={`min-h-[52px] px-4 py-3 rounded-2xl border flex items-center justify-between text-sm font-semibold transition-colors ${
                        active
                          ? "bg-slate-900 text-white border-slate-900"
                          : "bg-white text-slate-900 border-[#EAE7E1] hover:border-slate-300"
                      }`}
                    >
                      <span>{item.mobileTitle}</span>
                      <ArrowRight className="w-4 h-4 opacity-75" />
                    </Link>
                  );
                })}
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setDrawerOpen(true);
                  }}
                  className="min-h-[46px] px-4 rounded-2xl bg-white border border-[#EAE7E1] text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-2"
                >
                  <HelpCircle className="w-4 h-4 text-emerald-600" />
                  How It Works
                </button>

                {onReset && (
                  <button
                    type="button"
                    onClick={() => {
                      setMobileMenuOpen(false);
                      onReset();
                    }}
                    disabled={isResetting}
                    className="min-h-[46px] px-4 rounded-2xl bg-white border border-[#EAE7E1] text-xs font-semibold text-slate-800 inline-flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <RotateCcw
                      className={`w-4 h-4 ${isResetting ? "animate-spin" : ""}`}
                    />
                    {isResetting ? "Resetting..." : "Reset Demo"}
                  </button>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* "How this works in 30 seconds" Modal */}
      <AnimatePresence>
        {drawerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="how-it-works-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 backdrop-blur-sm p-4"
            onClick={() => setDrawerOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ duration: 0.2 }}
              className="w-full max-w-xl bg-white border border-[#EAE7E1] rounded-2xl p-5 sm:p-8 shadow-2xl flex flex-col gap-4 sm:gap-5 text-slate-900 max-h-[90svh] overflow-y-auto"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-[#C2411F]">
                    How this works in 30 seconds
                  </span>
                  <h2
                    id="how-it-works-title"
                    className="font-display font-bold text-xl text-slate-900 mt-1"
                  >
                    Blankets &amp; jackets from campus to night shelter
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close guide"
                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full border border-[#EAE7E1] text-slate-500 hover:bg-slate-100 transition-colors shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 flex items-center gap-2.5 text-emerald-900 text-sm">
                <ShieldCheck className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>
                  Safe public demo &mdash; click anything freely and hit{" "}
                  <strong>Reset</strong> anytime.
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {HOW_IT_WORKS.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setDrawerOpen(false)}
                    className="group bg-[#FAF9F7] border border-[#EAE7E1] hover:border-[#C2411F]/50 rounded-xl p-4 flex flex-col gap-1.5 transition-all"
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-[#FFF2EE] text-[#C2411F] text-xs font-bold">
                        {item.step}
                      </span>
                      <ArrowRight className="w-4 h-4 text-slate-400 group-hover:text-[#C2411F] group-hover:translate-x-0.5 transition-all" />
                    </div>
                    <h3 className="font-display font-semibold text-sm text-slate-900 mt-1">
                      {item.title}
                    </h3>
                    <p className="text-xs leading-relaxed text-slate-600">
                      {item.summary}
                    </p>
                  </Link>
                ))}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
