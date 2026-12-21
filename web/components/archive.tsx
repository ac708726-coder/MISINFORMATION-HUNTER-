"use client";

import { useState } from "react";
import { VERDICT_WORD, type Summary, type Verdict } from "@/lib/api";
import { markClass } from "@/lib/verdict";
import { Headlines } from "./summary";

const CHOICES: (Verdict | "all")[] = ["all", "false", "true", "misleading", "not enough evidence"];

export function Archive({ items }: { items: Summary[] }) {
  const [words, setWords] = useState("");
  const [verdict, setVerdict] = useState<Verdict | "all">("all");
  const wanted = words.trim().toLocaleLowerCase();
  const shown = items.filter((i) => i.claims.some((c) => (verdict === "all" || c.verdict === verdict) && c.text.toLocaleLowerCase().includes(wanted)));
  return (
    <>
      <div className="wrap mt-8 flex flex-wrap items-end gap-x-10 gap-y-5 pb-6">
        <label className="grid grow gap-1 font-semibold sm:max-w-sm">Find a claim
          <input type="search" value={words} onChange={(e) => setWords(e.target.value)} className="border-b-2 border-ink bg-transparent py-1.5 font-serif text-2xl font-normal" />
        </label>
        <fieldset className="flex flex-wrap gap-2">
          <legend className="mb-1 font-semibold">Verdict</legend>
          {CHOICES.map((c) => (
            <label key={c} className={`${c === "all" ? "v-none" : markClass(c)} cursor-pointer border-2 border-ink px-3 py-1.5 font-semibold transition-transform hover:-translate-y-0.5 has-checked:border-(--v) has-checked:bg-(--v) has-checked:text-(--on) has-focus-visible:outline-3 has-focus-visible:outline-offset-3 has-focus-visible:outline-accent`}>
              <input type="radio" name="verdict" value={c} checked={verdict === c} onChange={() => setVerdict(c)} className="sr-only" />
              {c === "all" ? "All" : VERDICT_WORD[c]}
            </label>
          ))}
        </fieldset>
        <p role="status" className="sr-only">{shown.length} of {items.length} shown</p>
      </div>
      {shown.length ? <Headlines items={shown} /> : <p className="wrap">{items.length ? "No past check matches. Try fewer words or another verdict." : "Nothing has been checked yet."}</p>}
    </>
  );
}
