"use client";

import type { CSSProperties } from "react";

export interface BorderBeamProps {
  size?: number;
  duration?: number;
  colorFrom?: string;
  colorTo?: string;
  borderWidth?: number;
  className?: string;
}

export function BorderBeam({
  size = 140,
  duration = 7,
  colorFrom = "#D94E28",
  colorTo = "#F59E0B",
  borderWidth = 1.5,
  className = "",
}: BorderBeamProps) {
  const style = {
    "--beam-size": `${size}px`,
    "--beam-duration": `${duration}s`,
    "--beam-from": colorFrom,
    "--beam-to": colorTo,
    borderWidth: `${borderWidth}px`,
  } as CSSProperties;

  return (
    <div
      style={style}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 overflow-hidden rounded-[inherit] border border-transparent [mask-clip:padding-box,border-box] [-webkit-mask-clip:padding-box,border-box] [mask-composite:intersect] [-webkit-mask-composite:source-in] [mask-image:linear-gradient(transparent,transparent),linear-gradient(#fff,#fff)] ${className}`}
    >
      <div className="warmhands-border-beam" />
    </div>
  );
}

export default BorderBeam;
