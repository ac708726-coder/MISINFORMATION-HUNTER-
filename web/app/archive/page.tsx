import type { Metadata } from "next";
import Link from "next/link";
import { Archive } from "@/components/archive";
import { listChecks } from "@/lib/server";

export const metadata: Metadata = { title: "Past checks" };

export default async function Page() {
  const checks = (await listChecks())?.filter((c) => !c.sample);
  return (
    <div className="pt-8">
      <h1 className="press wrap text-[clamp(4rem,13vw,12rem)]">Past checks</h1>
      {!checks ? (
        <p className="wrap mt-6 text-lg">Past checks can’t be shown because the checking service isn’t running. Start it, then reload this page.</p>
      ) : checks.length ? (
        <Archive items={checks} />
      ) : (
        <p className="wrap mt-6 text-lg">Nothing has been checked yet. <Link href="/" className="font-semibold underline">Check the first claim</Link></p>
      )}
    </div>
  );
}
