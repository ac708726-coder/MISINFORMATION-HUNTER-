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
        <p className="wrap mt-6 text-lg">Past checks can’t be shown right now. The checking service may be waking up, so reload this page in a minute.</p>
      ) : checks.length ? (
        <Archive items={checks} />
      ) : (
        <p className="wrap mt-6 text-lg">Nothing has been checked yet. <Link href="/" className="font-semibold underline">Check the first claim</Link></p>
      )}
    </div>
  );
}
