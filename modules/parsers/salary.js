function salaryPeriod(value) {
  if (/\bhour(?:ly)?\b|\bper\s+hour\b/i.test(value)) return "hour";
  if (/\bday|daily\b|\bper\s+day\b/i.test(value)) return "day";
  if (/\bweek(?:ly)?\b|\bper\s+week\b/i.test(value)) return "week";
  if (/\bmonth(?:ly)?\b|\bper\s+month\b/i.test(value)) return "month";
  if (/\bannual(?:ly)?\b|\byear(?:ly)?\b|\bper\s+year\b/i.test(value)) return "year";
  return null;
}

export function normalizeSalary(value) {
  const text = String(value ?? "");
  const period = salaryPeriod(text);
  const withoutCurrencyCode = text.replace(/\b(?:CAD|USD)\b/gi, "");
  const match = withoutCurrencyCode.match(/\$\s*(\d[\d,]*(?:\.\d+)?)(?:\s*(?:-|–|—|to)\s*\$?\s*(\d[\d,]*(?:\.\d+)?))?/i);
  if (!period || !match) return null;
  const first = Number(match[1].replace(/,/g, ""));
  const second = match[2] ? Number(match[2].replace(/,/g, "")) : first;
  return {
    currency: /\bUSD\b/i.test(text) ? "USD" : "CAD",
    min: Math.min(first, second),
    max: Math.max(first, second),
    period,
  };
}
