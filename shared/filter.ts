// Personal-information filter (demo-grade first line; server re-checks every message).
const PATTERNS: { re: RegExp; label: string }[] = [
  { re: /(?:\+?880|0)1[3-9]\d{8}/g, label: "phone" },
  { re: /\b\d{3}[- ]\d{3}[- ]\d{4}\b/g, label: "phone" },
  { re: /[\w.+-]+@[\w-]+\.[\w.]+/g, label: "email" },
  { re: /https?:\/\/\S+|www\.\S+/gi, label: "link" },
  { re: /\b(?:facebook|instagram|whatsapp|telegram|tiktok|snapchat|imo)\b[^\n]{0,20}(?:@|id|number|num|account|profile)?\s*[:=]?\s*[\w.]{3,}/gi, label: "social" },
  { re: /@[\w.]{3,30}\b/g, label: "handle" },
];
export function filterPersonalInfo(text: string): { text: string; flagged: string[] } {
  let out = text; const flagged: string[] = [];
  for (const { re, label } of PATTERNS) {
    if (re.test(out)) flagged.push(label);
    re.lastIndex = 0;
    out = out.replace(re, "•••");
  }
  return { text: out, flagged };
}
const ABUSE = ["fuck you", "kill yourself", "kys"];
export function containsSevereAbuse(text: string): boolean {
  const t = text.toLowerCase();
  return ABUSE.some((w) => t.includes(w));
}
