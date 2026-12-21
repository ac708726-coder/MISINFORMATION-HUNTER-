"use client";

import Link from "next/link";
import { VERDICT_WORD, type Summary } from "@/lib/api";
import { Glyph } from "./marks";
import { languageOf, markClass } from "@/lib/verdict";

/** Finished checks as a stack of headlines. Each floods with its verdict when you point at it. */
export function Headlines({ items }: { items: Summary[] }) {
  return (
    <ul className="border-t-2 border-ink">
      {items.map((item) => <Headline key={item.id} item={item} />)}
    </ul>
  );
}

function Headline({ item }: { item: Summary }) {
  const first = item.claims[0], others = item.claims.length - 1;
  const enter = (e: React.PointerEvent<HTMLElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--x", `${e.clientX - r.left}px`);
    e.currentTarget.style.setProperty("--y", `${e.clientY - r.top}px`);
  };
  const line = (
    <div className="wrap grid items-center gap-x-10 gap-y-3 py-6 md:grid-cols-[1fr_17rem]">
      <div>
        <h3 lang={languageOf(first.text)} className="press text-balance text-[clamp(2.25rem,5.2vw,5rem)]">{first.text}</h3>
        {others > 0 && <p className="mt-2">and {others} more {others === 1 ? "claim" : "claims"}</p>}
      </div>
      <p className={`flood ${markClass(first.verdict)} flex items-center gap-3 justify-self-start px-4 py-3 md:justify-self-stretch`}>
        <Glyph verdict={first.verdict} className="w-8 shrink-0" />
        <span className="press text-3xl">{VERDICT_WORD[first.verdict]}</span>
      </p>
    </div>
  );
  return (
    <li onPointerEnter={enter} className={`row relative border-b-2 border-ink ${markClass(first.verdict)}`}>
      <Link href={`/check/${item.id}`} className="block no-underline focus-visible:-outline-offset-4">{line}</Link>
      <div aria-hidden="true" className={`row-flood flood pointer-events-none absolute inset-0 ${markClass(first.verdict)}`}>{line}</div>
    </li>
  );
}
