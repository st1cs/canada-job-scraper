import { describe, expect, it } from "@jest/globals";
import { buildSearchUrl } from "./searchUrl.js";
import { decodeSearchCursor, encodeCursor } from "./cursor.js";

describe("search URL and cursors", () => {
  it("builds a province-filtered date-sorted search", () => {
    const url = new URL(buildSearchUrl({ query: "software developer", province: "on", sort: "D", page: 2 }));
    expect(url.searchParams.get("searchstring")).toBe("software developer");
    expect(url.searchParams.get("fprov")).toBe("ON");
    expect(url.searchParams.get("sort")).toBe("D");
    expect(url.searchParams.get("page")).toBe("2");
  });

  it("builds repeated LMIA filters and rejects unsupported values", () => {
    const url = new URL(buildSearchUrl({ lmia: ["requested", "approved"] }));
    expect(url.searchParams.getAll("fskl")).toEqual(["101010", "101020"]);
    expect(buildSearchUrl({ lmia: [] })).not.toContain("fskl");
    expect(() => buildSearchUrl({ lmia: ["expired"] })).toThrow("Unsupported LMIA filter");
  });

  it("maps date, employment, work location and salary filters", () => {
    const url = new URL(buildSearchUrl({
      datePosted: "last48h",
      hoursOfWork: "fullTime",
      employmentType: ["permanent", "contract"],
      workLocation: "hybrid",
      salaryRange: { period: "hourly", range: "30-39.99" },
    }));
    expect(url.searchParams.get("fage")).toBe("2");
    expect(url.searchParams.get("fper")).toBe("F");
    expect(url.searchParams.getAll("fter")).toEqual(["P", "T"]);
    expect(url.searchParams.get("fskl")).toBe("100000");
    expect(url.searchParams.get("fwhcl")).toBe("C");

    const annual = new URL(buildSearchUrl({ salaryRange: { period: "annual", range: "100000+" } }));
    expect(annual.searchParams.get("fwcl")).toBe("A");
    expect(() => buildSearchUrl({ salaryRange: { period: "annual", range: "custom" } })).toThrow("Unsupported salary range");
  });

  it("requires the autocomplete location parameter", () => {
    expect(() => buildSearchUrl({ location: "Toronto" })).toThrow("locationParam");
    const url = new URL(buildSearchUrl({ location: "Toronto", locationParam: "123" }));
    expect(url.searchParams.get("locationstring")).toBe("Toronto");
    expect(url.searchParams.get("locationparam")).toBe("123");
  });

  it("round-trips cursors and rejects invalid values", () => {
    const cursor = encodeCursor({ page: 3, offset: 12 });
    expect(decodeSearchCursor(cursor)).toEqual({ page: 3, offset: 12 });
    expect(() => decodeSearchCursor("not-a-cursor")).toThrow("Invalid search cursor");
  });
});
