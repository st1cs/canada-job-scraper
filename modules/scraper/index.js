import { getJobBrowser, searchJobsBrowser } from "./browserScraper.js";
import { publicErrorMessage } from "./errors.js";
import { getJobHttp, searchJobsHttp } from "./httpScraper.js";

const MODES = new Set(["http", "browser", "auto"]);

export class JobScraper {
  constructor({
    mode = process.env.SCRAPER_MODE ?? "auto",
    logger = console,
    searchHttp = searchJobsHttp,
    getHttp = getJobHttp,
    searchBrowser = searchJobsBrowser,
    getBrowser = getJobBrowser,
  } = {}) {
    if (!MODES.has(mode)) throw new Error("SCRAPER_MODE must be http, browser or auto");
    this.mode = mode;
    this.logger = logger;
    this.searchHttp = searchHttp;
    this.getHttp = getHttp;
    this.searchBrowser = searchBrowser;
    this.getBrowser = getBrowser;
  }

  async run(options, httpOperation, browserOperation) {
    if (this.mode === "browser") return browserOperation(options);
    try {
      return await httpOperation(options);
    } catch (error) {
      if (this.mode === "http") throw error;
      this.logger.error(`HTTP scraper failed; restarting the operation in Chromium: ${publicErrorMessage(error)}`);
      return browserOperation(options);
    }
  }

  async searchJobs(options = {}) {
    return this.run(options, this.searchHttp, this.searchBrowser);
  }

  async getJob(jobId, options = {}) {
    return this.run(
      options,
      (settings) => this.getHttp(jobId, settings),
      (settings) => this.getBrowser(jobId, settings),
    );
  }
}

export async function searchJobs(options = {}) {
  return new JobScraper(options).searchJobs(options);
}

export async function getJob(jobId, options = {}) {
  return new JobScraper(options).getJob(jobId, options);
}

export { buildSearchUrl } from "./searchUrl.js";
export { getJobHttp, searchJobsHttp } from "./httpScraper.js";
export { getJobBrowser, searchJobsBrowser } from "./browserScraper.js";
export { ScraperError } from "./errors.js";
