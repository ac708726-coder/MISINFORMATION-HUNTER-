/** Only for code that runs on the server. Never import this from a "use client" file: it holds the key. */
import type { Check, Summary } from "./api";

/** A setting without the spaces or quotes that slip in when it is pasted. */
const setting = (name: string) => (process.env[name] ?? "").trim().replace(/^["']|["']$/g, "").trim();

function address() {
  const value = setting("API_URL") || "http://127.0.0.1:8000";
  const full = /^https?:\/\//.test(value) ? value : `https://${value}`;
  if (URL.canParse(full)) return new URL(full).origin;
  console.error("API_URL isn't a web address. Check it in the hosting settings.");
  return "http://127.0.0.1:8000";
}

function key() {
  const value = setting("SITE_KEY");
  if (/^[\w-]*$/.test(value)) return value;
  // Never print the value: logs are not a safe place for it.
  console.error("SITE_KEY has characters it shouldn't. Paste it again in the hosting settings.");
  return "";
}

export const API_URL = address();
export const SITE_KEY = key();

/** Say in the log why the checking service gave nothing, without any private values. */
function report(why: unknown) {
  const cause = why instanceof Error ? ((why.cause as { code?: string } | undefined)?.code ?? why.name) : why;
  console.error("The checking service didn't answer:", cause);
  return null;
}

const options: RequestInit = { cache: "no-store", headers: { "x-site-key": SITE_KEY } };

/** Finished checks, or null if the checking service can't be reached. */
export async function listChecks(): Promise<Summary[] | null> {
  try {
    const reply = await fetch(`${API_URL}/api/checks`, options);
    return reply.ok ? await reply.json() : report(reply.status);
  } catch (error) {
    return report(error);
  }
}

/** One check, "missing" if there is none, or null if the service can't be reached. */
export async function readCheck(id: string): Promise<Check | "missing" | null> {
  try {
    const reply = await fetch(`${API_URL}/api/checks/${encodeURIComponent(id)}`, options);
    if (reply.status === 404) return "missing";
    return reply.ok ? await reply.json() : report(reply.status);
  } catch (error) {
    return report(error);
  }
}
