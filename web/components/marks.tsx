"use client";

import { useLayoutEffect, useRef, useState } from "react";
import type { Verdict } from "@/lib/api";
import { KIND, languageOf } from "@/lib/verdict";

/** A steady wobble: the same text always gets the same hand-drawn line. */
function wobble(seed: number) {
  let n = seed * 9301 + 49297;
  return (size: number) => {
    n = (n * 9301 + 49297) % 233280;
    return (n / 233280 - 0.5) * 2 * size;
  };
}

type Line = { x: number; y: number; w: number; h: number };

function stroke(kind: string, line: Line, seed: number): string {
  const by = wobble(seed);
  const em = line.h;
  const y = line.y + em * (kind === "false" ? 0.57 : 0.93);
  const from = line.x - (kind === "false" ? em * 0.12 : 0);
  const to = line.x + line.w + (kind === "false" ? em * 0.14 : 0);
  if (kind === "misleading") {
    const step = em * 0.2;
    let path = `M${from},${y}`;
    for (let x = from, up = 1; x < to; x += step, up = -up) path += ` q${step / 2},${up * em * 0.13} ${step},0`;
    return path;
  }
  if (kind === "unsure") {
    let path = "";
    for (let x = from; x < to; x += em * 0.34) path += `M${x},${y + by(1)} L${Math.min(x + em * 0.2, to)},${y + by(1)} `;
    return path;
  }
  const third = (to - from) / 3;
  return `M${from},${y + by(em * 0.05)} C${from + third},${y + by(em * 0.05)} ${from + third * 2},${y + by(em * 0.05)} ${to},${y + by(em * 0.05)}`;
}

/** The claim, marked up the way an editor marks a proof. */
export function MarkedClaim({ text, verdict, draw = false }: { text: string; verdict: Verdict; draw?: boolean }) {
  const box = useRef<HTMLSpanElement>(null);
  const words = useRef<HTMLSpanElement>(null);
  const [lines, setLines] = useState<Line[]>([]);
  const kind = KIND[verdict];

  useLayoutEffect(() => {
    const measure = () => {
      if (!box.current || !words.current) return;
      const origin = box.current.getBoundingClientRect();
      const zoom = origin.width / box.current.offsetWidth || 1; // the lens enlarges what it shows
      const found: Line[] = [];
      for (const r of words.current.getClientRects()) {
        const line = { x: (r.left - origin.left) / zoom, y: (r.top - origin.top) / zoom, w: r.width / zoom, h: r.height / zoom };
        const same = found.find((l) => Math.abs(l.y - line.y) < line.h / 2);
        if (same) {
          const end = Math.max(same.x + same.w, line.x + line.w);
          same.x = Math.min(same.x, line.x);
          same.w = end - same.x;
        } else if (line.w > 0) found.push(line);
      }
      setLines(found);
    };
    measure();
    const watcher = new ResizeObserver(measure);
    if (box.current) watcher.observe(box.current);
    document.fonts?.ready.then(measure);
    return () => watcher.disconnect();
  }, [text]);

  return (
    <span ref={box} className="marked" lang={languageOf(text)}>
      <span ref={words} className={lines.length ? undefined : "plain-mark"}>{text}</span>
      {lines.length > 0 && (
        <svg aria-hidden="true" className={draw && kind !== "unsure" ? "draw" : undefined} filter="url(#pencil)">
          {lines.map((line, n) => (
            <path key={n} d={stroke(kind, line, text.length + n)} pathLength={kind === "unsure" ? undefined : 1} fill="none" stroke="var(--mark)"
              strokeWidth={Math.max(2, line.h * 0.05)} strokeLinecap="round" style={{ "--n": n } as React.CSSProperties} />
          ))}
        </svg>
      )}
    </span>
  );
}

const GLYPH = {
  true: ["M5,27 C9,30 13,36 16,41 C22,25 32,12 45,5"],
  false: ["M8,8 C18,18 30,31 42,43", "M42,7 C31,18 19,31 7,43"],
  misleading: ["M7,42 C13,30 19,19 25,8 C31,19 37,30 43,42"],
  unsure: ["M13,15 C14,4 37,2 37,16 C37,26 25,25 25,35", "M25,44 L25,45"],
};

/** The mark in the margin. The verdict word always appears beside it. */
export function Glyph({ verdict, className = "" }: { verdict: Verdict; className?: string }) {
  const kind = KIND[verdict];
  return (
    <svg aria-hidden="true" viewBox="0 0 50 50" className={className} filter="url(#pencil)">
      {GLYPH[kind].map((d) => <path key={d} d={d} fill="none" stroke="var(--mark)" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />)}
    </svg>
  );
}

/** A headline sized from its length and longest word, so it fills the space it is given. */
export function Poster({ text, children, as: Tag = "p", max = 1 }: { text: string; children?: React.ReactNode; as?: "p" | "h1" | "h2"; max?: number }) {
  const hindi = languageOf(text) === "hi";
  const letter = hindi ? 0.52 : 0.44;
  const longest = Math.max(...text.split(/\s+/).map((w) => w.length), 4);
  const fit = (shape: number) => (Math.min(100 * Math.sqrt((shape * (hindi ? 0.7 : 1)) / (Math.max(text.length, 8) * letter)), 92 / (longest * letter * 1.12)) * max).toFixed(2);
  return (
    <div className="poster" style={{ "--wide": fit(0.3), "--tall": fit(1.15) } as React.CSSProperties}>
      <Tag lang={languageOf(text)} className="press text-balance">{children ?? text}</Tag>
    </div>
  );
}
