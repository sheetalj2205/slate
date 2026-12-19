/** Money helpers. Amounts are integer cents. Never use floats for stored money. */

export function formatCents(cents: number, currency = "USD"): string {
  const sign = cents < 0 ? "-" : "";
  const abs = Math.abs(cents);
  const dollars = Math.floor(abs / 100);
  const rest = abs % 100;
  const symbol = currency === "USD" ? "$" : `${currency} `;
  const body = dollars.toLocaleString("en-US") + (rest ? "." + String(rest).padStart(2, "0") : "");
  return `${sign}${symbol}${body}`;
}

export type ParsedAmount =
  | { ok: true; cents: number; quote: string }
  | { ok: false; reason: string; quote: string };

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17,
  eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60,
  seventy: 70, eighty: 80, ninety: 90,
};

/** Words that sound alike in speech and change the amount by an order of magnitude. */
const CONFUSABLE: Array<[string, string]> = [
  ["thirteen", "thirty"], ["fourteen", "forty"], ["fifteen", "fifty"], ["sixteen", "sixty"],
  ["seventeen", "seventy"], ["eighteen", "eighty"], ["nineteen", "ninety"],
];

/**
 * Finds money amounts in free text. Handles "$4,800", "$4.8k", "4800 dollars",
 * "4.8k", "USD 4,800". Returns the exact matched quote so callers can verify it.
 */
export function findAmounts(text: string): ParsedAmount[] {
  const results: ParsedAmount[] = [];
  const re =
    /(?:(?:USD|US\$|\$)\s?)(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s?(k|K|thousand)?|(\d{1,3}(?:,\d{3})+|\d+(?:\.\d+)?)\s?(k|K|thousand)\b|(\d{1,3}(?:,\d{3})+|\d{3,}(?:\.\d+)?)\s?(?:dollars|usd|bucks)\b/gi;
  for (const m of text.matchAll(re)) {
    const quote = m[0].trim();
    const numText = (m[1] ?? m[3] ?? m[5] ?? "").replace(/,/g, "");
    const suffix = (m[2] ?? m[4] ?? "").toLowerCase();
    const n = Number(numText);
    if (!Number.isFinite(n)) {
      results.push({ ok: false, reason: `Could not read the amount "${quote}"`, quote });
      continue;
    }
    const dollars = suffix === "k" || suffix === "thousand" ? n * 1000 : n;
    const cents = Math.round(dollars * 100);
    if (cents <= 0) {
      results.push({ ok: false, reason: `Amount "${quote}" is not positive`, quote });
      continue;
    }
    results.push({ ok: true, cents, quote });
  }
  // Spoken amounts like "fifteen hundred" or "fifty thousand".
  const spoken = /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety)\s+(hundred|thousand|k)\b/gi;
  for (const m of text.matchAll(spoken)) {
    const quote = m[0];
    const base = NUMBER_WORDS[m[1].toLowerCase()];
    const mult = m[2].toLowerCase() === "hundred" ? 100 : 1000;
    results.push({ ok: true, cents: base * mult * 100, quote });
  }
  return results;
}

/**
 * True when a transcript mentions both words of a confusable pair, such as
 * "fifteen" and "fifty". The amount must then be confirmed by the creator.
 */
export function hasConfusableNumbers(text: string): boolean {
  const lower = text.toLowerCase();
  return CONFUSABLE.some(([a, b]) => new RegExp(`\\b${a}\\b`).test(lower) && new RegExp(`\\b${b}\\b`).test(lower));
}
