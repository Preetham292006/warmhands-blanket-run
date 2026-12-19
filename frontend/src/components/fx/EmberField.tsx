"use client";

import { useEffect, useRef } from "react";

interface Ember {
  x: number;
  y: number;
  r: number;
  vy: number;
  vx: number;
  alpha: number;
  phase: number;
}

export function EmberField({ className = "" }: { className?: string }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const reduce =
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
    if (reduce) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let raf = 0;
    let width = 0;
    let height = 0;
    let visible = true;

    const isMobileViewport = window.innerWidth < 768;
    const embers: Ember[] = Array.from({ length: isMobileViewport ? 10 : 24 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: 1 + Math.random() * 1.8,
      vy: 0.015 + Math.random() * 0.025,
      vx: (Math.random() - 0.5) * 0.01,
      alpha: 0.18 + Math.random() * 0.35,
      phase: Math.random() * Math.PI * 2,
    }));

    const resize = () => {
      const parent = canvas.parentElement;
      if (!parent) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      width = parent.clientWidth;
      height = parent.clientHeight;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };

    const observer = new IntersectionObserver((entries) => {
      visible = entries.some((e) => e.isIntersecting);
      if (visible && !raf) raf = requestAnimationFrame(draw);
    });
    observer.observe(canvas);

    const resizeObs = new ResizeObserver(resize);
    if (canvas.parentElement) resizeObs.observe(canvas.parentElement);
    resize();

    let last = performance.now();
    function draw(now: number) {
      raf = 0;
      if (!visible || document.hidden || !ctx) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;

      ctx.clearRect(0, 0, width, height);
      for (const e of embers) {
        e.y -= e.vy * dt;
        e.x += (e.vx + Math.sin(now * 0.0006 + e.phase) * 0.005) * dt;
        if (e.y < -0.05) {
          e.y = 1.05;
          e.x = Math.random();
        }
        if (e.x < 0) e.x = 1;
        if (e.x > 1) e.x = 0;

        const px = e.x * width;
        const py = e.y * height;
        const grad = ctx.createRadialGradient(px, py, 0, px, py, e.r * 3);
        grad.addColorStop(0, `rgba(245, 158, 11, ${e.alpha})`);
        grad.addColorStop(0.5, `rgba(217, 78, 40, ${e.alpha * 0.55})`);
        grad.addColorStop(1, "rgba(217, 78, 40, 0)");
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(px, py, e.r * 3, 0, Math.PI * 2);
        ctx.fill();
      }
      raf = requestAnimationFrame(draw);
    }

    raf = requestAnimationFrame(draw);

    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
      resizeObs.disconnect();
    };
  }, []);

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-0 h-full w-full ${className}`}
    />
  );
}

export default EmberField;
