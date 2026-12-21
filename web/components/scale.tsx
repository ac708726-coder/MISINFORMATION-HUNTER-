"use client";

import { useEffect, useRef, useState } from "react";
import { site, type Argument, type Claim, type Evidence, type Strength } from "@/lib/api";
import { languageOf } from "@/lib/verdict";

const WEIGHT: Record<Strength, number> = { strong: 3, medium: 2, weak: 1 };
const HEIGHT: Record<Strength, string> = { strong: "h-24", medium: "h-16", weak: "h-9" };
type Side = "defender" | "prosecutor";
type Block = { key: string; side: Side; item: Evidence; n: number };

/** The sources each side used, as blocks on a seesaw. Take one off and it swings. */
export function Scale({ claim, points, evidence, number }: { claim: Claim; points: Argument[]; evidence: Evidence[]; number: Map<string, number> }) {
  const [off, setOff] = useState<Set<string>>(new Set());
  const [seen, setSeen] = useState(false);
  const [lit, setLit] = useState("");
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const watcher = new IntersectionObserver(([e]) => { if (e.isIntersecting) { setSeen(true); watcher.disconnect(); } }, { threshold: 0.35 });
    if (box.current) watcher.observe(box.current);
    return () => watcher.disconnect();
  }, []);

  const blocks: Block[] = [];
  for (const p of points) {
    const item = evidence.find((e) => e.id === p.cites[0]);
    const key = `${p.side}-${p.cites[0]}`;
    if (item && !blocks.some((b) => b.key === key)) blocks.push({ key, side: p.side, item, n: number.get(item.id)! });
  }
  const weigh = (side: Side) => blocks.filter((b) => b.side === side && !off.has(b.key)).reduce((sum, b) => sum + WEIGHT[b.item.strength ?? "weak"], 0);
  const left = weigh("defender"), right = weigh("prosecutor");
  const everything = blocks.reduce((sum, b) => sum + WEIGHT[b.item.strength ?? "weak"], 0);
  const tilt = seen && everything ? (7 * (right - left)) / everything : 0; // every block you remove moves it
  const toggle = (key: string) => setOff((old) => { const next = new Set(old); if (!next.delete(key)) next.add(key); return next; });
  const leaning = left === right ? "The scale is level." : right > left ? "The scale tips towards false or misleading." : "The scale tips towards true.";

  const pan = (side: Side) => {
    const mine = blocks.filter((b) => b.side === side).sort((a, b) => WEIGHT[b.item.strength ?? "weak"] - WEIGHT[a.item.strength ?? "weak"]);
    return (
      <div className="flex w-[42%] flex-col-reverse items-center gap-1">
        {mine.map((b, i) => {
          const strength = b.item.strength ?? "weak", gone = off.has(b.key);
          return (
            <div key={b.key} className={seen ? "lands w-full" : "w-full opacity-0"} style={{ "--n": i * 2 + (side === "prosecutor" ? 1 : 0) } as React.CSSProperties}>
              <button onClick={() => toggle(b.key)} aria-pressed={!gone} onPointerEnter={() => setLit(b.key)} onPointerLeave={() => setLit("")} onFocus={() => setLit(b.key)} onBlur={() => setLit("")}
                aria-label={`Evidence ${b.n}, ${site(b.item.url)}, ${strength} source, on the scale`}
                className={`scale-block mx-auto flex w-full max-w-80 items-center justify-between gap-2 overflow-hidden px-2.5 text-left leading-tight sm:px-4 ${gone ? "h-9 border-2 border-dashed border-ink text-ink" : `${HEIGHT[strength]} bg-ink text-paper`}`}>
                <span className="min-w-0 truncate text-[0.8125rem] font-semibold sm:text-base">{site(b.item.url)}</span>
                <span className={`press shrink-0 ${gone || strength === "weak" ? "text-xl" : "text-3xl"}`}>{b.n}</span>
              </button>
            </div>
          );
        })}
      </div>
    );
  };

  return (
    <div>
      <div ref={box} role="group" aria-label="Scale of sources" className="mt-6 select-none overflow-x-clip pt-6">
        <div className="scale-beam mx-8 origin-bottom sm:mx-12" style={{ transform: `rotate(${tilt}deg)` }}>
          <div className="flex items-end justify-between px-[1%]">{pan("defender")}{pan("prosecutor")}</div>
          <div className="h-3 bg-ink" />
        </div>
        <svg aria-hidden="true" viewBox="0 0 100 60" className="mx-auto block h-20"><path d="M50 0 L88 60 H12 Z" fill="var(--color-ink)" /></svg>
        <div className="border-t-2 border-ink" />
      </div>
      <div className="mt-3 flex flex-wrap items-baseline justify-between gap-x-8 gap-y-1">
        <p className="max-w-[70ch] text-[0.9375rem] text-soft">Press a block to take it off</p>
        <p className="font-semibold"><span role="status">{off.size > 0 && leaning}</span> {off.size > 0 && <button onClick={() => setOff(new Set())} className="underline">Put everything back</button>}</p>
      </div>

      <div className="mt-10 grid gap-x-16 gap-y-12 md:grid-cols-2">
        {([["defender", "It’s true"], ["prosecutor", "It’s false or misleading"]] as const).map(([side, title]) => {
          const mine = points.filter((p) => p.side === side);
          return (
            <div key={side}>
              <h4 className="press text-4xl sm:text-5xl">{title}</h4>
              {mine.length === 0 && <p className="mt-3 text-soft">Nothing in the evidence honestly supports this side.</p>}
              <ul className="mt-4">
                {mine.map((p) => {
                  const n = number.get(p.cites[0]), key = `${side}-${p.cites[0]}`;
                  return (
                    <li key={p.text + p.quoted} className={`-mx-3 border-t border-rule px-3 py-4 transition-colors ${lit === key ? "bg-ink text-paper" : ""}`}>
                      <p lang={languageOf(p.text) ?? (languageOf(claim.text) ? "en" : undefined)} className={`text-lg font-medium leading-snug ${off.has(key) ? "opacity-60" : ""}`}>{p.text}</p>
                      <p className="mt-1.5 font-serif">“{p.quoted}” {n && <a href={`#${claim.id}-${n}`} className="whitespace-nowrap font-sans font-semibold underline">Evidence {n}</a>}</p>
                    </li>
                  );
                })}
              </ul>
            </div>
          );
        })}
      </div>
    </div>
  );
}
