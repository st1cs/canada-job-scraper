import { mkdir, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import {
  isSearchResponse,
  parseJobDetails,
  parseSearchResults,
} from "../parsers/index.js";
import { JOB_BANK_ORIGIN } from "../parsers/htmlUtils.js";
import { decodeSearchCursor, encodeCursor } from "./cursor.js";
import { publicErrorMessage, ScraperError } from "./errors.js";
import { buildSearchUrl } from "./searchUrl.js";

async function saveDiagnostics(page, context, options) {
  const directory = options.artifactsPath ?? process.env.SCRAPER_ARTIFACTS_PATH ?? "artifacts";
  const prefix = join(directory, `${Date.now()}-${randomUUID()}`);
  try {
    await mkdir(directory, { recursive: true });
    const [screenshot, html] = await Promise.allSettled([
      page.screenshot({ path: `${prefix}.png`, fullPage: true }),
      page.content(),
    ]);
    if (html.status === "fulfilled") await writeFile(`${prefix}.html`, html.value);
    if (screenshot.status === "rejected") options.logger.error(`Browser screenshot failed: ${publicErrorMessage(screenshot.reason)}`);
    await context.tracing.stop({ path: `${prefix}.trace.zip` });
    options.logger.error(`Browser diagnostics saved with prefix ${prefix}`);
  } catch (diagnosticError) {
    options.logger.error(`Could not save browser diagnostics: ${publicErrorMessage(diagnosticError)}`);
  }
}

async function withBrowser(options, operation) {
  options.signal?.throwIfAborted();
  const playwright = options.playwright ?? await import("playwright");
  const browser = await playwright.chromium.launch({ headless: options.headless ?? true });
  let context;
  let page;
  let tracing = false;
  let failed = false;
  const closeOnAbort = () => void browser.close().catch(() => {});
  options.signal?.addEventListener("abort", closeOnAbort, { once: true });

  try {
    context = await browser.newContext({
      userAgent: options.userAgent ?? "CanadaJobScraper/2.0 (+https://www.jobbank.gc.ca/)",
    });
    page = await context.newPage();
    page.setDefaultTimeout(options.timeoutMs ?? 30_000);
    await context.route("**/*", (route) => {
      const type = route.request().resourceType();
      const url = route.request().url();
      if (["image", "font", "media"].includes(type) || /google-analytics|googletagmanager|adobedtm/i.test(url)) {
        return route.abort();
      }
      return route.continue();
    });
    await context.tracing.start({ screenshots: true, snapshots: true });
    tracing = true;
    return await operation(page);
  } catch (error) {
    failed = true;
    options.signal?.throwIfAborted();
    if (page && context) await saveDiagnostics(page, context, options);
    throw error;
  } finally {
    options.signal?.removeEventListener("abort", closeOnAbort);
    if (tracing && !failed) {
      try {
        await context.tracing.stop();
      } catch (error) {
        options.logger.error(`Could not stop browser tracing: ${publicErrorMessage(error)}`);
      }
    }
    await Promise.allSettled([context?.close(), browser.close()]);
  }
}

async function prepareSearchPage(page, options, pageNumber) {
  const hasCompleteLocation = Boolean(options.location) === Boolean(options.locationParam);
  if (hasCompleteLocation || !options.location) {
    await page.goto(buildSearchUrl({ ...options, page: pageNumber }), { waitUntil: "domcontentloaded" });
    return;
  }

  await page.goto(buildSearchUrl({ ...options, location: undefined, page: 1 }), { waitUntil: "domcontentloaded" });
  const input = page.locator("#locationstring");
  await input.fill(options.location);
  const suggestion = page.locator(".ui-autocomplete li:visible, [role='option']:visible").first();
  await suggestion.waitFor({ state: "visible" });
  await suggestion.click();
  const locationParam = await page.locator("#locationparam").inputValue();
  if (!locationParam) throw new ScraperError("Job Bank did not return a location identifier", { code: "LOCATION_NOT_FOUND" });
  await page.goto(buildSearchUrl({ ...options, locationParam, page: pageNumber }), { waitUntil: "domcontentloaded" });
}

export async function searchJobsBrowser(options = {}) {
  const settings = { logger: console, ...options };
  return withBrowser(settings, async (page) => {
    const limit = options.limit ?? 25;
    if (!Number.isInteger(limit) || limit < 1 || limit > 100) throw new Error("limit must be between 1 and 100");
    const { page: initialPage, offset } = decodeSearchCursor(options.cursor);
    const maxPages = options.maxPages ?? Math.max(1, Math.ceil((offset + limit) / 25));
    if (!Number.isInteger(maxPages) || maxPages < 1 || maxPages > 20) throw new Error("maxPages must be between 1 and 20");
    const stopOnJobIds = new Set(options.stopOnJobIds ?? []);
    const jobs = [];
    const seen = new Set();
    let currentPage = initialPage;
    let previousRawCount = 0;
    let nextCursor = null;
    let hasMore = true;
    let pagesFetched = 0;

    await prepareSearchPage(page, options, initialPage);

    while (hasMore && pagesFetched < maxPages && jobs.length < limit) {
      const html = await page.content();
      if (!isSearchResponse(html)) throw new ScraperError("Job Bank returned an unexpected browser search response", { code: "UNEXPECTED_RESPONSE" });
      const parsed = parseSearchResults(html, { baseUrl: options.baseUrl ?? JOB_BANK_ORIGIN });
      hasMore = parsed.hasMoreResults;
      pagesFetched += 1;
      const pageJobs = parsed.jobs.slice(previousRawCount);
      previousRawCount = parsed.jobs.length;
      const start = pagesFetched === 1 ? offset : 0;
      let stoppedOnKnown = false;

      for (let index = start; index < pageJobs.length; index += 1) {
        const job = pageJobs[index];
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
          if (index + 1 < pageJobs.length) nextCursor = encodeCursor({ page: currentPage, offset: index + 1 });
          else if (hasMore) nextCursor = encodeCursor({ page: currentPage + 1, offset: 0 });
          break;
        }
      }

      if (stoppedOnKnown || jobs.length === limit || !hasMore) break;
      if (pagesFetched === maxPages) {
        nextCursor = encodeCursor({ page: currentPage + 1, offset: 0 });
        break;
      }
      const moreButton = page.locator("#moreresultbutton");
      if (!(await moreButton.count())) break;
      const previousCount = previousRawCount;
      if (options.minIntervalMs !== 0) await delay(options.minIntervalMs ?? 1_000, undefined, { signal: options.signal });
      await moreButton.click();
      await page.waitForFunction(
        (count) => document.querySelectorAll("article a.resultJobItem").length > count,
        previousCount,
      );
      currentPage += 1;
    }

    return { jobs, nextCursor, pagesFetched };
  });
}

export async function getJobBrowser(jobId, options = {}) {
  if (!/^\d+$/.test(String(jobId))) throw new Error("jobId must contain only digits");
  const settings = { logger: console, ...options };
  return withBrowser(settings, async (page) => {
    const url = new URL(`/jobsearch/jobposting/${jobId}`, options.baseUrl ?? JOB_BANK_ORIGIN);
    await page.goto(url, { waitUntil: "domcontentloaded" });
    let html = await page.content();
    let job = parseJobDetails(html, { jobId: String(jobId), baseUrl: options.baseUrl ?? JOB_BANK_ORIGIN });
    if (!job.description && !job.externalUrl && !html.includes("applynowbutton")) {
      throw new ScraperError(`Job posting ${jobId} is unavailable or expired`, { code: "JOB_UNAVAILABLE" });
    }

    if (options.includeApplicationOptions && (await page.locator("#applynowbutton").count())) {
      if (options.minIntervalMs !== 0) await delay(options.minIntervalMs ?? 1_000, undefined, { signal: options.signal });
      await page.locator("#applynowbutton").click();
      await page.locator("#howtoapply").waitFor({ state: "visible" });
      html = await page.content();
      job = parseJobDetails(html, { jobId: String(jobId), baseUrl: options.baseUrl ?? JOB_BANK_ORIGIN });
    } else if (!options.includeApplicationOptions) {
      job.applicationOptions = [];
    }
    return job;
  });
}
