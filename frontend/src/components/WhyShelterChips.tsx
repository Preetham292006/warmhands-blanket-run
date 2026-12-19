"use client";

import { useState } from "react";
import { MapPin, PackageOpen, ThermometerSnowflake } from "lucide-react";

interface WhyShelterChipsProps {
  shelterName: string;
  tempC?: number;
  remainingNeed?: number;
  distanceKm?: number;
  etaMins?: number;
  compact?: boolean;
}

type ActiveReason = "temp" | "need" | "distance" | null;

export function WhyShelterChips({
  shelterName,
  tempC = 15,
  remainingNeed = 0,
  distanceKm = 2.5,
  etaMins,
  compact = false,
}: WhyShelterChipsProps) {
  const [active, setActive] = useState<ActiveReason>(null);
  const roundedTemp = Math.round(Number(tempC) * 10) / 10;
  const roundedKm = Math.round(Number(distanceKm) * 10) / 10;
  const calcEta =
    etaMins ?? Math.max(4, Math.round((Math.max(0.3, roundedKm) / 20) * 60));

  const toggle = (key: Exclude<ActiveReason, null>) => {
    setActive((prev) => (prev === key ? null : key));
  };

  const explanations: Record<Exclude<ActiveReason, null>, string> = {
    temp: `Live tonight forecast is ${roundedTemp}°C, so ${shelterName} moves up the list to protect people sleeping outside.`,
    need: `${shelterName} still needs ${remainingNeed} warm items (${remainingNeed} blankets or jackets short of tonight's goal).`,
    distance: `${shelterName} is ${roundedKm} km away (~${calcEta} min by scooter), so volunteers can hand off warm clothes quickly.`,
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-semibold text-slate-500">
          Why this shelter?
        </span>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggle("temp");
          }}
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
            active === "temp"
              ? "border-[#D94E28] bg-[#FFF2EE] text-[#B83E1D]"
              : "border-[#EAE7E1] bg-[#FAF9F7] text-slate-700 hover:border-slate-300"
          }`}
        >
          <ThermometerSnowflake className="h-3 w-3 text-[#D94E28]" />
          <span>{roundedTemp <= 14 ? "Coldest" : "Tonight"} ({roundedTemp}°C)</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggle("need");
          }}
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
            active === "need"
              ? "border-[#D94E28] bg-[#FFF2EE] text-[#B83E1D]"
              : "border-[#EAE7E1] bg-[#FAF9F7] text-slate-700 hover:border-slate-300"
          }`}
        >
          <PackageOpen className="h-3 w-3 text-amber-600" />
          <span>Shortage ({remainingNeed} items needed)</span>
        </button>

        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            toggle("distance");
          }}
          className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors ${
            active === "distance"
              ? "border-[#D94E28] bg-[#FFF2EE] text-[#B83E1D]"
              : "border-[#EAE7E1] bg-[#FAF9F7] text-slate-700 hover:border-slate-300"
          }`}
        >
          <MapPin className="h-3 w-3 text-emerald-600" />
          <span>
            Closest ({roundedKm} km{!compact ? ` · ~${calcEta} min` : ""})
          </span>
        </button>
      </div>

      {active && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="rounded-xl border border-[#EAE7E1] bg-[#FAF9F7] px-3 py-2 text-xs leading-relaxed text-slate-700"
        >
          {explanations[active]}
        </div>
      )}
    </div>
  );
}
