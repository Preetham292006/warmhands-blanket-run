"use client";

import Link from "next/link";
import { ArrowRight, CheckCircle2 } from "lucide-react";

interface GuidedStepBarProps {
  currentStep: 1 | 2 | 3 | 4;
  nextHref?: string;
  nextLabel?: string;
  nextHint?: string;
}

const STEPS = [
  { num: 1, label: "Donate", href: "/intake" },
  { num: 2, label: "Volunteer", href: "/race-lab" },
  { num: 3, label: "Track", href: "/dispatch" },
  { num: 4, label: "Confirm", href: "/dispatch#warden-qr" },
];

export function GuidedStepBar({
  currentStep,
  nextHref,
  nextLabel,
  nextHint,
}: GuidedStepBarProps) {
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#EAE7E1] bg-white px-4 py-2.5 shadow-sm">
        <span className="text-[11px] font-semibold text-slate-500">
          Your 4-step rescue journey
        </span>
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {STEPS.map((step, idx) => {
            const done = step.num < currentStep;
            const active = step.num === currentStep;
            return (
              <div key={step.num} className="flex items-center gap-1.5">
                <Link
                  href={step.href}
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium transition-colors ${
                    active
                      ? "bg-[#D94E28] text-white"
                      : done
                      ? "bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                      : "bg-[#FAF9F7] text-slate-600 hover:bg-slate-100"
                  }`}
                >
                  {done ? (
                    <CheckCircle2 className="h-3.5 w-3.5" />
                  ) : (
                    <span>{step.num}.</span>
                  )}
                  <span>{step.label}</span>
                </Link>
                {idx < STEPS.length - 1 && (
                  <span className="text-xs text-slate-300" aria-hidden="true">
                    →
                  </span>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {nextHref && nextLabel && (
        <div className="flex flex-col gap-3 rounded-2xl border border-[#EAE7E1] bg-white p-4 shadow-sm sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="text-xs font-semibold text-slate-500">
              Ready for the next step?
            </div>
            {nextHint && (
              <p className="mt-0.5 text-sm text-slate-700">{nextHint}</p>
            )}
          </div>
          <Link
            href={nextHref}
            className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#0F172A] px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-slate-800"
          >
            <span>{nextLabel}</span>
            <ArrowRight className="h-4 w-4" />
          </Link>
        </div>
      )}
    </div>
  );
}
