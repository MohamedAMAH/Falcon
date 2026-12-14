type PayPeriod = "hour" | "year";

const euro = String.raw`(?:€|\bEUR\b|\bEuros?\b)`;
const amount = String.raw`(\d{1,3}(?:[., ]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?)(?:\s*([kK])\b)?`;
const money = String.raw`(?:${euro}\s*)?${amount}(?:\s*${euro})?`;
const advertisedAmount = new RegExp(
  String.raw`(?<![\d.,-])${money}(?:\s*(?:[-–—]|\bto\b|\bbis\b|\band\b|\bund\b)\s*${money})?(?!\d)`,
  "gi",
);
const mentionsEuro = new RegExp(euro, "i");
const hourlyLabel = /\b(?:hourly (?:pay|salary|rate|wage)|stundenlohn|stundenvergütung|(?:lohn|vergütung) pro stunde)\b/i;
const annualLabel = /\b(?:annual (?:salary|pay)|yearly (?:salary|pay)|jahresgehalt|jahresvergütung|jahresbrutto|(?:gehalt|vergütung) pro jahr)\b/i;
const hourlySuffix = /^(?:\/\s*(?:h|hr|std\.?|(?:hour|stunde)n?)\b|(?:per|an|pro|je|die)\s+(?:hour|stunde)\b|stündlich\b)/i;
const annualSuffix = /^(?:\/\s*(?:a|yr|year|jahr)\b|(?:per|a|pro|je|im)\s+(?:year|jahr)\b|per annum\b|p\.a\.|annually\b|jährlich\b)/i;

function parseAmount(raw: string, thousands: string | undefined) {
  const number = raw.replace(/ /g, "");
  const fraction = /[.,](\d{1,2})$/.exec(number);
  const integer = (fraction ? number.slice(0, fraction.index) : number).replace(/[.,]/g, "");
  return Number(fraction ? `${integer}.${fraction[1]}` : integer) *
    (thousands ? 1000 : 1);
}

export function expectedPay(
  minimum: number | null,
  useAdvertised: boolean | undefined,
  period: PayPeriod,
  description?: string,
) {
  if (minimum === null) return "";
  if (useAdvertised === false || !description) return String(minimum);

  const ranges = new Map<string, { low: number; high: number }>();
  const label = period === "hour" ? hourlyLabel : annualLabel;
  const suffix = period === "hour" ? hourlySuffix : annualSuffix;
  const otherSuffix = period === "hour" ? annualSuffix : hourlySuffix;
  for (const line of description.replace(/[\u00a0\u202f]/g, " ").split(/\r?\n/)) {
    for (const match of line.matchAll(advertisedAmount)) {
      const [text, lowAmount, lowScale, highAmount, highScale] = match;
      if (!mentionsEuro.test(text)) continue;
      const before = line.slice(0, match.index);
      const after = line.slice(match.index + text.length);
      if (
        /(?:[$£]|\b(?:USD|GBP|CHF))\s*$/i.test(before) ||
        /^\s*(?:[$£]|(?:USD|GBP|CHF)\b|[-–—]\s*[$£])/i.test(after) ||
        /\b(?:up to|bis zu|max(?:imum|imal)?\.?)\s*[:=]?\s*$/i.test(before) ||
        /\b(?:net|netto)\s*[:=]?\s*$/i.test(before) ||
        /^\s*\(?(?:net|netto)\b/i.test(after)
      )
        continue;
      // The pay period must be stated next to the amount or in its label.
      const following = after.replace(/^\s*(?:\(?(?:gross|brutto)\)?\s*)?/i, "");
      const precedingLabel = before.replace(
        /(?:\s|[:=()]|\b(?:gross|brutto|from|starting at|ab|between|zwischen)\b)+$/i,
        "",
      );
      if (
        otherSuffix.test(following) ||
        /^(?:per month|pro Monat|monatlich|\/\s*(?:month|monat)\b)/i.test(following) ||
        (!suffix.test(following) && !label.test(precedingLabel.split(/[,;.!?]/).at(-1) ?? ""))
      )
        continue;
      if (/\b(?:and|und)\b/i.test(text) && !/\b(?:between|zwischen)\s*$/i.test(before))
        continue;
      const bareLow = parseAmount(lowAmount, lowScale);
      const low = !lowScale && highScale && bareLow < 1000 ? bareLow * 1000 : bareLow;
      const high = highAmount ? parseAmount(highAmount, highScale) : low;
      if (!Number.isFinite(high) || low <= 0 || low > high) continue;
      ranges.set(`${low}:${high}`, { low, high });
    }
  }
  const range = ranges.size === 1 ? ranges.values().next().value : undefined;
  return range && range.low >= minimum
    ? String(Math.round((range.low + (range.high - range.low) / 2) * 100) / 100)
    : String(minimum);
}
