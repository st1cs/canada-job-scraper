import { JOB_BANK_ORIGIN } from "../parsers/htmlUtils.js";

export const PROVINCE_CODES = new Set([
  "AB", "BC", "MB", "NB", "NL", "NS", "NT", "NU", "ON", "PE", "QC", "SK", "YT",
]);

const LMIA_FILTER_CODES = new Map([
  ["requested", "101010"],
  ["approved", "101020"],
]);

const DATE_POSTED_CODES = new Map([
  ["last48h", "2"],
  ["last30d", "30"],
  ["older30d", "+30"],
]);
const HOURS_OF_WORK_CODES = new Map([["fullTime", "F"], ["partTime", "P"]]);
const EMPLOYMENT_TYPE_CODES = new Map([
  ["permanent", "P"],
  ["contract", "T"],
  ["seasonal", "S"],
  ["casual", "C"],
]);
const WORK_LOCATION_CODES = new Map([["remote", "15141"], ["hybrid", "100000"]]);
const SALARY_RANGE_CODES = {
  annual: new Map([
    ["20000-39999", "E"],
    ["40000-59999", "D"],
    ["60000-79999", "C"],
    ["80000-99999", "B"],
    ["100000+", "A"],
  ]),
  hourly: new Map([
    ["0-19.99", "E"],
    ["20-29.99", "D"],
    ["30-39.99", "C"],
    ["40-49.99", "B"],
    ["50+", "A"],
  ]),
};

function filterCode(map, value, label) {
  if (value === undefined) return null;
  const code = map.get(value);
  if (!code) throw new Error(`Unsupported ${label}: ${value}`);
  return code;
}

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
  datePosted,
  hoursOfWork,
  employmentType = [],
  workLocation,
  salaryRange,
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
    url.searchParams.append("fskl", filterCode(LMIA_FILTER_CODES, filter, "LMIA filter"));
  }
  const dateCode = filterCode(DATE_POSTED_CODES, datePosted, "date filter");
  if (dateCode) url.searchParams.set("fage", dateCode);
  const hoursCode = filterCode(HOURS_OF_WORK_CODES, hoursOfWork, "hours of work filter");
  if (hoursCode) url.searchParams.set("fper", hoursCode);
  for (const type of new Set(employmentType)) {
    url.searchParams.append("fter", filterCode(EMPLOYMENT_TYPE_CODES, type, "employment type filter"));
  }
  const workLocationCode = filterCode(WORK_LOCATION_CODES, workLocation, "work location filter");
  if (workLocationCode) url.searchParams.append("fskl", workLocationCode);
  if (salaryRange) {
    const ranges = SALARY_RANGE_CODES[salaryRange.period];
    if (!ranges) throw new Error(`Unsupported salary period: ${salaryRange.period}`);
    const parameter = salaryRange.period === "annual" ? "fwcl" : "fwhcl";
    url.searchParams.set(parameter, filterCode(ranges, salaryRange.range, "salary range"));
  }
  url.searchParams.set("sort", sort);
  if (page > 1) url.searchParams.set("page", String(page));
  return url.toString();
}
