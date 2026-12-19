"use client";

import { RotateCcw } from "lucide-react";

interface SiteFooterProps {
  onReset?: () => void;
  isResetting?: boolean;
}

export function SiteFooter({ onReset, isResetting = false }: SiteFooterProps) {
  return (
    <footer className="border-t border-outline bg-surface-elevated/70 mt-auto">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-on-surface-muted">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-display font-semibold text-on-surface">
            WarmHands
          </span>
          <span>&middot;</span>
          <span>Safe public sandbox &mdash; click anything freely.</span>
          <span>&middot;</span>
          <span className="font-mono text-[11px] text-on-surface-muted">
            AWS ap-south-1
          </span>
        </div>

        <div className="flex items-center gap-4">
          {onReset && (
            <button
              type="button"
              onClick={onReset}
              disabled={isResetting}
              className="min-h-[44px] px-2 inline-flex items-center gap-1.5 text-on-surface-secondary hover:text-on-surface font-medium transition-colors disabled:opacity-50"
            >
              <RotateCcw
                className={`w-3.5 h-3.5 ${isResetting ? "animate-spin" : ""}`}
                aria-hidden="true"
              />
              <span>{isResetting ? "Resetting..." : "Reset Demo"}</span>
            </button>
          )}
          <a
            href="https://github.com/Preetham292006/warmhands-blanket-run"
            target="_blank"
            rel="noopener noreferrer"
            className="min-h-[44px] px-2 inline-flex items-center text-on-surface-secondary hover:text-on-surface font-medium transition-colors"
          >
            GitHub
          </a>
        </div>
      </div>
    </footer>
  );
}
