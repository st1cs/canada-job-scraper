import { describe, expect, it, jest } from "@jest/globals";
import {
  createToolHandlers,
  getJobInputSchema,
  registerTools,
  searchJobsInputSchema,
} from "./tools.js";

describe("stateless MCP tool handlers", () => {
  it("runs a fresh search without storage or application-option requests", async () => {
    const scraper = {
      searchJobs: jest.fn().mockResolvedValue({ jobs: [{ jobId: "1" }], nextCursor: null }),
      getJob: jest.fn(),
    };
    const handlers = createToolHandlers({ scraper });
    const args = searchJobsInputSchema.parse({ query: "developer", province: "on", lmia: ["requested", "approved"], limit: 25, sort: "D" });

    const result = await handlers.searchJobs(args);
    expect(result.jobs).toEqual([{ jobId: "1" }]);
    expect(result.collectedAt).toEqual(expect.any(String));
    expect(scraper.searchJobs).toHaveBeenCalledWith(expect.objectContaining({ province: "ON", lmia: ["requested", "approved"], maxPages: 1 }));
    expect(scraper.getJob).not.toHaveBeenCalled();
  });

  it("fetches application options only when requested", async () => {
    const scraper = { getJob: jest.fn().mockResolvedValue({ jobId: "1", applicationOptions: [] }) };
    const handlers = createToolHandlers({ scraper });
    const args = getJobInputSchema.parse({ jobId: "1", includeApplicationOptions: true });
    await handlers.getJob(args);
    expect(scraper.getJob).toHaveBeenCalledWith("1", { includeApplicationOptions: true, signal: undefined });
  });

  it("passes cursors and combined filters through the registered search tool", async () => {
    const scraper = {
      searchJobs: jest.fn().mockResolvedValue({ jobs: [{ jobId: "2" }], nextCursor: "next" }),
      getJob: jest.fn(),
    };
    const server = { registerTool: jest.fn() };
    registerTools(server, { scraper });
    const registration = server.registerTool.mock.calls.find(([name]) => name === "search_jobs");
    const args = searchJobsInputSchema.parse({
      query: "Graphic Designer",
      province: "bc",
      location: "Vancouver",
      locationParam: "123",
      lmia: ["approved"],
      datePosted: "last30d",
      hoursOfWork: "partTime",
      employmentType: ["contract"],
      workLocation: "remote",
      salaryRange: { period: "annual", range: "80000-99999" },
      sort: "M",
      limit: 26,
      cursor: "cursor",
    });

    const result = await registration[2](args);
    expect(scraper.searchJobs).toHaveBeenCalledWith(expect.objectContaining({
      province: "BC",
      location: "Vancouver",
      locationParam: "123",
      lmia: ["approved"],
      datePosted: "last30d",
      hoursOfWork: "partTime",
      employmentType: ["contract"],
      workLocation: "remote",
      salaryRange: { period: "annual", range: "80000-99999" },
      sort: "M",
      cursor: "cursor",
      maxPages: 2,
    }));
    expect(result).toMatchObject({
      content: [{ type: "text", text: "Found 1 jobs. More results are available." }],
      structuredContent: { jobs: [{ jobId: "2" }], nextCursor: "next" },
    });
  });

  it("returns sanitized MCP errors instead of throwing", async () => {
    const scraper = {
      searchJobs: jest.fn(),
      getJob: jest.fn().mockRejectedValue(new Error("HTTP 503;jsessionid=secret cookie=private")),
    };
    const server = { registerTool: jest.fn() };
    registerTools(server, { scraper });
    const registration = server.registerTool.mock.calls.find(([name]) => name === "get_job");

    const result = await registration[2](getJobInputSchema.parse({ jobId: "1" }));
    expect(result.isError).toBe(true);
    expect(result.content[0].text).toContain("HTTP 503");
    expect(result.content[0].text).not.toContain("secret");
    expect(result.content[0].text).not.toContain("private");
    expect(result._meta.error).toMatchObject({
      code: "SCRAPER_ERROR",
      status: null,
      retryable: false,
      recommendation: null,
    });
  });

  it("rejects invalid arguments and arbitrary URLs", () => {
    expect(searchJobsInputSchema.safeParse({ limit: 999 }).success).toBe(false);
    expect(searchJobsInputSchema.safeParse({ lmia: ["expired"] }).success).toBe(false);
    expect(searchJobsInputSchema.safeParse({ salaryRange: { period: "hourly", range: "100000+" } }).success).toBe(false);
    expect(getJobInputSchema.safeParse({ jobId: "https://example.com" }).success).toBe(false);
  });
});
