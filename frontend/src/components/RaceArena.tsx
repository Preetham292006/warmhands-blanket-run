"use client";

import { motion } from "framer-motion";
import { Check, Lock, ShieldCheck } from "lucide-react";

export interface RaceArenaProps {
  threadCount: 2 | 25;
  phase: "idle" | "racing" | "settled";
  winnerIndex: number;
  shelterName: string;
  winnersCount: number;
  blockedCount: number;
  oversoldCount: number;
}

export function RaceArena({
  threadCount,
  phase,
  winnerIndex,
  shelterName,
  winnersCount,
  blockedCount,
  oversoldCount,
}: RaceArenaProps) {
  const dots = Array.from({ length: threadCount }, (_, idx) => {
    if (threadCount === 2) {
      return {
        idx,
        label: String(idx + 1),
        startX: 118,
        startY: idx === 0 ? 86 : 174,
      };
    }
    const col = idx % 5;
    const row = Math.floor(idx / 5);
    return {
      idx,
      label: String(idx + 1),
      startX: 52 + col * 44,
      startY: 38 + row * 46,
    };
  });

  const targetX = 562;
  const targetY = 130;

  return (
    <div className="rounded-2xl border border-[#EAE7E1] bg-[#FAF9F7] p-4 sm:p-5">
      <div className="w-full overflow-hidden">
        <svg
          viewBox="0 0 720 260"
          className="w-full h-auto max-h-[270px] select-none"
          role="img"
          aria-label="Concurrent volunteer claim simulation arena"
        >
          {/* Subtle guide lanes */}
          {dots.map((d) => (
            <line
              key={`lane-${d.idx}`}
              x1={d.startX}
              y1={d.startY}
              x2={targetX - 58}
              y2={targetY}
              stroke={
                phase === "settled" && d.idx === winnerIndex
                  ? "#10B981"
                  : "#E2DFD7"
              }
              strokeWidth={
                phase === "settled" && d.idx === winnerIndex ? 2 : 1
              }
              strokeDasharray={
                phase === "settled" && d.idx === winnerIndex
                  ? undefined
                  : "4 5"
              }
              opacity={
                phase === "settled" && d.idx === winnerIndex ? 0.85 : 0.45
              }
            />
          ))}

          {/* Central Shelter Batch Node */}
          <g transform={`translate(${targetX}, ${targetY})`}>
            {phase === "settled" && winnersCount > 0 && (
              <motion.circle
                r={54}
                fill="none"
                stroke="#10B981"
                strokeWidth={2}
                initial={{ scale: 0.85, opacity: 0.8 }}
                animate={{ scale: 1.25, opacity: 0 }}
                transition={{
                  duration: 1.5,
                  repeat: Infinity,
                  ease: "easeOut",
                }}
              />
            )}

            <circle
              r={46}
              fill={
                phase === "settled" && winnersCount > 0 ? "#ECFDF5" : "#FFFFFF"
              }
              stroke={
                phase === "settled" && winnersCount > 0 ? "#059669" : "#D94E28"
              }
              strokeWidth={2.5}
            />

            <text
              y={-6}
              textAnchor="middle"
              className="fill-slate-900 text-[12px] font-bold"
              style={{ fontFamily: "var(--font-display), sans-serif" }}
            >
              Shelter Batch
            </text>
            <text
              y={12}
              textAnchor="middle"
              className="fill-slate-500 text-[10px]"
              style={{ fontFamily: "var(--font-sans), sans-serif" }}
            >
              {phase === "settled"
                ? winnersCount > 0
                  ? "Locked (1 only)"
                  : "Already covered"
                : phase === "racing"
                ? "Checking lock..."
                : "1 batch open"}
            </text>
          </g>

          {/* Animated Volunteer Dots */}
          {dots.map((d) => {
            const isWinner = phase === "settled" && d.idx === winnerIndex && winnersCount > 0;
            const isBlocked = phase === "settled" && !isWinner;

            let destX = d.startX;
            let destY = d.startY;

            if (phase === "racing") {
              destX = targetX - 90 - (d.idx % 3) * 14;
              destY = targetY + ((d.startY - targetY) * 0.25);
            } else if (isWinner) {
              destX = targetX - 54;
              destY = targetY;
            } else if (isBlocked) {
              destX = d.startX + 110;
              destY = d.startY + (d.startY < targetY ? -6 : 6);
            }

            const radius = threadCount === 2 ? 18 : 13.5;

            return (
              <motion.g
                key={`dot-${threadCount}-${d.idx}`}
                initial={{ x: d.startX, y: d.startY }}
                animate={{ x: destX, y: destY }}
                transition={{
                  type: "spring",
                  stiffness: isWinner ? 240 : 180,
                  damping: isWinner ? 20 : 18,
                  delay:
                    phase === "racing"
                      ? d.idx * 0.012
                      : isWinner
                      ? 0.04
                      : d.idx * 0.01,
                }}
              >
                <circle
                  r={radius}
                  fill={
                    isWinner
                      ? "#059669"
                      : isBlocked
                      ? "#FFF1F2"
                      : phase === "racing"
                      ? "#FFF2EE"
                      : "#FFFFFF"
                  }
                  stroke={
                    isWinner
                      ? "#047857"
                      : isBlocked
                      ? "#E11D48"
                      : "#D94E28"
                  }
                  strokeWidth={isWinner ? 2.5 : 1.75}
                />
                <text
                  y={4}
                  textAnchor="middle"
                  className={`text-[10px] font-semibold ${
                    isWinner
                      ? "fill-white"
                      : isBlocked
                      ? "fill-rose-700"
                      : "fill-slate-800"
                  }`}
                  style={{ fontFamily: "var(--font-sans), sans-serif" }}
                >
                  {isWinner ? "✓" : d.label}
                </text>
              </motion.g>
            );
          })}
        </svg>
      </div>

      {/* Arena Legend & Status Strip */}
      <div className="mt-3 pt-3 border-t border-[#EAE7E1] flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-4 text-slate-600">
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-600 inline-block" />
            Winner (Claim approved)
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full bg-rose-100 border border-rose-500 inline-block" />
            Safely blocked (409 Conflict)
          </span>
          <span className="inline-flex items-center gap-1.5 text-slate-500">
            <Lock className="w-3.5 h-3.5" />
            Target: <strong className="text-slate-800">{shelterName}</strong>
          </span>
        </div>

        {phase === "settled" && (
          <div className="flex items-center gap-2 font-semibold">
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700">
              <Check className="w-3 h-3" />
              {winnersCount} Approved
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-50 border border-rose-200 text-rose-700">
              {blockedCount} Blocked
            </span>
            <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-slate-900 text-white">
              <ShieldCheck className="w-3 h-3 text-emerald-400" />
              {oversoldCount} Oversold
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
