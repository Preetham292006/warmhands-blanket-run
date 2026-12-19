"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import { ArrowRight, RotateCcw, ShieldCheck, X } from "lucide-react";

interface TopBarProps {
  onReset?: () => void;
  isResetting?: boolean;
}

const NAV_ITEMS = [
  { href: "/", label: "Overview" },
  { href: "/intake", label: "Donate" },
  { href: "/race-lab", label: "Volunteer" },
  { href: "/dispatch", label: "Track" },
];

const HOW_IT_WORKS = [
  {
    step: "1",
    title: "Check tonight's cold need",
    href: "/",
    summary:
      "See which Hyderabad night shelters need blankets and coats most based on tonight's overnight forecast.",
  },
  {
    step: "2",
    title: "Donate & AI-verify gear",
    href: "/intake",
    summary:
      "Snap a photo of a jacket or blanket. Our AI verifies warmth and blocks non-winter items or duplicate photos.",
  },
  {
    step: "3",
    title: "Claim without double-booking",
    href: "/race-lab",
    summary:
      "Even if 25 volunteers tap Claim at the exact same instant, only one wins and zero items are oversold.",
  },
  {
    step: "4",
    title: "Track & scan warden QR",
    href: "/dispatch",
    summary:
      "Redirect deliveries during sudden shelter surges and confirm drop-off in English, Telugu, or Hindi.",
  },
];

export function TopBar({ onReset, isResetting = false }: TopBarProps) {
  const pathname = usePathname();
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setDrawerOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [drawerOpen]);

  return (
    <>
      <header className="sticky top-0 z-40 bg-surface/85 backdrop-blur-md border-b border-outline">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-4">
          {/* Left: Brand Mark */}
          <Link
            href="/"
            className="flex items-center gap-2.5 shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-lg"
          >
            <svg
              width="30"
              height="30"
              viewBox="0 0 32 32"
              fill="none"
              aria-hidden="true"
              className="shrink-0"
            >
              <rect width="32" height="32" rx="9" fill="#0F172A" />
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
              <span className="font-display font-bold text-[17px] tracking-tight text-on-surface whitespace-nowrap">
                WarmHands
              </span>
              <span className="hidden xl:inline text-xs font-medium text-on-surface-muted whitespace-nowrap">
                Hyderabad
              </span>
            </div>
          </Link>

          {/* Center: Clean Minimal Links with layoutId Active Pill */}
          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-1 bg-surface-muted/80 border border-outline rounded-full p-1"
          >
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`relative px-4 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${
                    active
                      ? "text-on-surface"
                      : "text-on-surface-secondary hover:text-on-surface"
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
                      className="absolute inset-0 rounded-full bg-surface-elevated shadow-sm border border-outline"
                    />
                  )}
                  <span className="relative z-10">{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Right: Live Pill + Reset + Primary Donate CTA */}
          <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              title="See how WarmHands works"
              aria-label="Open how it works guide"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-elevated border border-outline text-xs font-medium text-on-surface-secondary hover:text-on-surface hover:border-outline-strong transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap"
            >
              <span className="relative flex h-2 w-2">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-success opacity-75" />
                <span className="relative inline-flex rounded-full h-2 w-2 bg-success" />
              </span>
              <span>Live</span>
            </button>

            {onReset && (
              <button
                type="button"
                onClick={onReset}
                disabled={isResetting}
                title="Restore clean demo shelters"
                aria-label="Restore clean demo shelters"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-surface-elevated border border-outline text-xs font-medium text-on-surface-secondary hover:text-on-surface hover:border-outline-strong disabled:opacity-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary whitespace-nowrap"
              >
                <RotateCcw
                  className={`w-3.5 h-3.5 ${isResetting ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span className="hidden sm:inline">
                  {isResetting ? "Resetting..." : "Reset"}
                </span>
              </button>
            )}

            <Link
              href="/intake"
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-primary hover:bg-primary-hover text-on-primary text-sm font-medium shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary whitespace-nowrap"
            >
              <span>Donate Gear</span>
            </Link>
          </div>
        </div>

        {/* Mobile Pill Navigation (<768px) */}
        <nav
          aria-label="Mobile navigation"
          className="md:hidden border-t border-outline px-4 py-2 flex items-center gap-1.5 overflow-x-auto bg-surface/90"
        >
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`px-3.5 py-1.5 rounded-full text-xs font-medium whitespace-nowrap shrink-0 border transition-colors ${
                  active
                    ? "bg-secondary text-on-secondary border-secondary"
                    : "bg-surface-elevated text-on-surface-secondary border-outline hover:text-on-surface"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      {/* Minimal "How it works" Modal/Drawer */}
      <AnimatePresence>
        {drawerOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            role="dialog"
            aria-modal="true"
            aria-labelledby="how-it-works-title"
            className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/40 backdrop-blur-xs p-4"
            onClick={() => setDrawerOpen(false)}
          >
            <motion.div
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 12, scale: 0.98 }}
              transition={{ duration: 0.2 }}
              className="w-full max-w-xl bg-surface-elevated border border-outline rounded-2xl p-6 sm:p-8 shadow-card-hover flex flex-col gap-5"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-start justify-between gap-4">
                <div>
                  <span className="text-xs font-semibold uppercase tracking-wider text-primary">
                    How WarmHands works
                  </span>
                  <h2
                    id="how-it-works-title"
                    className="font-display font-bold text-xl text-on-surface mt-1"
                  >
                    From campus hostel to night shelter
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setDrawerOpen(false)}
                  aria-label="Close guide"
                  className="p-2 rounded-full border border-outline text-on-surface-secondary hover:bg-surface-muted transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-success-container border border-success/20 rounded-xl px-4 py-3 flex items-center gap-2.5 text-on-success-container text-sm">
                <ShieldCheck className="w-4 h-4 shrink-0 text-success" />
                <span>
                  Safe public sandbox &mdash; try every flow freely and click{" "}
                  <strong>Reset</strong> anytime.
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {HOW_IT_WORKS.map((item) => (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setDrawerOpen(false)}
                    className="group bg-surface border border-outline hover:border-primary/50 rounded-xl p-4 flex flex-col gap-1.5 transition-all"
                  >
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-primary-container text-on-primary-container text-xs font-bold">
                        {item.step}
                      </span>
                      <ArrowRight className="w-4 h-4 text-on-surface-muted group-hover:text-primary group-hover:translate-x-0.5 transition-all" />
                    </div>
                    <h3 className="font-display font-semibold text-sm text-on-surface mt-1">
                      {item.title}
                    </h3>
                    <p className="text-xs leading-relaxed text-on-surface-secondary">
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
