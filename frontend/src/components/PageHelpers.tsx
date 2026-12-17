"use client";

import Link from "next/link";

interface PageIntroBannerProps {
  purpose: string;
  tryThis: string;
}

export function PageIntroBanner({ purpose, tryThis }: PageIntroBannerProps) {
  return (
    <div className="bg-surface-elevated border border-outline rounded-md px-lg py-md flex flex-wrap items-center justify-between gap-sm">
      <p className="font-body text-body-md text-on-surface">
        <strong className="font-semibold">{purpose}</strong>{" "}
        <span className="text-on-surface-muted mx-xs">&middot;</span>{" "}
        <span className="text-on-surface-secondary">
          <em>Try clicking:</em> {tryThis}
        </span>
      </p>
    </div>
  );
}

interface NextStepFooterProps {
  nextHref?: string;
  nextLabel?: string;
  backHref?: string;
  backLabel?: string;
  onResetDemo?: () => void;
  isResetting?: boolean;
}

export function NextStepFooter({
  nextHref,
  nextLabel,
  backHref,
  backLabel,
  onResetDemo,
  isResetting = false,
}: NextStepFooterProps) {
  return (
    <footer className="mt-md pt-lg border-t border-outline flex flex-wrap items-center justify-between gap-md">
      <div className="flex items-center gap-sm">
        {backHref && backLabel ? (
          <Link
            href={backHref}
            className="inline-flex items-center gap-xs px-md py-sm rounded bg-surface-elevated border border-outline text-on-surface font-label text-label-md hover:bg-surface-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors"
          >
            <span>{backLabel}</span>
          </Link>
        ) : (
          <span className="font-mono text-mono-sm text-on-surface-muted">
            WarmHands Public Sandbox &middot; ap-south-1
          </span>
        )}
      </div>

      <div className="flex items-center gap-sm">
        {onResetDemo && (
          <button
            type="button"
            disabled={isResetting}
            onClick={onResetDemo}
            title="Restore all 5 shelters to clean demo data"
            className="inline-flex items-center gap-xs px-md py-sm rounded bg-surface-elevated border border-outline text-on-surface font-label text-label-md hover:bg-surface-muted disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors"
          >
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              restart_alt
            </span>
            <span>
              {isResetting ? "Resetting Demo..." : "Reset Demo for Next Visitor"}
            </span>
          </button>
        )}
        {nextHref && nextLabel && (
          <Link
            href={nextHref}
            className="inline-flex items-center gap-xs px-lg py-sm rounded bg-primary text-on-primary font-label text-label-md hover:opacity-90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-secondary transition-opacity"
          >
            <span>{nextLabel}</span>
          </Link>
        )}
      </div>
    </footer>
  );
}
