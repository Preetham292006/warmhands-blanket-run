"use client";

import { useEffect, useRef } from "react";
import { motion } from "framer-motion";
import { Check, Lock, ShieldCheck } from "lucide-react";
import ClickSpark, { type ClickSparkHandle } from "@/components/fx/ClickSpark";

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
  const sparkRef = useRef<ClickSparkHandle | null>(null);
  const arenaBoxRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (phase === "settled" && winnersCount > 0 && arenaBoxRef.current) {
      const rect = arenaBoxRef.current.getBoundingClientRect();
      const isMobile = window.innerWidth < 768;
      const x = isMobile ? rect.width * 0.5 : rect.width * 0.78;
      const y = isMobile ? rect.height * 0.74 : rect.height * 0.45;
      const t = setTimeout(() => {
        sparkRef.current?.spark(x, y);
      }, 140);
      return () => clearTimeout(t);
    }
  }, [phase, winnersCount]);

  // Desktop left-to-right coordinates (720 x 260)
  const desktopDots = Array.from({ length: threadCount }, (_, idx) => {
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

  // Mobile vertical top-to-bottom coordinates (360 x 400)
  const mobileDots = Array.from({ length: threadCount }, (_, idx) => {
    if (threadCount === 2) {
      return {
        idx,
        label: String(idx + 1),
        startX: idx === 0 ? 116 : 244,
        startY: 88,
      };
    }
    const col = idx % 5;
    const row = Math.floor(idx / 5);
    return {
      idx,
      label: String(idx + 1),
      startX: 48 + col * 66,
      startY: 36 + row * 40,
    };
  });

  const dTargetX = 562;
  const dTargetY = 130;

  const mTargetX = 180;
  const mTargetY = 328;

  return (
    <ClickSpark
      ref={sparkRef}
      sparkColor={["#10B981", "#34D399", "#F59E0B"]}
      sparkCount={18}
      sparkRadius={42}
      sparkSize={12}
      duration={580}
    >
      <div
        ref={arenaBoxRef}
        className="relative rounded-2xl border border-white/10 bg-[#121110] p-3.5 sm:p-5 overflow-hidden"
      >
        {/* Subtle radial grid backdrop */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 opacity-30 [background-image:radial-gradient(rgba(255,255,255,0.16)_1px,transparent_1px)] [background-size:20px_20px]"
        />

        {/* DESKTOP ARENA (>=768px): Left-to-Right Horizontal */}
        <div className="relative z-10 hidden md:block w-full overflow-hidden">
          <svg
            viewBox="0 0 720 260"
            className="w-full h-auto max-h-[275px] select-none"
            role="img"
            aria-label="Concurrent volunteer pickup arena"
          >
            <defs>
              <radialGradient id="coreGlowD" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#10B981" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="amberGlowD" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#D94E28" stopOpacity="0.38" />
                <stop offset="100%" stopColor="#D94E28" stopOpacity="0" />
              </radialGradient>
            </defs>

            <circle
              cx={dTargetX}
              cy={dTargetY}
              r={84}
              fill={
                phase === "settled" && winnersCount > 0
                  ? "url(#coreGlowD)"
                  : "url(#amberGlowD)"
              }
            />

            {desktopDots.map((d) => {
              const isWinPath =
                phase === "settled" && d.idx === winnerIndex && winnersCount > 0;
              const ctrlX = (d.startX + dTargetX) * 0.52;
              const ctrlY = d.startY + (dTargetY - d.startY) * 0.18;
              return (
                <path
                  key={`d-arc-${d.idx}`}
                  d={`M ${d.startX} ${d.startY} Q ${ctrlX} ${ctrlY} ${
                    dTargetX - 52
                  } ${dTargetY}`}
                  fill="none"
                  stroke={
                    isWinPath
                      ? "#10B981"
                      : phase === "settled"
                      ? "#E11D48"
                      : "rgba(255,255,255,0.14)"
                  }
                  strokeWidth={isWinPath ? 2.4 : 1}
                  strokeDasharray={isWinPath ? undefined : "4 6"}
                  opacity={
                    isWinPath ? 0.95 : phase === "settled" ? 0.25 : 0.65
                  }
                />
              );
            })}

            <g transform={`translate(${dTargetX}, ${dTargetY})`}>
              {phase === "settled" && winnersCount > 0 && (
                <>
                  <motion.circle
                    r={52}
                    fill="none"
                    stroke="#10B981"
                    strokeWidth={2.5}
                    initial={{ scale: 0.85, opacity: 0.9 }}
                    animate={{ scale: 1.55, opacity: 0 }}
                    transition={{
                      duration: 1.35,
                      repeat: Infinity,
                      ease: "easeOut",
                    }}
                  />
                  <motion.circle
                    r={48}
                    fill="none"
                    stroke="#34D399"
                    strokeWidth={1.5}
                    initial={{ scale: 0.9, opacity: 0.7 }}
                    animate={{ scale: 1.35, opacity: 0 }}
                    transition={{
                      duration: 1.35,
                      delay: 0.35,
                      repeat: Infinity,
                      ease: "easeOut",
                    }}
                  />
                </>
              )}

              <circle
                r={47}
                fill={
                  phase === "settled" && winnersCount > 0
                    ? "#064E3B"
                    : "#1C1917"
                }
                stroke={
                  phase === "settled" && winnersCount > 0
                    ? "#10B981"
                    : "#D94E28"
                }
                strokeWidth={2.5}
              />

              <text
                y={-5}
                textAnchor="middle"
                className="fill-white text-[12px] font-bold"
                style={{ fontFamily: "var(--font-display), sans-serif" }}
              >
                Shelter Batch
              </text>
              <text
                y={13}
                textAnchor="middle"
                className="fill-zinc-300 text-[10px]"
                style={{ fontFamily: "var(--font-sans), sans-serif" }}
              >
                {phase === "settled"
                  ? winnersCount > 0
                    ? "Locked (1 only)"
                    : "Already covered"
                  : phase === "racing"
                  ? "Checking lock..."
                  : "Ready for pickup"}
              </text>
            </g>

            {desktopDots.map((d) => {
              const isWinner =
                phase === "settled" && d.idx === winnerIndex && winnersCount > 0;
              const isBlocked = phase === "settled" && !isWinner;

              let destX = d.startX;
              let destY = d.startY;

              if (phase === "racing") {
                destX = dTargetX - 92 - (d.idx % 3) * 14;
                destY = dTargetY + (d.startY - dTargetY) * 0.22;
              } else if (isWinner) {
                destX = dTargetX - 54;
                destY = dTargetY;
              } else if (isBlocked) {
                destX = d.startX + 104;
                destY = d.startY + (d.startY < dTargetY ? -7 : 7);
              }

              const radius = threadCount === 2 ? 18 : 13.5;

              return (
                <motion.g
                  key={`d-dot-${threadCount}-${d.idx}`}
                  initial={{ x: d.startX, y: d.startY }}
                  animate={{ x: destX, y: destY }}
                  transition={{
                    type: "spring",
                    stiffness: isWinner ? 250 : 185,
                    damping: isWinner ? 20 : 17,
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
                        ? "#10B981"
                        : isBlocked
                        ? "rgba(225, 29, 72, 0.16)"
                        : phase === "racing"
                        ? "rgba(217, 78, 40, 0.3)"
                        : "#1F1D1B"
                    }
                    stroke={
                      isWinner
                        ? "#6EE7B7"
                        : isBlocked
                        ? "#FB7185"
                        : "#F59E0B"
                    }
                    strokeWidth={isWinner ? 2.5 : 1.5}
                  />
                  <text
                    y={4}
                    textAnchor="middle"
                    className={`text-[10px] font-semibold ${
                      isWinner
                        ? "fill-slate-950"
                        : isBlocked
                        ? "fill-rose-200"
                        : "fill-zinc-100"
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

        {/* MOBILE ARENA (<768px): Dedicated Top-to-Bottom Vertical Layout */}
        <div className="relative z-10 md:hidden w-full overflow-hidden">
          <svg
            viewBox="0 0 360 400"
            className="w-full h-auto select-none"
            role="img"
            aria-label="Mobile vertical volunteer pickup contention arena"
          >
            <defs>
              <radialGradient id="coreGlowM" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#10B981" stopOpacity="0.45" />
                <stop offset="100%" stopColor="#10B981" stopOpacity="0" />
              </radialGradient>
              <radialGradient id="amberGlowM" cx="50%" cy="50%" r="50%">
                <stop offset="0%" stopColor="#D94E28" stopOpacity="0.38" />
                <stop offset="100%" stopColor="#D94E28" stopOpacity="0" />
              </radialGradient>
            </defs>

            <circle
              cx={mTargetX}
              cy={mTargetY}
              r={84}
              fill={
                phase === "settled" && winnersCount > 0
                  ? "url(#coreGlowM)"
                  : "url(#amberGlowM)"
              }
            />

            {mobileDots.map((d) => {
              const isWinPath =
                phase === "settled" && d.idx === winnerIndex && winnersCount > 0;
              const ctrlX = d.startX + (mTargetX - d.startX) * 0.25;
              const ctrlY = (d.startY + mTargetY) * 0.55;
              return (
                <path
                  key={`m-arc-${d.idx}`}
                  d={`M ${d.startX} ${d.startY} Q ${ctrlX} ${ctrlY} ${mTargetX} ${
                    mTargetY - 54
                  }`}
                  fill="none"
                  stroke={
                    isWinPath
                      ? "#10B981"
                      : phase === "settled"
                      ? "#E11D48"
                      : "rgba(255,255,255,0.14)"
                  }
                  strokeWidth={isWinPath ? 2.5 : 1}
                  strokeDasharray={isWinPath ? undefined : "4 6"}
                  opacity={
                    isWinPath ? 0.95 : phase === "settled" ? 0.25 : 0.65
                  }
                />
              );
            })}

            <g transform={`translate(${mTargetX}, ${mTargetY})`}>
              {phase === "settled" && winnersCount > 0 && (
                <motion.circle
                  r={52}
                  fill="none"
                  stroke="#10B981"
                  strokeWidth={2.5}
                  initial={{ scale: 0.85, opacity: 0.9 }}
                  animate={{ scale: 1.5, opacity: 0 }}
                  transition={{
                    duration: 1.35,
                    repeat: Infinity,
                    ease: "easeOut",
                  }}
                />
              )}

              <circle
                r={50}
                fill={
                  phase === "settled" && winnersCount > 0
                    ? "#064E3B"
                    : "#1C1917"
                }
                stroke={
                  phase === "settled" && winnersCount > 0
                    ? "#10B981"
                    : "#D94E28"
                }
                strokeWidth={2.5}
              />

              <text
                y={-5}
                textAnchor="middle"
                className="fill-white text-[13px] font-bold"
                style={{ fontFamily: "var(--font-display), sans-serif" }}
              >
                Shelter Batch
              </text>
              <text
                y={14}
                textAnchor="middle"
                className="fill-zinc-300 text-[11px]"
                style={{ fontFamily: "var(--font-sans), sans-serif" }}
              >
                {phase === "settled"
                  ? winnersCount > 0
                    ? "Locked (1 only)"
                    : "Already covered"
                  : phase === "racing"
                  ? "Checking lock..."
                  : "Ready for pickup"}
              </text>
            </g>

            {mobileDots.map((d) => {
              const isWinner =
                phase === "settled" && d.idx === winnerIndex && winnersCount > 0;
              const isBlocked = phase === "settled" && !isWinner;

              let destX = d.startX;
              let destY = d.startY;

              if (phase === "racing") {
                destX = mTargetX + (d.startX - mTargetX) * 0.25;
                destY = mTargetY - 96 - (d.idx % 3) * 14;
              } else if (isWinner) {
                destX = mTargetX;
                destY = mTargetY - 64;
              } else if (isBlocked) {
                destX = d.startX + (d.startX < mTargetX ? -6 : 6);
                destY = d.startY + 42;
              }

              const radius = threadCount === 2 ? 22 : 14.5;

              return (
                <motion.g
                  key={`m-dot-${threadCount}-${d.idx}`}
                  initial={{ x: d.startX, y: d.startY }}
                  animate={{ x: destX, y: destY }}
                  transition={{
                    type: "spring",
                    stiffness: isWinner ? 250 : 185,
                    damping: isWinner ? 20 : 17,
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
                        ? "#10B981"
                        : isBlocked
                        ? "rgba(225, 29, 72, 0.18)"
                        : phase === "racing"
                        ? "rgba(217, 78, 40, 0.3)"
                        : "#1F1D1B"
                    }
                    stroke={
                      isWinner
                        ? "#6EE7B7"
                        : isBlocked
                        ? "#FB7185"
                        : "#F59E0B"
                    }
                    strokeWidth={isWinner ? 2.5 : 1.5}
                  />
                  <text
                    y={4.5}
                    textAnchor="middle"
                    className={`text-[12px] font-bold ${
                      isWinner
                        ? "fill-slate-950"
                        : isBlocked
                        ? "fill-rose-200"
                        : "fill-zinc-100"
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
        <div className="relative z-10 mt-3 pt-3 border-t border-white/10 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-zinc-300">
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 inline-block" />
              Winner (Pickup approved)
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-500/30 border border-rose-400 inline-block" />
              Blocked (409)
            </span>
            <span className="inline-flex items-center gap-1.5 text-zinc-400">
              <Lock className="w-3.5 h-3.5 shrink-0" />
              Target: <strong className="text-white">{shelterName}</strong>
            </span>
          </div>

          {phase === "settled" && (
            <div className="flex flex-wrap items-center gap-2 font-semibold">
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/30 text-emerald-200">
                <Check className="w-3 h-3" />
                {winnersCount} Approved
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-rose-500/20 border border-rose-400/30 text-rose-200">
                {blockedCount} Blocked
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white/10 border border-white/15 text-white">
                <ShieldCheck className="w-3 h-3 text-emerald-400" />
                {oversoldCount} Oversold
              </span>
            </div>
          )}
        </div>
      </div>
    </ClickSpark>
  );
}
