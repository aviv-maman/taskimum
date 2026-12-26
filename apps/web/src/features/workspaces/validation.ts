export const slugPattern = /^ws-[0-9a-f]{24}$/;
const graphemes = new Intl.Segmenter("en", { granularity: "grapheme" });

export function nameIssue(input: string): "bytes" | "control" | "length" | "required" | undefined {
  if (!input.isWellFormed() || /[\p{Cc}\p{Zl}\p{Zp}]/u.test(input)) return "control";
  const value = input.trim();
  if (!value) return "required";
  if (new TextEncoder().encode(value).length > 2048) return "bytes";
  if (Array.from(graphemes.segment(value)).length > 100) return "length";

  return undefined;
}
