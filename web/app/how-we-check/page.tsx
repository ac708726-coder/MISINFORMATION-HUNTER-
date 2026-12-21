import type { Metadata } from "next";
import { Glyph, MarkedClaim } from "@/components/marks";
import { markClass } from "@/lib/verdict";
import { VERDICT_WORD, type Verdict } from "@/lib/api";

export const metadata: Metadata = { title: "How we check" };

const STEPS = [
  ["Split", "We separate what can be checked from opinion. “NASA confirms X” becomes two claims: X, and that NASA said it."],
  ["Search", "We search for evidence on both sides and on official websites. The AI picks passages by number and our code copies the words, so a quote can’t be made up."],
  ["Rate the sources", "Each website is rated strong, medium or weak, whatever it says about the claim. Text copied between sites counts once."],
  ["Argue", "One AI agent argues the claim is true, another that it’s false or misleading. A point is thrown out if its quote isn’t in the source."],
  ["Judge", "A last agent reads the evidence and decides. A verdict needs one strong source or two separate medium ones. Without that, the answer is “not enough evidence”, or we search again."],
];
const MARKS: [Verdict, string, string][] = [
  ["false", "Struck out", "Reliable evidence shows the claim is wrong."],
  ["true", "Underlined", "Reliable evidence shows the claim is right."],
  ["misleading", "Wavy line", "Part of it is right, but it leaves out or distorts something important."],
  ["not enough evidence", "Broken line", "What we found was too weak, off the subject or evenly split."],
];
const LIMITS = [
  "The AI can misread a source or overstate what it shows. Open the evidence and check.",
  "Quotes are matched word for word when we fetch the page. The page may have changed since.",
  "Source ratings come from an AI too. Smaller fact-checkers, including Indian ones, are sometimes rated too low.",
  "We only see public web pages. Private messages, paywalled articles, photos and videos aren’t checked.",
  "We judge claims, not the people who share them.",
];

const KEPT = [
  "The text you check and its result are saved, and anyone can read them. Leave out names and private details.",
  "Your text goes to the AI and search services that do the checking.",
  "To limit how many checks one person starts, we keep a scrambled code made from your internet address for a day. We don’t save the address.",
];

export default function Page() {
  return (
    <div className="pt-8">
      <h1 className="press wrap text-[clamp(4rem,13vw,12rem)]">How we check</h1>
      <ol className="wrap mt-8">
        {STEPS.map(([name, what], n) => (
          <li key={name} className="grid items-baseline gap-x-10 gap-y-2 border-t-2 border-ink py-6 md:grid-cols-[5rem_minmax(0,1fr)_minmax(0,1fr)]">
            <span aria-hidden="true" className="press text-7xl max-md:hidden">{n + 1}</span>
            <h2 className="press text-6xl sm:text-7xl">{name}</h2>
            <p className="max-w-[56ch] text-lg">{what}</p>
          </li>
        ))}
      </ol>
      <h2 className="press wrap mt-16 pb-6 text-5xl sm:text-7xl">What the marks mean</h2>
      <ul className="grid sm:grid-cols-2">
        {MARKS.map(([verdict, name, what]) => (
          <li key={verdict} className={`flood ${markClass(verdict)} flex flex-col gap-6 p-[clamp(1.25rem,3.5vw,3.5rem)]`}>
            <Glyph verdict={verdict} className="w-14" />
            <h3 className="press text-[clamp(3rem,5.5vw,6rem)]"><MarkedClaim text={VERDICT_WORD[verdict]} verdict={verdict} /></h3>
            <p className="max-w-[44ch] text-lg">{name}. {what}</p>
          </li>
        ))}
      </ul>
      <section className="wrap mt-16 grid gap-x-10 gap-y-6 md:grid-cols-2">
        <h2 className="press text-5xl sm:text-7xl">Where this can go wrong</h2>
        <ul className="grid gap-3 text-lg">{LIMITS.map((l) => <li key={l} className="border-t border-rule pt-3">{l}</li>)}</ul>
      </section>
      <section className="wrap mt-16 grid gap-x-10 gap-y-6 md:grid-cols-2">
        <h2 className="press text-5xl sm:text-7xl">What we keep</h2>
        <ul className="grid gap-3 text-lg">{KEPT.map((l) => <li key={l} className="border-t border-rule pt-3">{l}</li>)}</ul>
      </section>
    </div>
  );
}
