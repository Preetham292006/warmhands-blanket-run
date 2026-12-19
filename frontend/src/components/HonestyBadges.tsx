"use client";

import { CloudRain, Database, ShieldCheck } from "lucide-react";

interface HonestyBadgesProps {
  weatherSource?: string;
  sheltersCount?: number;
  dark?: boolean;
}

export function HonestyBadges({
  weatherSource = "live",
  sheltersCount = 5,
  dark = false,
}: HonestyBadgesProps) {
  const pillClass = dark
    ? "border-white/15 bg-white/5 text-slate-300"
    : "border-[#EAE7E1] bg-white text-slate-600";

  return (
    <div className="flex flex-wrap items-center gap-2 text-[11px] font-medium">
      <span
        title="Real Hyderabad overnight temperature from Open-Meteo"
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${pillClass}`}
      >
        <CloudRain className="h-3 w-3 text-amber-500" />
        <span>
          Live Weather ({weatherSource === "cached" ? "Cached" : "Open-Meteo"})
        </span>
      </span>
      <span
        title="Live serverless AWS backend in Mumbai (ap-south-1)"
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${pillClass}`}
      >
        <Database className="h-3 w-3 text-emerald-500" />
        <span>Live AWS (Mumbai)</span>
      </span>
      <span
        title="Realistic Hyderabad shelter profiles seeded for safe public demos"
        className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 ${pillClass}`}
      >
        <ShieldCheck className="h-3 w-3 text-[#D94E28]" />
        <span>Demo Shelters ({sheltersCount})</span>
      </span>
    </div>
  );
}
