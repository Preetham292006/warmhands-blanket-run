"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

interface TopBarProps {
  onRefresh?: () => void;
  isRefreshing?: boolean;
  lastLatencyMs?: number | null;
  onReset?: () => void;
  isResetting?: boolean;
}

const NAV_ITEMS = [
  { href: "/", label: "1. Live Map" },
  { href: "/intake", label: "2. Donate Gear" },
  { href: "/race-lab", label: "3. Double-Claim Test" },
  { href: "/dispatch", label: "4. Delivery & QR" },
];

const GUIDE_STEPS = [
  {
    step: "Step 1",
    title: "1. Live Map",
    href: "/",
    summary:
      "See which Hyderabad night shelters need winter blankets most tonight and test a 9°C cold snap.",
  },
  {
    step: "Step 2",
    title: "2. Donate Gear",
    href: "/intake",
    summary:
      "Upload a jacket or blanket photo — AI checks it, draws bounding boxes, and blocks fakes or duplicate photos.",
  },
  {
    step: "Step 3",
    title: "3. Double-Claim Test",
    href: "/race-lab",
    summary:
      "Click once to simulate 25 volunteers claiming the same batch at once — only 1 wins and 24 are safely blocked.",
  },
  {
    step: "Step 4",
    title: "4. Delivery & QR",
    href: "/dispatch",
    summary:
      "Reroute a live delivery during an emergency surge, verify zero log tampering, and scan the QR code with your phone.",
  },
];

export function TopBar({
  onRefresh,
  isRefreshing = false,
  lastLatencyMs,
  onReset,
  isResetting = false,
}: TopBarProps) {
  const pathname = usePathname();
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    if (!guideOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setGuideOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [guideOpen]);

  return (
    <>
      <header className="bg-surface-elevated border-b border-outline sticky top-0 z-30">
        <div className="px-md md:px-xl h-topbar flex items-center justify-between gap-sm">
          {/* Left: Brand + Region */}
          <div className="flex items-center gap-sm md:gap-md shrink-0">
            <Link
              href="/"
              className="flex items-center gap-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
            >
              <svg
                width="24"
                height="24"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <rect x="2" y="2" width="20" height="20" rx="4" fill="#0F172A" />
                <path
                  d="M7 13.5L12 8.5L17 13.5"
                  stroke="#D95D39"
                  strokeWidth="2.2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M9 16.5H15"
                  stroke="#FFFFFF"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
              <span className="font-title text-title-md text-on-surface">
                WarmHands
              </span>
            </Link>
            <span className="hidden sm:inline-block h-4 w-px bg-outline" aria-hidden="true" />
            <div className="hidden sm:inline-flex items-center gap-xs px-sm py-xs rounded-sm bg-surface-muted border border-outline">
              <span
                role="status"
                aria-label="ap-south-1 live"
                className="inline-flex h-2 w-2 rounded-full bg-success animate-pulse"
              />
              <span className="font-mono text-mono-sm text-on-surface tabular-nums">
                ap-south-1 (Mumbai)
              </span>
            </div>
          </div>

          {/* Desktop Nav Tabs */}
          <nav
            aria-label="Console views"
            className="hidden md:flex items-center gap-lg h-full"
          >
            {NAV_ITEMS.map((item) => {
              const active = pathname === item.href;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`h-full inline-flex items-center border-b-2 font-label text-label-md whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors duration-state-change ease-state-change ${
                    active
                      ? "border-primary text-on-surface"
                      : "border-transparent text-on-surface-muted hover:text-on-surface"
                  }`}
                >
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          {/* Right Actions */}
          <div className="flex items-center gap-xs sm:gap-sm shrink-0">
            {typeof lastLatencyMs === "number" && (
              <span
                title="Latest live API response time"
                className="hidden lg:inline font-mono text-mono-sm text-on-surface-muted tabular-nums"
              >
                {lastLatencyMs}ms
              </span>
            )}
            <button
              type="button"
              onClick={() => setGuideOpen(true)}
              aria-label="Open WarmHands 4-step guide"
              title="How to try WarmHands (no sign-up needed)"
              className="inline-flex items-center justify-center gap-xs px-sm sm:px-md py-xs sm:py-sm rounded bg-surface-muted border border-outline text-on-surface font-label text-label-md hover:bg-outline/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors"
            >
              <span
                className="material-symbols-outlined text-title-md"
                aria-hidden="true"
              >
                help
              </span>
              <span>Guide</span>
            </button>
            {onReset && (
              <button
                type="button"
                onClick={onReset}
                disabled={isResetting || isRefreshing}
                aria-label="Restore all 5 shelters to clean demo data"
                title="Restore all 5 shelters to clean demo data"
                className="inline-flex items-center justify-center gap-xs px-sm sm:px-md py-xs sm:py-sm rounded bg-surface-elevated border border-outline text-on-surface font-label text-label-md hover:bg-surface-muted disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors"
              >
                <span
                  className={`material-symbols-outlined text-title-md ${
                    isResetting ? "animate-spin" : ""
                  }`}
                  aria-hidden="true"
                >
                  restart_alt
                </span>
                <span className="hidden sm:inline">
                  {isResetting ? "Resetting..." : "Reset Demo"}
                </span>
              </button>
            )}
            {onRefresh && (
              <button
                type="button"
                onClick={onRefresh}
                disabled={isRefreshing || isResetting}
                aria-label="Reload latest live data from AWS"
                title="Reload latest live data from AWS"
                className="inline-flex items-center justify-center gap-xs px-sm sm:px-md py-xs sm:py-sm rounded bg-primary text-on-primary font-label text-label-md hover:opacity-90 disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary transition-opacity"
              >
                <span
                  className={`material-symbols-outlined text-title-md ${
                    isRefreshing ? "animate-spin" : ""
                  }`}
                  aria-hidden="true"
                >
                  sync
                </span>
                <span>{isRefreshing ? "Refreshing..." : "Refresh"}</span>
              </button>
            )}
          </div>
        </div>

        {/* Mobile Scrollable Pill Nav (<768px) */}
        <nav
          aria-label="Mobile console views"
          className="md:hidden border-t border-outline px-md py-xs flex items-center gap-xs overflow-x-auto bg-surface"
        >
          {NAV_ITEMS.map((item) => {
            const active = pathname === item.href;
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`px-md py-xs rounded-full font-label text-label-sm whitespace-nowrap shrink-0 border transition-colors ${
                  active
                    ? "bg-primary text-on-primary border-primary"
                    : "bg-surface-elevated text-on-surface-secondary border-outline hover:text-on-surface"
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      {/* ? Guide Modal */}
      {guideOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="warmhands-guide-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-on-surface/50 p-lg"
          onClick={() => setGuideOpen(false)}
        >
          <div
            className="w-full max-w-2xl bg-surface-elevated border border-outline rounded-lg p-xl flex flex-col gap-lg shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-start justify-between gap-md border-b border-outline pb-md">
              <div className="flex flex-col gap-xs">
                <span className="font-mono text-mono-sm text-primary uppercase">
                  Public Interactive Sandbox
                </span>
                <h2
                  id="warmhands-guide-title"
                  className="font-headline text-headline-md text-on-surface"
                >
                  How to Try WarmHands (No Sign-Up Needed)
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setGuideOpen(false)}
                aria-label="Close guide"
                className="px-sm py-xs rounded border border-outline text-on-surface-secondary hover:bg-surface-muted font-label text-label-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                Close
              </button>
            </div>

            <div className="bg-success-container border border-success rounded-md px-md py-sm flex items-center gap-sm text-on-success-container">
              <span className="material-symbols-outlined text-title-md" aria-hidden="true">
                verified_user
              </span>
              <p className="font-body text-body-sm">
                This is a safe public demo. Click anything you like &mdash; hit{" "}
                <strong>Reset Demo</strong> anytime.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-md">
              {GUIDE_STEPS.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setGuideOpen(false)}
                  className="bg-surface border border-outline hover:border-primary rounded-md p-md flex flex-col gap-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-mono text-mono-sm text-primary">
                      {item.step}
                    </span>
                    <span className="material-symbols-outlined text-title-md text-on-surface-muted" aria-hidden="true">
                      arrow_forward
                    </span>
                  </div>
                  <h3 className="font-title text-title-md text-on-surface">
                    {item.title}
                  </h3>
                  <p className="font-body text-body-sm text-on-surface-secondary">
                    {item.summary}
                  </p>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
