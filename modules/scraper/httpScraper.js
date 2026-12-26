import { load } from "cheerio";
import {
  buildApplicationRequestBody,
  canonicalJobUrl,
  JOB_BANK_ORIGIN,
  isSearchResponse,
  parseApplicationForm,
  parseApplicationOptionsResponse,
  parseJobDetails,
  parseSearchResults,
} from "../parsers/index.js";
import { decodeSearchCursor, encodeCursor } from "./cursor.js";
import { ScraperError } from "./errors.js";
import { HttpClient } from "./httpClient.js";
import { buildSearchUrl } from "./searchUrl.js";

function validateJobId(jobId) {
  if (!/^\d+$/.test(String(jobId))) throw new Error("jobId must contain only digits");
  return String(jobId);
}

function unexpectedResponse(message, cause) {
  return new ScraperError(message, {
    code: "UNEXPECTED_RESPONSE",
    cause,
    recommendation: "Job Bank may have changed its web protocol; review the endpoint contracts and HTML parsers",
  });
}

async function resolveSearchLocation(client, baseUrl, options) {
  if (!options.location || options.locationParam) return options;
  const url = new URL("/core/ta-cityprovsuggest_en/select", baseUrl);
  url.searchParams.set("q", options.location);
  url.searchParams.set("fq", "NOT postalcode_cnt:0");
  url.searchParams.set("wt", "json");
  url.searchParams.set("rows", "25");
  const { data } = await client.getJson(url, { signal: options.signal });
  if (!Array.isArray(data?.response?.docs)) throw unexpectedResponse("Job Bank returned an invalid location autocomplete response");
  const province = options.province?.toUpperCase();
  const suggestion = province
    ? data.response.docs.find((doc) => doc.province_cd === province)
    : data.response.docs[0];
  if (!suggestion) {
    throw new ScraperError(`No Job Bank location matched "${options.location}"${province ? ` in ${province}` : ""}`, {
      code: "LOCATION_NOT_FOUND",
      recommendation: "Use a more specific city, province, or postal code supported by Job Bank autocomplete",
    });
  }

  if (suggestion.docid?.startsWith("PR") && suggestion.province_cd && suggestion.province_name) {
    return { ...options, location: suggestion.province_name, locationParam: String(suggestion.province_cd) };
  }
  if (suggestion.docid?.startsWith("P") && suggestion.postalcode) {
    return { ...options, location: suggestion.postalcode, locationParam: String(suggestion.postalcode) };
  }
  if (suggestion.city_id && suggestion.name && suggestion.province_cd) {
    return {
      ...options,
      location: `${suggestion.name}, ${suggestion.province_cd}`,
      locationParam: String(suggestion.city_id),
    };
  }
  throw unexpectedResponse("Job Bank returned an incomplete location autocomplete suggestion");
}

function mergeOptions(...groups) {
  const seen = new Set();
  return groups.flat().filter((option) => {
    const key = `${option.type}:${option.value ?? ""}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export class HttpScraper {
  constructor(options = {}) {
    this.client = options.client ?? new HttpClient(options);
    this.baseUrl = options.baseUrl ?? JOB_BANK_ORIGIN;
  }

  async searchJobs(options = {}) {
    const limit = options.limit ?? 25;
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("limit must be between 1 and 100");
    const settings = await resolveSearchLocation(this.client, this.baseUrl, options);
    const { page, offset } = decodeSearchCursor(options.cursor);
    const maxPages = options.maxPages ?? Math.max(1, Math.ceil((offset + limit) / 25));
    if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 20) throw new Error("maxPages must be between 1 and 20");
    const stopOnJobIds = new Set(options.stopOnJobIds ?? []);
    const jobs = [];
    const seen = new Set();
    let currentPage = page;
    let nextCursor = null;
    let hasMore = true;
    let pagesFetched = 0;

    while (hasMore && pagesFetched < maxPages && jobs.length < limit) {
      const url = pagesFetched === 0
        ? buildSearchUrl({ ...settings, page: currentPage, baseUrl: this.baseUrl })
        : new URL("/jobsearch/job_search_loader.xhtml", this.baseUrl ?? undefined).toString();
      const { html } = await this.client.getHtml(url, { signal: options.signal });
      this.client.learnSession(html);
      if (!isSearchResponse(html)) {
        throw unexpectedResponse("Job Bank returned an unexpected search response; the search HTML contract may have changed");
      }

      const parsed = parseSearchResults(html, { baseUrl: this.baseUrl });
      hasMore = parsed.hasMoreResults;
      pagesFetched += 1;
      let stoppedOnKnown = false;
      const start = pagesFetched === 1 ? offset : 0;

      for (let index = start; index < parsed.jobs.length; index += 1) {
        const job = parsed.jobs[index];
        if (stopOnJobIds.has(job.jobId)) {
          stoppedOnKnown = true;
          hasMore = false;
          break;
        }
        if (!seen.has(job.jobId)) {
          seen.add(job.jobId);
          jobs.push(job);
        }
        if (jobs.length === limit) {
          if (index + 1 < parsed.jobs.length && !stoppedOnKnown) {
            nextCursor = encodeCursor({ page: currentPage, offset: index + 1 });
          } else if (hasMore) {
            nextCursor = encodeCursor({ page: currentPage + 1, offset: 0 });
          }
          break;
        }
      }

      if (stoppedOnKnown || jobs.length === limit) break;
      if (!hasMore) break;
      currentPage += 1;
      if (pagesFetched === maxPages) nextCursor = encodeCursor({ page: currentPage, offset: 0 });
    }

    return { jobs, nextCursor, pagesFetched };
  }

  async getJob(jobId, { includeApplicationOptions = false, signal } = {}) {
    jobId = validateJobId(jobId);
    const { html, finalUrl } = await this.client.getHtml(canonicalJobUrl(jobId), { signal });
    this.client.learnSession(html);
    if (finalUrl.origin !== new URL(canonicalJobUrl(jobId)).origin || !load(html)(".job-posting-content, [property='description'], #applynow").length) {
      throw new ScraperError(`Job posting ${jobId} is unavailable or expired`, { code: "JOB_UNAVAILABLE" });
    }

    const job = parseJobDetails(html, { jobId });
    if (!includeApplicationOptions) {
      job.applicationOptions = [];
      return job;
    }

    const form = parseApplicationForm(html);
    if (!form) return job;
    const body = buildApplicationRequestBody(form);
    const { html: partialResponse } = await this.client.postForm(canonicalJobUrl(jobId), body, { signal });
    let applicationOptions;
    try {
      applicationOptions = parseApplicationOptionsResponse(partialResponse);
    } catch (cause) {
      throw unexpectedResponse("Job Bank returned an unexpected application-options JSF partial response", cause);
    }
    job.applicationOptions = mergeOptions(job.applicationOptions, applicationOptions);
    return job;
  }

  close() {
    this.client.close();
  }
}

export async function searchJobsHttp(options = {}) {
  const scraper = new HttpScraper(options);
  try {
    return await scraper.searchJobs(options);
  } finally {
    scraper.close();
  }
}

export async function getJobHttp(jobId, options = {}) {
  const scraper = new HttpScraper(options);
  try {
    return await scraper.getJob(jobId, options);
  } finally {
    scraper.close();
  }
}
