import type { Metadata } from "next";
import { Libre_Franklin, Noto_Serif_Devanagari, Roboto_Serif } from "next/font/google";
import Link from "next/link";
import { connection } from "next/server";
import "./globals.css";

const headline = Roboto_Serif({ subsets: ["latin"], axes: ["wdth", "opsz"], variable: "--font-headline" });
const text = Libre_Franklin({ subsets: ["latin"], variable: "--font-text" });
const devanagari = Noto_Serif_Devanagari({ subsets: ["devanagari"], axes: ["wdth"], variable: "--font-devanagari" });

export const metadata: Metadata = {
  title: { default: "Misinformation Hunter", template: "%s | Misinformation Hunter" },
  description: "Paste a claim. See the evidence, the case for and against it, and a verdict you can check.",
};

export default async function Layout({ children }: { children: React.ReactNode }) {
  await connection(); // each visit needs its own page, because the script rules in proxy.ts change every time
  return (
    <html lang="en" suppressHydrationWarning className={`${headline.variable} ${text.variable} ${devanagari.variable}`}>
      <body>
        <a href="#main" className="absolute -top-20 left-4 z-10 bg-ink px-4 py-2 text-paper focus:top-4">Skip to content</a>
        <header className="wrap flex flex-wrap items-center justify-between gap-x-8 gap-y-1 py-3">
          <Link href="/" className="press text-[1.75rem] no-underline">Misinformation Hunter</Link>
          <nav aria-label="Main" className="flex gap-6 font-medium">
            <Link href="/archive" className="py-1 underline decoration-transparent decoration-2 transition-colors hover:decoration-current">Past checks</Link>
            <Link href="/how-we-check" className="py-1 underline decoration-transparent decoration-2 transition-colors hover:decoration-current">How we check</Link>
          </nav>
        </header>
        <main id="main" className="pb-20">{children}</main>
        {/* Roughens drawn lines so they look like pencil. */}
        <svg aria-hidden="true" width="0" height="0" className="absolute">
          <filter id="pencil" x="-5%" y="-50%" width="110%" height="200%">
            <feTurbulence type="fractalNoise" baseFrequency="0.7" numOctaves="2" seed="4" result="grain" />
            <feDisplacementMap in="SourceGraphic" in2="grain" scale="3" />
          </filter>
        </svg>
      </body>
    </html>
  );
}
