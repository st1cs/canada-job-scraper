import { getJobHttp, searchJobsHttp } from "./httpScraper.js";

export class JobScraper {
  constructor({ searchHttp = searchJobsHttp, getHttp = getJobHttp } = {}) {
    this.searchHttp = searchHttp;
    this.getHttp = getHttp;
  }

  async searchJobs(options = {}) {
    return this.searchHttp(options);
  }

  async getJob(jobId, options = {}) {
    return this.getHttp(jobId, options);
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
export { ScraperError } from "./errors.js";
