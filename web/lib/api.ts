export type Verdict = "true" | "false" | "misleading" | "not enough evidence";
export type Strength = "strong" | "medium" | "weak";

export type Evidence = {
  id: string; claim_id: string; url: string; title: string; quote: string; context: string;
  strength: Strength | null; strength_reason: string; copy_of: string | null;
};
export type Argument = { side: "defender" | "prosecutor"; claim_id: string; text: string; quoted: string; cites: string[] };
export type Ruling = { claim_id: string; verdict: Verdict; reason: string; cites: string[]; missing: string | null };
export type Claim = { id: string; text: string };

export type CaseFile = {
  submitted_text: string; claims: Claim[]; evidence: Evidence[]; arguments: Argument[]; rulings: Ruling[];
  left_out: string[]; not_checked: string[]; notes: string[]; checked_on: string | null;
};
export type Check = {
  id: string; state: "queued" | "running" | "paused" | "failed" | "done"; message: string | null;
  sample: boolean; log: string[]; text: string; case: CaseFile | null;
};
export type Summary = {
  id: string; sample: boolean; checked_on: string; sources: number;
  claims: { text: string; verdict: Verdict; reason: string }[];
};

export const VERDICT_WORD: Record<Verdict, string> = {
  true: "True", false: "False", misleading: "Misleading", "not enough evidence": "Not enough evidence",
};

export const site = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
};
