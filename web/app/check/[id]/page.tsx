import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Investigation } from "@/components/investigation";
import { readCheck } from "@/lib/server";

type Props = { params: Promise<{ id: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const check = await readCheck((await params).id);
  return { title: check && check !== "missing" ? check.text.slice(0, 70) : "Check" };
}

export default async function Page({ params }: Props) {
  const check = await readCheck((await params).id);
  if (check === "missing") notFound();
  if (!check)
    return (
      <div className="wrap pt-14">
        <h1 className="press max-w-[14ch] text-[clamp(3.5rem,9vw,8rem)]">We can’t open this check right now</h1>
        <p className="mt-6 max-w-[60ch] text-lg">The checking service may be waking up. Reload this page in a minute.</p>
      </div>
    );
  return <Investigation initial={check} />;
}
