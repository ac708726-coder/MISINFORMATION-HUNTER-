/** Only for code that runs on the server. Never import this from a "use client" file: it holds the key. */
import type { Check, Summary } from "./api";

export const API_URL = (process.env.API_URL ?? "http://127.0.0.1:8000").replace(/\/$/, "");
export const SITE_KEY = process.env.SITE_KEY ?? "";

const options: RequestInit = { cache: "no-store", headers: { "x-site-key": SITE_KEY } };

/** Finished checks, or null if the checking service can't be reached. */
export async function listChecks(): Promise<Summary[] | null> {
  try {
    const reply = await fetch(`${API_URL}/api/checks`, options);
    return reply.ok ? await reply.json() : null;
  } catch {
    return null;
  }
}

/** One check, "missing" if there is none, or null if the service can't be reached. */
export async function readCheck(id: string): Promise<Check | "missing" | null> {
  try {
    const reply = await fetch(`${API_URL}/api/checks/${encodeURIComponent(id)}`, options);
    if (reply.status === 404) return "missing";
    return reply.ok ? await reply.json() : null;
  } catch {
    return null;
  }
}
