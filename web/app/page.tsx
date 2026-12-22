import { Suspense } from "react";
import { ClaimForm } from "@/components/claim-form";
import { LensStage, type Example } from "@/components/hero";
import { Headlines } from "@/components/summary";
import { listChecks, readCheck } from "@/lib/server";

/** The claim, verdict and three of its quotes, with those behind the verdict first. */
async function example(id: string): Promise<Example | null> {
  const check = await readCheck(id);
  if (!check || check === "missing" || !check.case) return null;
  const ruling = check.case.rulings[0];
  const claim = check.case.claims.find((c) => c.id === ruling?.claim_id);
  if (!ruling || !claim) return null;
  const quotes = check.case.evidence
    .filter((e) => e.claim_id === claim.id && e.quote.length < 260)
    .sort((a, b) => Number(ruling.cites.includes(b.id)) - Number(ruling.cites.includes(a.id)))
    .slice(0, 3).map((e) => ({ quote: e.quote, url: e.url }));
  return { text: claim.text, verdict: ruling.verdict, quotes };
}

export default function Home() {
  return (
    <>
      <ClaimForm />
      {/* The free checking service can take a minute to wake, so the claim box doesn't wait for it. */}
      <Suspense><Samples /></Suspense>
    </>
  );
}

async function Samples() {
  const samples = (await listChecks())?.filter((c) => c.sample) ?? [];
  if (!samples.length) return null;
  const underLens = await example(samples[0].id);
  return (
    <section aria-labelledby="samples">
      <h2 id="samples" className="wrap pt-6 text-xl font-bold">Sample checks</h2>
      {underLens && <LensStage example={underLens} />}
      <Headlines items={samples} />
    </section>
  );
}
