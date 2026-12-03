import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "@jest/globals";
import { saveCSV } from "./saveCSV.js";

test("saveCSV writes jobs with and without email", async () => {
  const directory = await mkdtemp(join(tmpdir(), "job-scraper-csv-"));
  const outputPath = join(directory, "jobs.csv");
  try {
    const jobs = [
      {
        jobId: "1",
        jobTitle: "Test, Job 1",
        business: "Test Business 1",
        salary: "$100,000",
        location: "Toronto (ON)",
        jobUrl: "https://example.com/1",
        source: "Job Bank",
        publishedAt: "2026-12-01",
        applicationOptions: [{ type: "email", value: "test1@example.com" }],
      },
      {
        jobId: "2",
        jobTitle: "Test Job 2",
        business: "Test Business 2",
        jobUrl: "https://example.com/2",
        applicationOptions: [],
      },
    ];

    await saveCSV(jobs, outputPath);
    const csv = await readFile(outputPath, "utf8");
    expect(csv).toContain('"Test, Job 1"');
    expect(csv).toContain('"test1@example.com"');
    expect(csv).toContain('"Test Job 2"');
    expect(csv.trim().split("\n")).toHaveLength(3);
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});
