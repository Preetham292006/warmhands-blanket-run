"use client";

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
  { href: "/", label: "01 Command Overview" },
  { href: "/intake", label: "02 Donor Pledge Portal" },
  { href: "/race-lab", label: "03 Atomic Batch & Race Lab" },
  { href: "/dispatch", label: "04 Live Dispatch & Audit" },
];

export function TopBar({
  onRefresh,
  isRefreshing = false,
  lastLatencyMs,
  onReset,
  isResetting = false,
}: TopBarProps) {
  const pathname = usePathname();

  return (
    <header className="h-topbar bg-surface-elevated border-b border-outline px-xl flex items-center justify-between gap-lg sticky top-0 z-30">
      <div className="flex items-center gap-md shrink-0">
        <Link
          href="/"
          className="flex items-center gap-sm focus-visible:outline-none"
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
        <span className="h-4 w-px bg-outline" aria-hidden="true" />
        <div className="inline-flex items-center gap-xs px-sm py-xs rounded-sm bg-surface-muted border border-outline">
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

      <nav aria-label="Console views" className="flex items-center gap-lg h-full">
        {NAV_ITEMS.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`h-full inline-flex items-center border-b-2 font-label text-label-md transition-colors duration-state-change ease-state-change ${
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

      <div className="flex items-center gap-sm shrink-0">
        {typeof lastLatencyMs === "number" && (
          <span className="font-mono text-mono-sm text-on-surface-muted tabular-nums">
            {lastLatencyMs}ms
          </span>
        )}
        {onReset && (
          <button
            type="button"
            onClick={onReset}
            disabled={isResetting || isRefreshing}
            className="inline-flex items-center justify-center gap-xs px-md py-sm rounded bg-surface-elevated border border-outline text-on-surface font-label text-label-md hover:bg-surface-muted disabled:opacity-60 transition-colors duration-state-change ease-state-change"
          >
            <span
              className={`material-symbols-outlined text-title-md ${
                isResetting ? "animate-spin" : ""
              }`}
              aria-hidden="true"
            >
              restart_alt
            </span>
            <span>{isResetting ? "Resetting..." : "Reset Demo State"}</span>
          </button>
        )}
        {onRefresh && (
          <button
            type="button"
            onClick={onRefresh}
            disabled={isRefreshing || isResetting}
            className="inline-flex items-center justify-center gap-sm px-lg py-sm rounded bg-primary text-on-primary font-label text-label-md hover:opacity-90 disabled:opacity-60 transition-opacity duration-state-change ease-state-change"
          >
            <span
              className={`material-symbols-outlined text-title-md ${
                isRefreshing ? "animate-spin" : ""
              }`}
              aria-hidden="true"
            >
              sync
            </span>
            <span>{isRefreshing ? "Syncing..." : "Sync Live AWS"}</span>
          </button>
        )}
      </div>
    </header>
  );
}
