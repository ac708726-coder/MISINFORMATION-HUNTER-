import type { Verdict } from "./api";

export const KIND: Record<Verdict, "true" | "false" | "misleading" | "unsure"> = {
  true: "true", false: "false", misleading: "misleading", "not enough evidence": "unsure",
};
export const markClass = (verdict: Verdict) => `v-${KIND[verdict]}`;
export const languageOf = (text: string) => (/[\u0900-\u097F]/.test(text) ? "hi" : undefined);
