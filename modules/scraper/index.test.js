import { describe, expect, it, jest } from "@jest/globals";
import { JobScraper } from "./index.js";

describe("JobScraper HTTP operations", () => {
  it("delegates searches to the HTTP implementation", async () => {
    const searchHttp = jest.fn().mockResolvedValue({ jobs: [{ jobId: "1" }] });
    const scraper = new JobScraper({ searchHttp });

    await expect(scraper.searchJobs({ query: "developer" })).resolves.toEqual({ jobs: [{ jobId: "1" }] });
    expect(searchHttp).toHaveBeenCalledWith({ query: "developer" });
  });

  it("delegates job details to the HTTP implementation", async () => {
    const getHttp = jest.fn().mockResolvedValue({ jobId: "1" });
    const scraper = new JobScraper({ getHttp });

    await expect(scraper.getJob("1", { includeApplicationOptions: true })).resolves.toEqual({ jobId: "1" });
    expect(getHttp).toHaveBeenCalledWith("1", { includeApplicationOptions: true });
  });

  it("propagates HTTP failures without a browser fallback", async () => {
    const searchHttp = jest.fn().mockRejectedValue(new Error("HTTP failed"));
    const scraper = new JobScraper({ searchHttp });
    await expect(scraper.searchJobs()).rejects.toThrow("HTTP failed");
  });
});
