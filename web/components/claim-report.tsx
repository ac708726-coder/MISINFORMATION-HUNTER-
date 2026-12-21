import { site, VERDICT_WORD, type CaseFile, type Claim, type Evidence, type Strength } from "@/lib/api";
import { Lens } from "./lens";
import { Glyph, MarkedClaim, Poster } from "./marks";
import { languageOf, markClass } from "@/lib/verdict";
import { Scale } from "./scale";

const STRENGTHS: Strength[] = ["strong", "medium", "weak"];

export function ClaimReport({ claim, file, first, draw, active }: { claim: Claim; file: CaseFile; first: boolean; draw: boolean; active: boolean }) {
  const ruling = file.rulings.find((r) => r.claim_id === claim.id);
  const cited = new Set(ruling?.cites);
  const evidence = file.evidence.filter((e) => e.claim_id === claim.id);
  // Evidence used in the verdict comes first, then the strongest.
  const order = (e: Evidence) => (cited.has(e.id) ? 0 : 10) + STRENGTHS.indexOf(e.strength ?? "weak");
  const listed = ruling ? [...evidence].sort((a, b) => order(a) - order(b)) : evidence;
  const number = new Map(listed.map((e, n) => [e.id, n + 1]));
  const points = file.arguments.filter((a) => a.claim_id === claim.id);
  const notes = file.notes.filter((n) => n.startsWith(`${claim.id} `));
  const tag = first ? "h1" : "h2";
  const word = ruling ? VERDICT_WORD[ruling.verdict] : "";
  const used = ruling?.cites.map((id) => number.get(id)).filter((n) => n !== undefined).sort((a, b) => a - b) ?? [];

  return (
    <section id={claim.id} aria-label={claim.text} className={first ? "" : "mt-24"}>
      <Lens mode={ruling ? "open" : active ? "roam" : "closed"} className="border-y-2 border-ink"
        top={
          <div className="wrap min-h-[52svh] py-8">
            <Poster text={claim.text} as={tag} max={0.85} />
          </div>
        }
        under={
          ruling ? (
            <div className={`flood ${markClass(ruling.verdict)}`}>
              <div className="wrap py-8">
                <Poster text={claim.text} as={tag} max={0.85}><MarkedClaim text={claim.text} verdict={ruling.verdict} draw={draw} /></Poster>
                <div className="mt-10 grid items-end gap-x-14 gap-y-6 border-t-2 border-current pt-6 lg:grid-cols-[auto_1fr]">
                  <p className="flex items-center gap-[0.12em] text-[clamp(3.5rem,var(--big),13rem)]" style={{ "--big": word.length > 12 ? "8vw" : "14vw" } as React.CSSProperties}>
                    <Glyph verdict={ruling.verdict} className="w-[0.75em] shrink-0" />
                    <span className="press"><span className="sr-only">Verdict: </span>{word}</span>
                  </p>
                  <div className="max-w-[56ch]">
                    <p lang={languageOf(ruling.reason)} className="text-xl leading-snug">{ruling.reason}</p>
                    {used.length > 0 && (
                      <p className="mt-3">Based on evidence{" "}
                        {used.map((n, i) => <span key={n}>{i > 0 && ", "}<a href={`#${claim.id}-${n}`} className="font-bold underline">{n}</a></span>)}
                      </p>
                    )}
                    {ruling.verdict === "not enough evidence" && ruling.missing && <p className="mt-3">A search that might settle it: “{ruling.missing}”</p>}
                  </div>
                </div>
              </div>
            </div>
          ) : (
            <div className="flood v-none">
              <div className="wrap py-8">
                <Poster text={claim.text} max={0.85} />
                <p className="mt-6 text-lg">{evidence.length ? `${evidence.length} ${evidence.length === 1 ? "quote" : "quotes"} found so far` : "Looking for evidence"}</p>
              </div>
            </div>
          )
        } />

      <div className="wrap">
        {(points.length > 0 || (ruling && evidence.length > 0)) && (
          <section aria-labelledby={`${claim.id}-debate`} className="mt-16">
            <h3 id={`${claim.id}-debate`} className="press text-5xl sm:text-7xl">Weigh it yourself</h3>
            {points.length === 0 ? <p className="mt-4 text-lg">No argument was recorded for this claim, so there is nothing on the scale.</p> : <Scale claim={claim} points={points} evidence={listed} number={number} />}
            {notes.length > 0 && (
              <details className="mt-8">
                <summary className="font-semibold underline underline-offset-4">Points we rejected or that went too far ({notes.length})</summary>
                <ul className="mt-2 max-w-[70ch] list-disc pl-5">{notes.map((n) => <li key={n}>{tidy(n, claim.id, number)}</li>)}</ul>
              </details>
            )}
          </section>
        )}

        {listed.length > 0 ? (
          <section aria-labelledby={`${claim.id}-evidence`} className="mt-20">
            <h3 id={`${claim.id}-evidence`} className="press text-5xl sm:text-7xl">The evidence</h3>
            <ol className="mt-6 border-t-2 border-ink">
              {listed.map((e, n) => <EvidenceItem key={e.id} item={e} id={`${claim.id}-${n + 1}`} n={n + 1} used={cited.has(e.id)} arrives={draw} original={e.copy_of ? number.get(e.copy_of) : undefined} />)}
            </ol>
          </section>
        ) : (
          ruling && <p className="mt-10 max-w-[60ch] text-lg">We searched and found no page that helps decide this claim. That doesn’t make it true or false.</p>
        )}
      </div>
    </section>
  );
}

/** Turn "C1 went too far, prosecutor, E12: ..." into words that match the page. */
function tidy(note: string, claimId: string, number: Map<string, number>) {
  const words = note.replace(`${claimId} `, "").replace(/\bE\d+\b/g, (id) => (number.has(id) ? `evidence ${number.get(id)}` : id));
  return words[0].toUpperCase() + words.slice(1);
}

function EvidenceItem({ item, id, n, used, arrives, original }: { item: Evidence; id: string; n: number; used: boolean; arrives: boolean; original?: number }) {
  const at = item.context.indexOf(item.quote);
  const hasContext = at >= 0 && item.context.length > item.quote.length + 20;
  const level = item.strength ? 3 - STRENGTHS.indexOf(item.strength) : 0;
  const size = item.quote.length > 280 ? "text-xl" : item.quote.length > 150 ? "text-2xl" : "text-2xl sm:text-3xl";
  return (
    <li id={id} className={`scroll-mt-0 border-b-2 border-ink py-8 transition-colors target:bg-white ${arrives ? "lands" : ""}`}>
      <div className="grid grid-cols-[3.25rem_1fr] gap-x-4 sm:grid-cols-[7rem_1fr]">
        <span className="press text-6xl sm:text-8xl">{n}</span>
        <div className="grid gap-x-14 gap-y-5 lg:grid-cols-[1fr_19rem]">
          <div>
            <blockquote lang={languageOf(item.quote)} className={`max-w-[46ch] font-serif font-medium leading-[1.3] ${size}`}>“{item.quote}”</blockquote>
            {hasContext && (
              <details className="mt-4 max-w-[70ch]">
                <summary className="font-semibold underline underline-offset-4">See the text around this quote</summary>
                <p className="mt-2 whitespace-pre-line text-soft">…{item.context.slice(0, at)}<mark className="bg-ink px-0.5 text-paper">{item.quote}</mark>{item.context.slice(at + item.quote.length)}…</p>
              </details>
            )}
          </div>
          <div>
            <a href={item.url} target="_blank" rel="noopener noreferrer nofollow" className="font-semibold text-accent underline">{item.title}<span className="sr-only"> (opens in a new tab)</span></a>
            <p className="break-words">{site(item.url)}</p>
            {item.strength && (
              <>
                <p className="mt-3 flex items-end gap-2 font-semibold">
                  <span aria-hidden="true" className="flex items-end gap-1">{[1, 2, 3].map((bar) => <span key={bar} className={`w-3 border-2 border-ink ${bar <= level ? "bg-ink" : ""}`} style={{ height: `${0.35 + bar * 0.3}rem` }} />)}</span>
                  <span className="leading-none">{item.strength[0].toUpperCase() + item.strength.slice(1)} source</span>
                </p>
                <p className="mt-1.5 text-[0.9375rem] text-soft">{item.strength_reason}</p>
              </>
            )}
            {original && <p className="mt-1.5 text-[0.9375rem] text-soft">Repeats the text of evidence {original}, so it isn’t counted separately.</p>}
            {used && <p className="mt-2 inline-block bg-ink px-2 py-0.5 text-[0.9375rem] font-semibold text-paper">Used in the verdict</p>}
          </div>
        </div>
      </div>
    </li>
  );
}
