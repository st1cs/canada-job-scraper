import { load } from "cheerio";

export const JOB_BANK_ORIGIN = "https://www.jobbank.gc.ca";

export function cleanText(value) {
  return String(value ?? "")
    .replace(/\u00a0/g, " ")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function inlineText($element) {
  return cleanText($element.text()).replace(/\n/g, " ");
}

export function htmlToText(html) {
  const withBreaks = String(html ?? "")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(?:p|li|h[1-6]|div|section|ul|ol)>/gi, "\n");
  const $ = load(`<div id="text-root">${withBreaks}</div>`);
  return cleanText($("#text-root").text());
}

export function canonicalJobUrl(jobId) {
  return `${JOB_BANK_ORIGIN}/jobsearch/jobposting/${jobId}`;
}

export function extractJobId(value) {
  const match = String(value ?? "").match(/(?:jobposting\/|article-)(\d+)/i);
  return match?.[1] ?? null;
}

export function absoluteUrl(value, baseUrl = JOB_BANK_ORIGIN) {
  if (!value) return null;
  try {
    const url = new URL(value, baseUrl);
    url.hash = "";
    return url.toString();
  } catch {
    return null;
  }
}

export function normalizeJobUrl(value, jobId) {
  if (jobId) return canonicalJobUrl(jobId);
  return absoluteUrl(value);
}

export function parsePublishedAt(value) {
  const text = cleanText(String(value ?? "").replace(/^Posted on\s*/i, "")).replace(/\n/g, " ");
  if (!text) return null;
  if (/^\d{4}-\d{2}-\d{2}/.test(text)) return text.slice(0, 10);
  const timestamp = Date.parse(text);
  if (Number.isNaN(timestamp)) return text;
  const date = new Date(timestamp);
  return new Date(Date.UTC(date.getFullYear(), date.getMonth(), date.getDate())).toISOString().slice(0, 10);
}

export function extractProvince(location) {
  return String(location ?? "").match(/\(([A-Z]{2})\)/)?.[1] ?? null;
}
