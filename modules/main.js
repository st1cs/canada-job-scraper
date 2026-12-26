import { JobScraper } from "./scraper/index.js";
import { saveCSV } from "./main/saveCSV.js";

export async function main({
  query = "",
  province,
  location,
  locationParam,
  lmia,
  datePosted,
  hoursOfWork,
  employmentType,
  workLocation,
  salaryRange,
  maxPages = 4,
  limit = 100,
  saveToCSV: writeCsv = false,
  csvPath = "jobs.csv",
} = {}) {
  const scraper = new JobScraper();
  const result = await scraper.searchJobs({
    query,
    province,
    location,
    locationParam,
    lmia,
    datePosted,
    hoursOfWork,
    employmentType,
    workLocation,
    salaryRange,
    maxPages,
    limit,
  });
  if (writeCsv) await saveCSV(result.jobs, csvPath);
  return result.jobs;
}
