import * as z from "zod/v4";
import { publicErrorMessage } from "../scraper/errors.js";

const province = z.string().regex(/^[A-Za-z]{2}$/).optional();
const limit = z.number().int().min(1).max(50).default(25);
const cursor = z.string().max(2048).optional();

export const searchJobsInputSchema = z.object({
  query: z.string().max(200).optional(),
  province,
  location: z.string().max(200).optional(),
  locationParam: z.string().max(500).optional().describe("Job Bank autocomplete identifier for location"),
  lmia: z.array(z.enum(["requested", "approved"])).max(2).optional()
    .describe("LMIA filters: requested for LMIA requested, approved for approved LMIA; pass both to include either"),
  sort: z.enum(["D", "M"]).default("D"),
  limit,
  cursor,
});

export const getJobInputSchema = z.object({
  jobId: z.string().regex(/^\d+$/),
  includeApplicationOptions: z.boolean().default(false),
});

const applicationOptionSchema = z.object({
  type: z.enum(["email", "url", "directApply", "phone"]),
  value: z.string().optional(),
});

const jobSchema = z.object({
  jobId: z.string(),
  jobTitle: z.string().nullable().optional(),
  business: z.string().nullable().optional(),
  salary: z.string().nullable().optional(),
  location: z.string().nullable().optional(),
  province: z.string().nullable().optional(),
  jobUrl: z.string(),
  externalUrl: z.string().nullable().optional(),
  source: z.string().nullable().optional(),
  description: z.string().nullable().optional(),
  requirements: z.string().nullable().optional(),
  conditions: z.string().nullable().optional(),
  publishedAt: z.string().nullable().optional(),
  validUntil: z.string().nullable().optional(),
  applicationOptions: z.array(applicationOptionSchema),
  directApply: z.boolean().optional(),
  remote: z.boolean().optional(),
  hybrid: z.boolean().optional(),
}).loose();

const jobsOutputSchema = z.object({
  jobs: z.array(jobSchema),
  nextCursor: z.string().nullable(),
});

export const searchJobsOutputSchema = jobsOutputSchema.extend({ collectedAt: z.string() });
export const getJobOutputSchema = z.object({ job: jobSchema });

export function createToolHandlers({ scraper, signal }) {
  return {
    async searchJobs(args) {
      const result = await scraper.searchJobs({
        ...args,
        province: args.province?.toUpperCase(),
        maxPages: Math.ceil(args.limit / 25),
        signal,
      });
      return { jobs: result.jobs, nextCursor: result.nextCursor, collectedAt: new Date().toISOString() };
    },
    async getJob(args) {
      const job = await scraper.getJob(args.jobId, {
        includeApplicationOptions: args.includeApplicationOptions,
        signal,
      });
      return { job };
    },
  };
}

function textResult(output, text) {
  return { content: [{ type: "text", text }], structuredContent: output };
}

function errorResult(error) {
  return {
    content: [{ type: "text", text: `Job Bank tool failed: ${publicErrorMessage(error)}` }],
    isError: true,
  };
}

function register(server, name, config, handler, text) {
  server.registerTool(name, config, async (args) => {
    try {
      const output = await handler(args);
      return textResult(output, text(output));
    } catch (error) {
      return errorResult(error);
    }
  });
}

export function registerTools(server, context) {
  const handlers = createToolHandlers(context);
  register(server, "search_jobs", {
    title: "Search Job Bank",
    description: "Run a fresh anonymous Job Bank search without saving jobs or fetching application options",
    inputSchema: searchJobsInputSchema,
    outputSchema: searchJobsOutputSchema,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  }, handlers.searchJobs, (output) => `Found ${output.jobs.length} jobs.${output.nextCursor ? " More results are available." : ""}`);

  register(server, "get_job", {
    title: "Get Job Bank posting",
    description: "Get full public job details and optionally fetch ways to apply; never submits an application",
    inputSchema: getJobInputSchema,
    outputSchema: getJobOutputSchema,
    annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true },
  }, handlers.getJob, ({ job }) => `${job.jobTitle ?? "Job"} — ${job.business ?? "Unknown employer"} (${job.jobId})`);
}
