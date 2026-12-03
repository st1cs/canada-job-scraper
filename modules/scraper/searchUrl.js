import { JOB_BANK_ORIGIN } from "../parsers/htmlUtils.js";

export const PROVINCE_CODES = new Set([
  "AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT",
]);

const LMIA_FILTER_CODES = new Map([
  ["requested", "101010"],
  ["approved", "101020"],
]);

export function normalizeProvince(province) {
  if (!province) return null;
  const value = String(province).toUpperCase();
  if (!PROVINCE_CODES.has(value)) throw new Error(`Unsupported province code: ${province}`);
  return value;
}

export function buildSearchUrl({
  query = "",
  province,
  location,
  locationParam,
  lmia = [],
  sort = "D",
  page = 1,
  baseUrl = JOB_BANK_ORIGIN,
} = {}) {
  if (!["D", "M"].includes(sort)) throw new Error("Sort must be D or M");
  if (!Number.isInteger(page) || page < 1) throw new Error("Page must be a positive integer");
  if (Boolean(location) !== Boolean(locationParam)) {
    throw new Error("location and locationParam must be provided together; select the location from Job Bank autocomplete");
  }

  const url = new URL("/jobsearch/jobsearch", baseUrl);
  if (query) url.searchParams.set("searchstring", String(query));
  const provinceCode = normalizeProvince(province);
  if (provinceCode) url.searchParams.set("fprov", provinceCode);
  if (location) {
    url.searchParams.set("locationstring", String(location));
    url.searchParams.set("locationparam", String(locationParam));
  }
  for (const filter of new Set(lmia)) {
    const code = LMIA_FILTER_CODES.get(filter);
    if (!code) throw new Error(`Unsupported LMIA filter: ${filter}`);
    url.searchParams.append("fskl", code);
  }
  url.searchParams.set("sort", sort);
  if (page > 1) url.searchParams.set("page", String(page));
  return url.toString();
}
