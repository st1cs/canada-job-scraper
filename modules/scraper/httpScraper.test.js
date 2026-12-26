import { describe, expect, it, jest } from "@jest/globals";
import { HttpScraper } from "./httpScraper.js";

function article(id, title = `Job ${id}`) {
  return `<article id="article-${id}"><a class="resultJobItem" href="/jobsearch/jobposting/${id}"><span class="noctitle">${title}</span><span class="business">Example</span><span class="location">Toronto (ON)</span></a></article>`;
}

function mockClient() {
  return {
    getHtml: jest.fn(),
    getJson: jest.fn(),
    postForm: jest.fn(),
    learnSession: jest.fn(),
    close: jest.fn(),
  };
}

describe("HttpScraper", () => {
  it("loads additional results and stops when there is no more button", async () => {
    const client = mockClient();
    client.getHtml.mockResolvedValueOnce({ html: `${article("1")}${article("2")}<button id="moreresultbutton"></button>` })
      .mockResolvedValueOnce({ html: article("3") });
    const scraper = new HttpScraper({ client });

    const result = await scraper.searchJobs({ limit: 3, maxPages: 2 });
    expect(result.jobs.map((job) => job.jobId)).toEqual(["1", "2", "3"]);
    expect(result.nextCursor).toBeNull();
    expect(result.pagesFetched).toBe(2);
    expect(client.getHtml.mock.calls[1][0]).toContain("job_search_loader.xhtml");
  });

  it("resumes from cursors without repeating jobs across pages", async () => {
    const client = mockClient();
    const firstPage = `${article("1")}${article("2")}<button id="moreresultbutton"></button>`;
    client.getHtml.mockResolvedValueOnce({ html: firstPage })
      .mockResolvedValueOnce({ html: firstPage })
      .mockResolvedValueOnce({ html: article("3") });
    const scraper = new HttpScraper({ client });

    const first = await scraper.searchJobs({ limit: 1 });
    const second = await scraper.searchJobs({ limit: 1, cursor: first.nextCursor });
    const third = await scraper.searchJobs({ limit: 1, cursor: second.nextCursor });

    expect(first.jobs.map((job) => job.jobId)).toEqual(["1"]);
    expect(second.jobs.map((job) => job.jobId)).toEqual(["2"]);
    expect(third.jobs.map((job) => job.jobId)).toEqual(["3"]);
    expect(third.nextCursor).toBeNull();
    expect(new URL(client.getHtml.mock.calls[2][0]).searchParams.get("page")).toBe("2");
  });

  it("returns a cursor without skipping items and stops on known jobs", async () => {
    const client = mockClient();
    client.getHtml.mockResolvedValue({ html: `${article("1")}${article("2")}<button id="moreresultbutton"></button>` });
    const scraper = new HttpScraper({ client });

    const page = await scraper.searchJobs({ limit: 1 });
    expect(page.jobs).toHaveLength(1);
    expect(page.nextCursor).toEqual(expect.any(String));

    const known = await scraper.searchJobs({ limit: 10, stopOnJobIds: ["1"] });
    expect(known.jobs).toEqual([]);
    expect(known.nextCursor).toBeNull();
    expect(client.getHtml).toHaveBeenCalledTimes(2);
  });

  it("resolves locations through Job Bank autocomplete before searching", async () => {
    const client = mockClient();
    client.getJson.mockResolvedValue({
      data: {
        response: {
          docs: [
            { docid: "C1", name: "Toronto", city_id: "1", province_cd: "BC" },
            { docid: "C22437", name: "Toronto", city_id: "22437", province_cd: "ON" },
          ],
        },
      },
    });
    client.getHtml.mockResolvedValue({ html: article("1") });
    const scraper = new HttpScraper({ client });

    await scraper.searchJobs({ location: "Toronto", province: "on", limit: 1 });
    const autocompleteUrl = client.getJson.mock.calls[0][0];
    const searchUrl = new URL(client.getHtml.mock.calls[0][0]);
    expect(autocompleteUrl.pathname).toBe("/core/ta-cityprovsuggest_en/select");
    expect(autocompleteUrl.searchParams.get("q")).toBe("Toronto");
    expect(searchUrl.searchParams.get("locationstring")).toBe("Toronto, ON");
    expect(searchUrl.searchParams.get("locationparam")).toBe("22437");
  });

  it("reports missing and malformed autocomplete responses", async () => {
    const client = mockClient();
    client.getJson.mockResolvedValueOnce({ data: { response: { docs: [] } } });
    const scraper = new HttpScraper({ client });
    await expect(scraper.searchJobs({ location: "Unknown" })).rejects.toMatchObject({
      code: "LOCATION_NOT_FOUND",
      retryable: false,
      recommendation: expect.any(String),
    });

    client.getJson.mockResolvedValueOnce({ data: { unexpected: true } });
    await expect(scraper.searchJobs({ location: "Toronto" })).rejects.toMatchObject({ code: "UNEXPECTED_RESPONSE" });
  });

  it("requests application options separately and merges external options", async () => {
    const client = mockClient();
    const details = `<main><section class="job-posting-content"><h1><span property="title">Developer</span></h1>
      <div id="applynow"><a href="https://example.com/apply">External</a></div><button id="applynowbutton"></button>
      <form id="seekeractivity" action="/jobsearch/pers/jobposting.xhtml"><input type="hidden" name="seekeractivity:jobid" value="1" />
      <input type="hidden" name="jakarta.faces.ViewState" value="stateless" /></form></section></main>`;
    client.getHtml.mockResolvedValue({ html: details, finalUrl: new URL("https://www.jobbank.gc.ca/jobsearch/jobposting/1") });
    client.postForm.mockResolvedValue({ html: `<partial-response><update id="applynow"><![CDATA[<div id="howtoapply"><a href="mailto:jobs@example.com">Email</a></div>]]></update></partial-response>` });
    const scraper = new HttpScraper({ client });

    const summary = await scraper.getJob("1");
    expect(summary.applicationOptions).toEqual([]);
    expect(client.postForm).not.toHaveBeenCalled();

    const full = await scraper.getJob("1", { includeApplicationOptions: true });
    expect(full.applicationOptions).toEqual([
      { type: "url", value: "https://example.com/apply" },
      { type: "email", value: "jobs@example.com" },
    ]);
    expect(client.postForm).toHaveBeenCalledTimes(1);
    expect(client.postForm.mock.calls[0][0]).toBe("https://www.jobbank.gc.ca/jobsearch/jobposting/1");
    expect(client.postForm.mock.calls[0][1].get("jakarta.faces.partial.ajax")).toBe("true");

    client.postForm.mockResolvedValueOnce({ html: "<partial-response>invalid</partial-response>" });
    await expect(scraper.getJob("1", { includeApplicationOptions: true })).rejects.toMatchObject({
      code: "UNEXPECTED_RESPONSE",
      recommendation: expect.any(String),
    });
  });

  it("rejects unexpected search and expired job responses", async () => {
    const client = mockClient();
    client.getHtml.mockResolvedValueOnce({ html: "<html><body>Access denied</body></html>" });
    const scraper = new HttpScraper({ client });
    await expect(scraper.searchJobs()).rejects.toMatchObject({ code: "UNEXPECTED_RESPONSE" });

    client.getHtml.mockResolvedValueOnce({ html: "<html>Not found</html>", finalUrl: new URL("https://www.jobbank.gc.ca/") });
    await expect(scraper.getJob("999")).rejects.toMatchObject({ code: "JOB_UNAVAILABLE" });
  });
});
