import { writeFile } from "node:fs/promises";

function csvCell(value) {
  const text = typeof value === "string" ? value : JSON.stringify(value ?? "");
  return `"${text.replace(/"/g, '""')}"`;
}

export async function saveCSV(jobs, outputPath = "jobs.csv") {
  const columns = ["jobId", "jobTitle", "business", "salary", "location", "jobUrl", "source", "publishedAt", "applicationOptions"];
  const rows = jobs.map((job) => columns.map((column) => csvCell(job[column])).join(","));
  await writeFile(outputPath, `${columns.join(",")}\n${rows.join("\n")}${rows.length ? "\n" : ""}`);
  return outputPath;
}
