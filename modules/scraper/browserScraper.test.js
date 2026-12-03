import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { getJobBrowser, searchJobsBrowser } from "./browserScraper.js";

const temporaryDirectories = [];
afterEach(async () => {
  await Promise.all(temporaryDirectories.splice(0).map((path) => rm(path, { recursive: true, force: true })));
});

function browserFixture({ html, error }) {
  const button = { count: jest.fn().mockResolvedValue(0), click: jest.fn() };
  const applyButton = { count: jest.fn().mockResolvedValue(0), click: jest.fn() };
  const page = {
    goto: error ? jest.fn().mockRejectedValue(error) : jest.fn().mockResolvedValue(),
    content: jest.fn().mockResolvedValue(html),
    setDefaultTimeout: jest.fn(),
    locator: jest.fn((selector) => selector === "#applynowbutton" ? applyButton : button),
    screenshot: jest.fn().mockResolvedValue(),
    waitForFunction: jest.fn(),
  };
  const context = {
    newPage: jest.fn().mockResolvedValue(page),
    route: jest.fn(),
    tracing: { start: jest.fn(), stop: jest.fn() },
    close: jest.fn(),
  };
  const browser = {
    newContext: jest.fn().mockResolvedValue(context),
    close: jest.fn().mockResolvedValue(),
  };
  const playwright = { chromium: { launch: jest.fn().mockResolvedValue(browser) } };
  return { playwright, browser, context, page };
}

describe("Playwright scraper", () => {
  it("passes browser HTML to the shared parser and closes every resource", async () => {
    const fixture = browserFixture({
      html: `<main><article id="article-1"><a class="resultJobItem" href="/jobsearch/jobposting/1"><span class="noctitle">Developer</span></a></article></main>`,
    });

    const result = await searchJobsBrowser({ playwright: fixture.playwright, minIntervalMs: 0 });
    expect(result.jobs[0]).toMatchObject({ jobId: "1", jobTitle: "Developer" });
    expect(fixture.context.close).toHaveBeenCalled();
    expect(fixture.browser.close).toHaveBeenCalled();
    expect(fixture.context.tracing.stop).toHaveBeenCalled();
  });

  it("saves diagnostics and closes the browser after an error", async () => {
    const directory = await mkdtemp(join(tmpdir(), "job-scraper-browser-"));
    temporaryDirectories.push(directory);
    const fixture = browserFixture({ html: "<html></html>", error: new Error("Navigation failed") });

    await expect(searchJobsBrowser({ playwright: fixture.playwright, artifactsPath: directory }))
      .rejects.toThrow("Navigation failed");
    expect(fixture.page.screenshot).toHaveBeenCalled();
    expect(fixture.context.tracing.stop).toHaveBeenCalledWith({ path: expect.stringContaining(".trace.zip") });
    expect(fixture.browser.close).toHaveBeenCalled();
  });

  it("opens application options only when requested", async () => {
    const fixture = browserFixture({
      html: `<main><section class="job-posting-content"><span property="description">Description</span><button id="applynowbutton"></button></section></main>`,
    });

    const job = await getJobBrowser("1", { playwright: fixture.playwright, minIntervalMs: 0 });
    expect(job.description).toBe("Description");
    expect(job.applicationOptions).toEqual([]);
    expect(fixture.browser.close).toHaveBeenCalled();
  });
});
