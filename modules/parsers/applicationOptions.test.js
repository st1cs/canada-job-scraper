import { describe, expect, it } from "@jest/globals";
import {
  extractApplicationHtml,
  parseApplicationOptions,
  parseApplicationOptionsResponse,
} from "./applicationOptions.js";

describe("application options parser", () => {
  it("keeps email, external url, phone and direct apply options", () => {
    const html = `<div id="howtoapply">
      <a href="mailto:jobs@example.com?subject=Job">jobs@example.com</a>
      <a href="https://example.com/apply">Apply online</a>
      <a href="tel:+1-555-0100">Call</a>
      <div id="direct-apply-popup">Direct Apply</div>
    </div>`;

    expect(parseApplicationOptions(html)).toEqual([
      { type: "email", value: "jobs@example.com" },
      { type: "url", value: "https://example.com/apply" },
      { type: "phone", value: "+1-555-0100" },
      { type: "directApply" },
    ]);
  });

  it("does not require an email and ignores the share-job mail link", () => {
    const html = `<a href="mailto:?subject=Share">Share</a><div id="applynow"><a id="externalJobLink" href="https://example.com/job">External site</a></div>`;
    expect(parseApplicationOptions(html)).toEqual([{ type: "url", value: "https://example.com/job" }]);
    expect(parseApplicationOptions("<div id='applynow'>No contact provided</div>")).toEqual([]);
  });

  it("extracts applynow CDATA from a JSF response", () => {
    const xml = `<?xml version="1.0"?><partial-response><changes><update id="applynow"><![CDATA[<div id="howtoapply"><a href="mailto:jobs@example.com">Email</a></div>]]></update></changes></partial-response>`;
    expect(extractApplicationHtml(xml)).toContain("howtoapply");
    expect(parseApplicationOptionsResponse(xml)).toEqual([{ type: "email", value: "jobs@example.com" }]);
    expect(() => extractApplicationHtml("<partial-response/>"))
      .toThrow("unexpected JSF partial response");
  });
});
