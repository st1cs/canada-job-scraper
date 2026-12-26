import { describe, expect, it } from "@jest/globals";
import { parseMoreResults, parseSearchResults } from "./searchResults.js";

const html = `
  <main>
    <article id="article-123">
      <a class="resultJobItem" href="/jobsearch/jobposting/123;jsessionid=secret?source=searchresults">
        <h3 class="title"><span class="new">New</span><span class="noctitle"> Software developer </span></h3>
        <ul><li class="date">December 01, 2026</li><li class="business">Example Inc.</li>
        <li class="location"><span class="wb-inv">Location</span> Toronto (ON)</li>
        <li class="salary">Salary $50.00 hourly</li><li class="source">Job number: 987</li></ul>
      </a>
      <span>Remote and hybrid Direct Apply</span>
    </article>
    <article id="article-124">
      <a class="resultJobItem" href="https://jobs.example.com/posting/124">
        <h3 class="title"><span class="job-source"><span class="wb-inv">Example Jobs</span></span><span class="noctitle">Designer</span></h3>
        <ul><li class="business">Other Inc.</li><li class="location">Montréal (QC)</li></ul>
      </a>
    </article>
    <button id="moreresultbutton">Show more results</button>
  </main>`;

describe("search result parser", () => {
  it("extracts canonical ids, optional fields, source and attributes", () => {
    const result = parseSearchResults(html);

    expect(result.hasMoreResults).toBe(true);
    expect(result.jobs).toHaveLength(2);
    expect(result.jobs[0]).toMatchObject({
      jobId: "123",
      jobTitle: "Software developer",
      business: "Example Inc.",
      salary: "$50.00 hourly",
      salaryNormalized: { currency: "CAD", min: 50, max: 50, period: "hour" },
      location: "Toronto (ON)",
      province: "ON",
      jobUrl: "https://www.jobbank.gc.ca/jobsearch/jobposting/123",
      publishedAt: "2026-12-01",
      source: "Job Bank",
      sourceJobId: "987",
      directApply: true,
      remote: true,
      hybrid: true,
      isNew: true,
      applicationOptions: [],
    });
    expect(result.jobs[0].jobUrl).not.toContain("jsessionid");
    expect(result.jobs[1]).toMatchObject({
      jobId: "124",
      salary: null,
      province: "QC",
      source: "Example Jobs",
      externalUrl: "https://jobs.example.com/posting/124",
    });
  });

  it("uses the same parser for additional results", () => {
    expect(parseMoreResults(html)).toEqual(parseSearchResults(html));
  });
});
