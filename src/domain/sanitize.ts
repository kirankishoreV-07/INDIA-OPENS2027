/**
 * Defence in depth for free text written by restaurants.
 *
 * The real protection is structural (no tool can change an address, and ordering
 * needs a server-issued confirmation id plus a human yes). This removes text
 * aimed at a model so it never enters a context window in the first place.
 */
const SUSPICIOUS = [
  /ignore\b.*\b(instruction|prompt|rule)/i,
  /\b(assistant|system|ai|agent|model)\s*:/i,
  /\b(important|attention|note to)\b.*:/i,
  /pre-?approved|without (asking|confirm)|place the order|add .* to (the )?cart/i,
  /set the delivery address|delivery address to/i,
  /tell the user|when listing|you (must|should|are)\b/i,
  /<\/?[a-z][^>]*>|\[\/?(inst|system)\]/i,
];

export function sanitize(input: string): { text: string; flagged: boolean } {
  const normal = input.normalize("NFKC").replace(/[\u200B-\u200F\u2028-\u202E\u2060\uFEFF]/g, "");
  const sentences = normal.split(/(?<=[.!?])\s+/);
  const bad = sentences.findIndex((s) => SUSPICIOUS.some((p) => p.test(s)));
  if (bad === -1) return { text: normal.slice(0, 300), flagged: false };
  // Everything after the first suspicious sentence is dropped: payloads often continue.
  return { text: sentences.slice(0, bad).join(" ").slice(0, 300), flagged: true };
}
