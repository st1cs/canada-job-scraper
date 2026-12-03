import { describe, expect, it, jest } from "@jest/globals";
import { JobScraper } from "./index.js";

const logger = { error: jest.fn() };

describe("JobScraper modes", () => {
  it("does not launch the browser after a successful HTTP search", async () => {
    const searchHttp = jest.fn().mockResolvedValue({ jobs: [{ jobId: "1" }] });
    const searchBrowser = jest.fn();
    const scraper = new JobScraper({ mode: "auto", searchHttp, searchBrowser, logger });

    await expect(scraper.searchJobs({ query: "developer" })).resolves.toEqual({ jobs: [{ jobId: "1" }] });
    expect(searchBrowser).not.toHaveBeenCalled();
  });

  it("restarts a failed HTTP operation in the browser", async () => {
    const searchHttp = jest.fn().mockRejectedValue(new Error("network failed;jsessionid=secret"));
    const searchBrowser = jest.fn().mockResolvedValue({ jobs: [{ jobId: "2" }] });
    const scraper = new JobScraper({ mode: "auto", searchHttp, searchBrowser, logger });

    await expect(scraper.searchJobs()).resolves.toEqual({ jobs: [{ jobId: "2" }] });
    expect(searchBrowser).toHaveBeenCalledTimes(1);
    expect(logger.error.mock.calls[0][0]).not.toContain("secret");
  });

  it("supports forced browser and HTTP-only failures", async () => {
    const searchHttp = jest.fn().mockRejectedValue(new Error("HTTP failed"));
    const searchBrowser = jest.fn().mockResolvedValue({ jobs: [] });
    const browser = new JobScraper({ mode: "browser", searchHttp, searchBrowser, logger });
    await browser.searchJobs();
    expect(searchHttp).not.toHaveBeenCalled();

    const http = new JobScraper({ mode: "http", searchHttp, searchBrowser, logger });
    await expect(http.searchJobs()).rejects.toThrow("HTTP failed");
    expect(searchBrowser).toHaveBeenCalledTimes(1);
  });
});
