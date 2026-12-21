"use client";

import { useEffect, useRef } from "react";

/** closed: no lens. roam: it drifts and follows the pointer. open: it has grown to uncover everything. */
export type LensMode = "closed" | "roam" | "open";

/** Two layers in the same place. A round lens over the top one shows the one underneath. */
export function Lens({ mode, top, under, className = "" }: { mode: LensMode; top: React.ReactNode; under: React.ReactNode; className?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const inner = useRef<HTMLDivElement>(null);
  const ring = useRef<HTMLDivElement>(null);
  const at = useRef({ x: -1, y: -1, r: mode === "open" ? Infinity : 0 });
  const pointer = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    const el = box.current!, under = layer.current!, zoom = inner.current!, rim = ring.current!;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0, visible = true, last = performance.now();

    const draw = (now: number) => {
      const w = el.clientWidth, h = el.clientHeight, p = at.current;
      const dt = Math.min(now - last, 200);
      last = now;
      const base = Math.max(78, Math.min(w * 0.13, h * 0.3, 190));
      if (p.x < 0) Object.assign(p, { x: w * 0.5, y: h * 0.4 });
      const far = Math.hypot(Math.max(p.x, w - p.x), Math.max(p.y, h - p.y)) + 20;
      const t = now / 1000;
      const goal = pointer.current ?? (calm ? { x: w * 0.4, y: h * 0.35 } : { x: w * (0.46 + 0.36 * Math.sin(t * 0.42)), y: h * (0.42 + 0.26 * Math.sin(t * 0.71)) });
      const ease = (speed: number) => (calm ? 1 : 1 - Math.exp(-dt / speed));
      if (mode === "roam") {
        p.x += (goal.x - p.x) * ease(pointer.current ? 70 : 420);
        p.y += (goal.y - p.y) * ease(pointer.current ? 70 : 420);
      }
      const size = mode === "open" ? far : mode === "roam" ? base : 0;
      if (!Number.isFinite(p.r)) p.r = far;
      p.r += (size - p.r) * ease(mode === "open" ? 230 : 160);
      const opened = mode === "open" && far - p.r < 12;
      under.style.clipPath = opened ? "none" : `circle(${Math.max(p.r, 0)}px at ${p.x}px ${p.y}px)`;
      zoom.style.transformOrigin = `${p.x}px ${p.y}px`;
      zoom.style.transform = mode === "roam" ? "scale(1.07)" : "none";
      rim.style.opacity = opened || p.r < 6 ? "0" : "1";
      rim.style.width = rim.style.height = `${p.r * 2}px`;
      rim.style.transform = `translate(${p.x - p.r}px, ${p.y - p.r}px)`;
      const settled = opened || (mode === "closed" && p.r < 1);
      if (visible && !settled) frame = requestAnimationFrame(draw);
    };
    const start = () => { cancelAnimationFrame(frame); last = performance.now(); frame = requestAnimationFrame(draw); };
    const follow = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      pointer.current = { x: e.clientX - r.left, y: e.clientY - r.top };
    };
    const leave = () => { pointer.current = null; };
    const watcher = new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) start(); });
    watcher.observe(el);
    el.addEventListener("pointermove", follow);
    el.addEventListener("pointerdown", follow);
    el.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(frame);
      watcher.disconnect();
      el.removeEventListener("pointermove", follow);
      el.removeEventListener("pointerdown", follow);
      el.removeEventListener("pointerleave", leave);
    };
  }, [mode]);

  return (
    <div ref={box} className={`lens ${mode === "roam" ? "touch-pan-y" : ""} ${className}`}>
      <div className="layer grid" aria-hidden={mode === "open" || undefined} inert={mode === "open"}>{top}</div>
      <div ref={layer} className="layer z-[2] grid" aria-hidden={mode !== "open" || undefined} inert={mode !== "open"} style={{ clipPath: mode === "open" ? undefined : "circle(0)" }}>
        <div ref={inner} className="grid">{under}</div>
      </div>
      <div ref={ring} aria-hidden="true" className="lens-ring opacity-0" />
    </div>
  );
}
