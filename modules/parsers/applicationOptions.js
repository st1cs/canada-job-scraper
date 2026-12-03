import { load } from "cheerio";

function addOption(options, seen, option) {
  const key = `${option.type}:${option.value ?? ""}`;
  if (!seen.has(key)) {
    seen.add(key);
    options.push(option);
  }
}

export function parseApplicationOptions(html) {
  const $ = load(html);
  const $root = $("#howtoapply").length ? $("#howtoapply").first() : $("#applynow").first();
  if (!$root.length) return [];

  const options = [];
  const seen = new Set();

  $root.find("a[href^='mailto:']").each((_, link) => {
    const href = $(link).attr("href") ?? "";
    const value = decodeURIComponent(href.slice(7).split("?")[0]).trim();
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) addOption(options, seen, { type: "email", value });
  });

  $root.find("a[href^='http://'], a[href^='https://']").each((_, link) => {
    const value = $(link).attr("href");
    if (value) addOption(options, seen, { type: "url", value });
  });

  $root.find("a[href^='tel:']").each((_, link) => {
    const value = $(link).attr("href")?.slice(4).trim();
    if (value) addOption(options, seen, { type: "phone", value });
  });

  if (/direct apply/i.test($root.text()) || $root.find("[id*='direct-apply'], [class*='direct-apply']").length > 0) {
    addOption(options, seen, { type: "directApply" });
  }

  return options;
}

export function extractApplicationHtml(partialResponse) {
  const match = String(partialResponse).match(
    /<update\b[^>]*\bid=["']applynow["'][^>]*>\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*<\/update>/i,
  );
  if (!match) throw new Error("Job Bank returned an unexpected JSF partial response");
  return match[1];
}

export function parseApplicationOptionsResponse(partialResponse) {
  return parseApplicationOptions(extractApplicationHtml(partialResponse));
}
