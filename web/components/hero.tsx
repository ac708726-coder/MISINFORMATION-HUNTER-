import { site, type Verdict } from "@/lib/api";
import { languageOf, markClass } from "@/lib/verdict";
import { Lens } from "./lens";
import { MarkedClaim, Poster } from "./marks";

export type Example = { text: string; verdict: Verdict; quotes: { quote: string; url: string }[] };

/** A finished sample with a lens over it. The same check is linked in the list below, for anyone not using a pointer. */
export function LensStage({ example }: { example: Example }) {
  return (
    <Lens mode="roam" className="cursor-none"
        top={<Page example={example} covered />}
        under={<div className={`flood grid ${markClass(example.verdict)}`}><Page example={example} /></div>} />
  );
}

/** Both layers use this, so the covered words sit exactly over the real ones. */
function Page({ example, covered = false }: { example: Example; covered?: boolean }) {
  return (
    <div className="wrap flex flex-col gap-10 py-10">
      <Poster text={example.text}>{covered ? example.text : <MarkedClaim text={example.text} verdict={example.verdict} />}</Poster>
      <ul className="grid gap-x-10 gap-y-5 md:grid-cols-3" aria-hidden={covered || undefined}>
        {example.quotes.map((q, i) => (
          <li key={q.quote} className={`text-lg leading-[1.55] ${i > 0 ? "max-md:hidden" : ""}`}>
            <span lang={languageOf(q.quote)} className={`font-serif ${covered ? "covered" : ""}`}>“{q.quote}”</span>{" "}
            <span className={`text-[0.9375rem] font-semibold ${covered ? "covered" : ""}`}>{site(q.url)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
