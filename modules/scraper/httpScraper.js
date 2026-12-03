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
        ? buildSearchUrl({ ...options, page: currentPage, baseUrl: this.baseUrl })
        : new URL("/jobsearch/job_search_loader.xhtml", this.baseUrl ?? undefined).toString();
      const { html } = await this.client.getHtml(url, { signal: options.signal });
      this.client.learnSession(html);
      if (!isSearchResponse(html)) {
        throw new ScraperError("Job Bank returned an unexpected search response", { code: "UNEXPECTED_RESPONSE" });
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
    const applicationOptions = parseApplicationOptionsResponse(partialResponse);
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
