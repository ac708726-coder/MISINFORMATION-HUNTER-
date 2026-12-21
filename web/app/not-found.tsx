import Link from "next/link";

export default function NotFound() {
  return (
    <div className="wrap pt-14">
      <h1 className="press max-w-[14ch] text-[clamp(3.5rem,9vw,8rem)]">There is no page at this address</h1>
      <p className="mt-6 max-w-[60ch] text-lg">The link may be incomplete. You can look through <Link href="/archive" className="underline">past checks</Link> or <Link href="/" className="underline">check a new claim</Link>.</p>
    </div>
  );
}
