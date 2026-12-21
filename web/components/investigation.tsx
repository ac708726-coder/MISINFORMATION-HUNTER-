"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { type Check } from "@/lib/api";
import { ClaimReport } from "./claim-report";
import { Lens } from "./lens";
import { Poster } from "./marks";
import { languageOf } from "@/lib/verdict";

/** Text without its closing punctuation, so "X" and "X." count as the same claim. */
const bare = (text: string) => text.trim().replace(/[.!।]+$/, "");
const ENDED = ["done", "paused", "failed"];

export function Investigation({ initial }: { initial: Check }) {
  const [check, setCheck] = useState(initial);
  const [lost, setLost] = useState(false);
  const [problem, setProblem] = useState("");
  const live = !ENDED.includes(check.state);
  const [watched, setWatched] = useState(false); // only marks that arrive while you watch are drawn

  useEffect(() => {
    if (!live) return;
    setWatched(true);
    const events = new EventSource(`/api/checks/${check.id}/events`);
    events.onmessage = (event) => {
      const next: Check = JSON.parse(event.data);
      setLost(false);
      setCheck(next);
      if (ENDED.includes(next.state)) events.close();
    };
    events.onerror = () => setLost(true); // the browser reconnects by itself
    return () => events.close();
  }, [live, check.id]);

  async function carryOn() {
    setProblem("");
    try {
      const reply = await fetch(`/api/checks/${check.id}/resume`, { method: "POST" });
      if (reply.ok) return setCheck({ ...check, state: "queued", message: null, log: [] });
      const body = await reply.json().catch(() => null);
      setProblem(typeof body?.detail === "string" ? body.detail : "The checking service isn’t answering. Try again in a minute.");
    } catch {
      setProblem("We couldn’t reach the checking service. Check your connection and try again.");
    }
  }

  const { case: file } = check;
  const claims = file?.claims ?? [];
  const showPost = claims.length > 0 && (claims.length > 1 || bare(claims[0].text) !== bare(check.text));
  const active = live ? claims.find((c) => !file?.rulings.some((r) => r.claim_id === c.id))?.id : undefined;
  return (
    <article>
      {check.state === "done" && (
        <div className="wrap flex flex-wrap items-center justify-between gap-x-6 gap-y-2 py-2 text-[0.9375rem]">
          <p>{check.sample && <strong>Sample</strong>}</p>
          <CopyLink />
        </div>
      )}
      <p role="status" className="sr-only">{watched && check.state === "done" && "The check is finished."}</p>

      {check.state !== "done" && <Desk check={check} live={live} lost={lost} problem={problem} carryOn={carryOn} />}

      {showPost && (
        <div className="wrap py-6">
          <h2 className="font-sans text-[0.9375rem] font-semibold">The post</h2>
          <p lang={languageOf(check.text)} className="max-w-[70ch] font-serif text-xl">{check.text}</p>
          {claims.length > 1 && (
            <nav aria-label="Claims in this post" className="mt-4">
              <h2 className="font-sans text-[0.9375rem] font-semibold">{claims.length} claims found</h2>
              <ol className="list-decimal pl-6">
                {claims.map((c) => <li key={c.id}><a href={`#${c.id}`} lang={languageOf(c.text)} className="underline">{c.text}</a></li>)}
              </ol>
            </nav>
          )}
        </div>
      )}

      {claims.length === 0 && (
        <Lens mode={live ? "roam" : "closed"} className="border-y-2 border-ink"
          top={
            <div className="wrap min-h-[52svh] py-8">
              <Poster text={check.text} as="h1" max={0.85} />
              {check.state === "done" && (
                <div className="mt-8 max-w-[62ch] text-xl">
                  <p>There is nothing here that evidence could show to be true or false. Opinions, questions and jokes can’t be checked.</p>
                  <p className="mt-4"><Link href="/" className="font-semibold underline">Check something else</Link></p>
                </div>
              )}
            </div>
          }
          under={<div className="flood v-none"><div className="wrap py-8"><Poster text={check.text} max={0.85} /></div></div>} />
      )}
      {file && claims.map((claim, n) => <ClaimReport key={claim.id} claim={claim} file={file} first={n === 0} draw={watched} active={claim.id === active} />)}

      {file && file.not_checked.length > 0 && (
        <section className="wrap mt-16">
          <h2 className="press text-4xl">Not checked</h2>
          <p className="mt-1">We check up to 3 claims from one post. You can check these separately:</p>
          <ul className="mt-2 list-disc pl-5">{file.not_checked.map((t) => <li key={t} lang={languageOf(t)}>{t}</li>)}</ul>
        </section>
      )}
    </article>
  );
}

const STAGES = ["Split", "Search", "Argue", "Judge"];
/** Which stage the newest line in the log belongs to. */
function stage(line = "") {
  if (/^\s*(Judging|Verdict)/.test(line)) return 3;
  if (/^\s*Debating/.test(line)) return 2;
  if (/^\s*(Searching|Only weak|Not enough|Nothing new)|^C\d+:/.test(line)) return 1;
  return 0;
}

/** The newest step in plain words, saying which claim it belongs to when there are several. */
function currentStep(log: string[], several: boolean) {
  const line = log[log.length - 1]?.trim();
  if (!line) return "Waiting to start. We check one post at a time.";
  const claim = log.findLast((l) => /^C\d+:/.test(l))?.match(/^C(\d+)/)?.[1];
  const words = /^C\d+:/.test(line) ? "Starting" : line;
  return several && claim ? `Claim ${claim}: ${words[0].toLowerCase()}${words.slice(1)}` : words;
}

/** One steady line for the current step, so the page doesn't jump as work goes on. */
function Desk({ check, live, lost, problem, carryOn }: { check: Check; live: boolean; lost: boolean; problem: string; carryOn: () => void }) {
  const limited = check.message?.includes("usage limit");
  return (
    <section aria-label="Progress" className="wrap py-5">
      {live && (
        <ol className="mb-3 grid grid-cols-4 gap-2 sm:gap-4">
          {STAGES.map((name, n) => {
            const now = check.log.length ? stage(check.log[check.log.length - 1]) : -1;
            return (
              <li key={name} aria-current={n === now ? "step" : undefined} className={n > now ? "text-soft" : ""}>
                <span className="press text-3xl sm:text-5xl">{name}</span>
                <span aria-hidden="true" className="mt-1.5 block h-2 bg-rule">{n <= now && <span className={`block h-full origin-left bg-ink ${n === now ? "working" : ""}`} />}</span>
              </li>
            );
          })}
        </ol>
      )}
      {live && (
        <p role="status" className="min-h-[1.6em] text-lg font-semibold">
          {lost ? "Connection lost. The check is still going, and we’re reconnecting." : currentStep(check.log, (check.case?.claims.length ?? 0) > 1)}
        </p>
      )}
      {!live && (
        <div role="alert" className="max-w-[65ch] pb-2">
          <p className="text-lg font-semibold">{limited ? "This check is paused, because the free AI service reached its limit for now." : check.message}</p>
          {limited && <p className="mt-1">What we found so far is saved. Requests come back through the day, so try again in an hour or so.</p>}
          <button onClick={carryOn} className="mt-4 bg-accent px-5 py-2.5 font-semibold text-white hover:bg-ink">Carry on with this check</button>
          {problem && <p className="mt-3 font-semibold text-[#c4210f]">{problem}</p>}
        </div>
      )}
    </section>
  );
}

function CopyLink() {
  const [said, setSaid] = useState("");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  async function copy() {
    try {
      await navigator.clipboard.writeText(window.location.href.split("#")[0]);
      setSaid("Link copied");
    } catch {
      setSaid("Copying was blocked. Copy the address from your browser instead.");
    }
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setSaid(""), 5000);
  }
  return (
    <p className="flex flex-wrap items-center gap-3">
      <button onClick={copy} className="border border-ink px-3 py-1.5 font-semibold text-ink hover:bg-ink hover:text-paper">Copy link</button>
      <span role="status">{said}</span>
    </p>
  );
}
