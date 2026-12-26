import { describe, expect, it } from "@jest/globals";
import { buildApplicationRequestBody, parseApplicationForm, parseJobDetails } from "./jobDetails.js";

const html = `<main>
  <h1 class="title"><span property="title">Software developer</span></h1>
  <p class="date-business"><span property="datePosted">Posted on December 01, 2026</span>
    <span class="business"><span property="name">Example Inc.</span></span></p>
  <span class="location">Toronto (ON)</span><span class="salary">Salary $100,000 annually</span>
  <span property="description">&lt;p&gt;Build useful software.&lt;/p&gt;&lt;p&gt;Second paragraph.&lt;/p&gt;</span>
  <h2>Requirements</h2><p>Three years of experience</p><h2>Work conditions</h2><p>Hybrid work</p>
  <p property="validThrough">2026-12-31</p>
  <div id="applynow"><a id="externalJobLink" href="https://example.com/apply">Apply on Example</a></div>
  <button id="applynowbutton">Show how to apply</button>
  <form id="seekeractivity" action="/jobsearch/pers/jobposting.xhtml;jsessionid=private">
    <input type="hidden" name="seekeractivity:jobid" value="123" />
    <input type="hidden" name="seekeractivity_SUBMIT" value="1" />
    <input type="hidden" name="jakarta.faces.ViewState" value="stateless" />
  </form>
</main>`;

describe("job details parser", () => {
  it("extracts full details without depending on a network loader", () => {
    const job = parseJobDetails(html, { jobId: "123" });
    expect(job).toMatchObject({
      jobId: "123",
      jobTitle: "Software developer",
      business: "Example Inc.",
      salary: "$100,000 annually",
      salaryNormalized: { currency: "CAD", min: 100000, max: 100000, period: "year" },
      location: "Toronto (ON)",
      province: "ON",
      publishedAt: "2026-12-01",
      validUntil: "2026-12-31",
      externalUrl: "https://example.com/apply",
      hybrid: true,
    });
    expect(job.description).toBe("Build useful software.\nSecond paragraph.");
    expect(job.requirements).toContain("Three years of experience");
    expect(job.conditions).toContain("Hybrid work");
  });

  it("reads schema.org location and salary from external postings", () => {
    const external = `<main><section class="job-posting-content">
      <span property="joblocation" typeof="Place"><span property="addressLocality">Toronto</span>, <span property="addressRegion">ON</span></span>
      <span property="baseSalary"><span property="currency">$</span><span property="minValue">10,000</span><span property="unitText">MONTH</span> monthly</span>
      <span property="description">External description</span>
    </section></main>`;
    expect(parseJobDetails(external, { jobId: "123" })).toMatchObject({
      location: "Toronto (ON)",
      province: "ON",
      salary: "$10,000 MONTH monthly",
      salaryNormalized: { currency: "CAD", min: 10000, max: 10000, period: "month" },
      description: "External description",
    });
  });

  it("builds the JSF request only from the public application form", () => {
    const form = parseApplicationForm(html);
    expect(form).toMatchObject({
      jobId: "123",
      jobIdField: "seekeractivity:jobid",
      viewState: "stateless",
    });
    const body = buildApplicationRequestBody(form);
    expect(body.get("jakarta.faces.partial.ajax")).toBe("true");
    expect(body.get("jakarta.faces.partial.execute")).toBe("seekeractivity:jobid");
    expect(body.get("jakarta.faces.partial.render")).toBe("applynow markappliedgroup");
    expect(body.get("action")).toBe("applynowbutton");
  });
});
