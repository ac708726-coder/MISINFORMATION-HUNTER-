"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { languageOf } from "@/lib/verdict";

const LONGEST = 1000;

export function ClaimForm() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [problem, setProblem] = useState("");
  const [sending, setSending] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (!text.trim()) {
      setProblem("Paste or type something to check first.");
      field.current?.focus();
      return;
    }
    setSending(true);
    setProblem("");
    try {
      const reply = await fetch("/api/checks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ text }) });
      const body = await reply.json().catch(() => null);
      if (reply.ok && body) {
        router.push(`/check/${body.id}`);
        return;
      }
      setProblem(typeof body?.detail === "string" ? body.detail : "The checking service isn't answering. Your text is still here, so try again in a minute.");
    } catch {
      setProblem("We couldn't reach the checking service. Your text is still here, so check your connection and try again.");
    }
    setSending(false);
  }

  return (
    <form onSubmit={submit} noValidate className="on-ink grid min-h-[min(78svh,46rem)] place-items-center bg-ink py-14 text-paper">
      <div className="wrap max-w-[62rem]!">
        <h1 className="press text-center text-[clamp(3.25rem,9vw,7.5rem)]"><label htmlFor="claim">What did you hear?</label></h1>
        <div className="mt-8 bg-white text-ink focus-within:outline-4 focus-within:outline-offset-4 focus-within:outline-paper">
          <textarea
            id="claim" ref={field} value={text} maxLength={LONGEST} rows={2} lang={languageOf(text)}
            onChange={(e) => { setText(e.target.value); setProblem(""); }}
            onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) e.currentTarget.form?.requestSubmit(); }}
            placeholder="Paste a message you’re not sure about"
            aria-invalid={problem ? true : undefined} aria-describedby="claim-help claim-problem"
            className="claim-field block max-h-[40svh] min-h-[4.5em] w-full resize-none bg-transparent px-5 pt-5 font-serif text-2xl leading-snug outline-none placeholder:text-soft sm:px-7 sm:text-3xl"
          />
          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 p-4 sm:pl-7">
            <p id="claim-help" className="text-[0.9375rem] text-soft">
              {text.length > LONGEST - 200 ? `${LONGEST - text.length} characters left` : "Checks are public"}
            </p>
            <button type="submit" disabled={sending} className="bg-ink px-7 py-3.5 text-xl font-bold text-paper transition-transform hover:-translate-y-1 active:translate-y-0 disabled:opacity-70 max-sm:w-full">
              {sending ? "Sending…" : "Check this claim"}
            </button>
          </div>
        </div>
        <p id="claim-problem" role="alert" className="mx-auto mt-5 w-fit bg-paper px-3 py-1 font-semibold text-[#c4210f] empty:hidden">{problem}</p>
      </div>
    </form>
  );
}
