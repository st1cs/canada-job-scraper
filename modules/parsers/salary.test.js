import { describe, expect, it } from "@jest/globals";
import { normalizeSalary } from "./salary.js";

describe("salary normalization", () => {
  it("normalizes ranges without changing the source meaning", () => {
    expect(normalizeSalary("$30.00–$40.00 hourly")).toEqual({
      currency: "CAD",
      min: 30,
      max: 40,
      period: "hour",
    });
    expect(normalizeSalary("USD $80,000 to $90,000 annually")).toEqual({
      currency: "USD",
      min: 80000,
      max: 90000,
      period: "year",
    });
  });

  it("normalizes a single monthly value", () => {
    expect(normalizeSalary("$10,000 MONTH monthly")).toEqual({
      currency: "CAD",
      min: 10000,
      max: 10000,
      period: "month",
    });
  });

  it("returns null for ambiguous or missing salaries", () => {
    expect(normalizeSalary("Competitive salary")).toBeNull();
    expect(normalizeSalary("$30.00 + commission")).toBeNull();
    expect(normalizeSalary(null)).toBeNull();
  });
});
