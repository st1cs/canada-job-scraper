# Canada Job Scraper

Stateless Node.js MCP server for anonymous searches on the [Government of Canada Job Bank](https://www.jobbank.gc.ca/). It uses HTTP, JSON autocomplete, HTML parsing with Cheerio and Job Bank's JSF application-options request. No browser is required.

The server exposes only two read-only tools: `search_jobs` and `get_job`. It has no database, login, saved-job statuses, email delivery or automatic job applications.

This is an unofficial project and is not affiliated with or endorsed by the Government of Canada. Job Bank pages and internal endpoints may change without notice. Users are responsible for complying with Job Bank terms and keeping request rates reasonable.

## Requirements

- Node.js 20.18.1 or newer
- npm

## Install from npm

```sh
npm install -g canada-job-scraper
```

For local development from a source checkout, use `npm install` instead. No Job Bank account, SMTP settings, application secrets or other credentials are required.

## Run the MCP server

After global installation:

```sh
canada-job-scraper
```

From a source checkout:

```sh
npm start
# equivalent: node index.js
```

The server communicates over stdio. stdout is reserved for MCP JSON-RPC; diagnostics go to stderr. No network port is opened. Normally an MCP client starts this command automatically instead of the user running it in a terminal.

## MCP tools

### `search_jobs`

Runs a fresh Job Bank search. It does not save results or fetch application options for every result.

Arguments:

- `query`: optional search text;
- `province`: optional two-letter province code such as `ON`;
- `location`: optional city, province or postal code; resolved through Job Bank autocomplete;
- `locationParam`: optional explicit autocomplete identifier; when supplied with `location`, skips autocomplete;
- `lmia`: optional array containing `requested` and/or `approved`;
- `datePosted`: `last48h`, `last30d` or `older30d`;
- `hoursOfWork`: `fullTime` or `partTime`;
- `employmentType`: array containing `permanent`, `contract`, `seasonal` and/or `casual`;
- `workLocation`: `remote` or `hybrid`;
- `salaryRange`: a predefined Job Bank range, for example `{ "period": "hourly", "range": "30-39.99" }`;
- `sort`: `D` for date or `M` for relevance, default `D`;
- `limit`: 1–50 results, default 25;
- `cursor`: opaque cursor returned by a previous call.

Annual salary ranges are `20000-39999`, `40000-59999`, `60000-79999`, `80000-99999` and `100000+`. Hourly ranges are `0-19.99`, `20-29.99`, `30-39.99`, `40-49.99` and `50+`. These are Job Bank filters, not arbitrary numeric minimums.

When autocomplete is used with `province`, the first suggestion in that province is selected. An unknown location produces a `LOCATION_NOT_FOUND` error.

The result includes job summaries, `collectedAt` and `nextCursor`. Pass `nextCursor` as `cursor` with the same filters to continue the search.

Each job keeps the original `salary` string and adds `salaryNormalized` when the value is unambiguous:

```json
{
  "salary": "$30.00–$40.00 hourly",
  "salaryNormalized": {
    "currency": "CAD",
    "min": 30,
    "max": 40,
    "period": "hour"
  }
}
```

Supported periods are `hour`, `day`, `week`, `month` and `year`. Hourly pay is not converted to annual pay. `salaryNormalized` is `null` for missing or ambiguous salaries.

### `get_job`

Fetches a public posting by numeric `jobId`; arbitrary URLs are not accepted.

- `jobId`: digits only;
- `includeApplicationOptions`: default `false`.

When `includeApplicationOptions` is `true`, the server separately retrieves available ways to apply: employer email, external URL, phone or Direct Apply. It never submits an application. The destination site may require the user to sign in before actually applying.

### Errors

MCP errors include a sanitized message and structured diagnostics:

```json
{
  "error": {
    "code": "HTTP_ERROR",
    "message": "Job Bank returned HTTP 503 for https://www.jobbank.gc.ca/jobsearch/jobsearch",
    "status": 503,
    "retryable": true,
    "recommendation": "Retry later; if the problem persists, Job Bank may be unavailable or its web protocol may have changed"
  }
}
```

Session identifiers and cookies are redacted. Unexpected response formats indicate that an endpoint contract or HTML parser may need to be updated.

## HTTP endpoint contracts

The project uses undocumented website endpoints, not an official supported API:

| Operation | Request |
|---|---|
| Search | `GET /jobsearch/jobsearch` |
| Additional results | `GET /jobsearch/job_search_loader.xhtml` |
| Location autocomplete | `GET /core/ta-cityprovsuggest_en/select` |
| Job details | `GET /jobsearch/jobposting/{jobId}` |
| Application options | JSF AJAX POST to the job-posting URL |

Search parameters include `searchstring`, `fprov`, `locationstring`, `locationparam`, `fage`, `fper`, `fter`, `fskl`, `fwcl`, `fwhcl`, `sort` and `page`. Autocomplete returns JSON in `response.docs`; search and job details return HTML; application options return a JSF XML partial response containing HTML.

## State and agent scheduling

The application stores nothing between calls. There is no SQLite database, `DB_PATH`, volume, synchronization command or saved/applied status.

An AI agent can use results visible in the current chat to compare and discuss jobs. Chat history is not durable storage: a new chat or scheduled run may not contain earlier results, and repeated jobs across sessions are expected.

If the agent platform supports scheduled tasks, its scheduler can invoke the agent with a prompt and the agent can call `search_jobs` directly. This application does not need its own scheduler or synchronization tool.

## Client configuration

Example command configuration after global installation:

```json
{
  "command": "canada-job-scraper",
  "args": []
}
```

If a graphical MCP client does not inherit the terminal's `PATH`, run `command -v canada-job-scraper` and use the resulting absolute path as `command`.

For a source checkout, use this configuration instead:

```json
{
  "command": "node",
  "args": ["/absolute/path/CanadaJobScraper/index.js"]
}
```

`SIGTERM` and `SIGINT` close the MCP transport and abort in-flight operations. HTTP sessions keep anonymous cookies and `jsessionid` only in memory for one operation.

## Publish to npm

Publishing requires an npm account with permission to use the package name. Review the package contents and test results before the first release:

```sh
npm test
npm pack --dry-run
npm login
npm publish --access public
```

For later releases, update the version with `npm version patch`, `npm version minor` or `npm version major`, then run `npm publish` again. An already published version cannot be overwritten.

## Tests

```sh
npm test
```

The Jest suite covers parsers, salary normalization, HTTP mocks, autocomplete, filter mapping, pagination, contract errors, the two stateless MCP handlers, and startup through a symlinked npm executable.

A small real HTTP search can be run after installation without writing a database:

```sh
node --input-type=module -e 'import { searchJobs } from "./modules/scraper/index.js"; const result = await searchJobs({ query: "developer", province: "ON", limit: 5, maxPages: 1 }); console.log(JSON.stringify(result, null, 2));'
```
