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

export default async function Home() {
  const samples = (await listChecks())?.filter((c) => c.sample) ?? [];
  const underLens = samples.length ? await example(samples[0].id) : null;
  return (
    <>
      <ClaimForm />
      {samples.length > 0 && (
        <section aria-labelledby="samples">
          <h2 id="samples" className="wrap pt-6 text-xl font-bold">Sample checks</h2>
          {underLens && <LensStage example={underLens} />}
          <Headlines items={samples} />
        </section>
      )}
    </>
  );
}
