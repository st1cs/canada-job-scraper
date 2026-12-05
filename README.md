# Canada Job Scraper

Stateless Node.js MCP server for anonymous searches on the [Government of Canada Job Bank](https://www.jobbank.gc.ca/). It uses HTTP and Cheerio by default and Playwright with Chromium as a fallback.

The server exposes only two read-only tools: `search_jobs` and `get_job`. It has no database, login, saved-job statuses, email delivery or automatic job applications.

This is an unofficial project and is not affiliated with or endorsed by the Government of Canada. Job Bank pages and internal endpoints may change without notice. Users are responsible for complying with Job Bank terms and keeping request rates reasonable.

## Requirements

- Node.js 20.18.1 or newer
- npm
- Chromium for `browser` mode and HTTP fallback, installed by `@playwright/browser-chromium`

## Install from npm

```sh
npm install -g canada-job-scraper
```

To install only the JavaScript dependencies when Chromium is managed separately or only HTTP mode is needed:

```sh
PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm install -g canada-job-scraper
```

For local development from a source checkout, use `npm install` instead. No Job Bank account, SMTP settings or other Job Bank credentials are required. Stdio needs no application secret; the HTTP transport requires a bearer token.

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

The default MCP transport is stdio. stdout is reserved for MCP JSON-RPC; diagnostics go to stderr. No network port is opened. Normally an MCP client starts this command automatically instead of the user running it in a terminal.

Available scraper modes after global installation:

```sh
SCRAPER_MODE=http canada-job-scraper
SCRAPER_MODE=browser canada-job-scraper
SCRAPER_MODE=auto canada-job-scraper
```

- `http`: use Node.js `fetch` only.
- `browser`: force Playwright for the complete operation.
- `auto`: try HTTP first and restart the operation in Chromium after a network error or unexpected response. This is the default.

### Streamable HTTP transport

Set `MCP_TRANSPORT=http` to expose the same two tools at `http://127.0.0.1:3000/mcp`. A random bearer token of at least 32 bytes is mandatory:

```sh
openssl rand -hex 32
```

Supply the generated value through a secret manager or protected service environment, not in source control or a client URL:

```sh
MCP_TRANSPORT=http \
MCP_BEARER_TOKEN='replace-with-the-generated-token' \
npm start
```

Clients must send `Authorization: Bearer <token>`. The endpoint is stateless and supports JSON responses and SSE. The server limits request bodies to 64 KiB, validates `Host` and `Origin`, applies HTTP timeouts and closes active MCP handlers during shutdown.

The default listener is loopback-only. For remote access, prefer an SSH tunnel:

```sh
ssh -N -L 3000:127.0.0.1:3000 user@vps
```

If a public endpoint is necessary, keep the application on `127.0.0.1` and put it behind an HTTPS reverse proxy. Set `MCP_HTTP_ALLOWED_HOSTS` to the public hostname, preserve the `Authorization` header, disable proxy buffering for SSE, and add connection/rate limits and an IP allowlist where possible. Do not log authorization headers. The application does not terminate TLS itself.

The bearer token is suitable for a private single-user deployment. There is no OAuth flow, per-user identity or per-tool authorization. Rotate the token by changing the environment value and restarting the service.

## MCP tools

### `search_jobs`

Runs a fresh Job Bank search. It does not save results or fetch application options for every result.

Arguments:

- `query`: optional search text;
- `province`: optional two-letter province code such as `ON`;
- `location` and `locationParam`: optional location text and its Job Bank autocomplete identifier;
- `lmia`: optional array containing `requested` (LMIA requested) and/or `approved` (approved LMIA);
- `sort`: `D` for date or `M` for relevance, default `D`;
- `limit`: 1–50 results, default 25;
- `cursor`: opaque cursor returned by a previous call.

The result includes job summaries, `collectedAt` and `nextCursor`.

In `auto` or `browser` mode, a location without `locationParam` is resolved through Job Bank autocomplete. HTTP-only mode requires both values together. A province filter does not require autocomplete.

### `get_job`

Fetches a public posting by numeric `jobId`; arbitrary URLs are not accepted.

- `jobId`: digits only;
- `includeApplicationOptions`: default `false`.

When `includeApplicationOptions` is `true`, the server separately retrieves available ways to apply: employer email, external URL, phone or Direct Apply. It never submits an application. The destination site may require the user to sign in before actually applying.

## State and agent scheduling

The application stores nothing between calls. There is no SQLite database, `DB_PATH`, volume, synchronization command or saved/applied status.

An AI agent can use results visible in the current chat to compare and discuss jobs. Chat history is not durable storage: a new chat or scheduled run may not contain earlier results, and repeated jobs across sessions are expected.

If the agent platform supports scheduled tasks, its scheduler can invoke the agent with a prompt and the agent can call `search_jobs` directly. This application does not need its own scheduler or synchronization tool.

## Client configuration

Example command configuration after global installation:

```json
{
  "command": "canada-job-scraper",
  "args": [],
  "env": {
    "SCRAPER_MODE": "auto"
  }
}
```

If a graphical MCP client does not inherit the terminal's `PATH`, run `command -v canada-job-scraper` and use the resulting absolute path as `command`.

For a source checkout, use this configuration instead:

```json
{
  "command": "node",
  "args": ["/absolute/path/CanadaJobScraper/index.js"],
  "env": {
    "SCRAPER_MODE": "auto"
  }
}
```

`SIGTERM` and `SIGINT` close the MCP transport and abort in-flight operations. Browser pages, contexts and browser instances are closed after success and failure.

## Configuration

| Variable | Default | Purpose |
|---|---|---|
| `SCRAPER_MODE` | `auto` | Job Bank loader: `http`, `browser`, or `auto` |
| `SCRAPER_ARTIFACTS_PATH` | `artifacts` | Browser error screenshots, HTML and traces |
| `MCP_TRANSPORT` | `stdio` | MCP transport: `stdio` or `http` |
| `MCP_BEARER_TOKEN` | none | Required bearer token for HTTP; at least 32 bytes |
| `MCP_HTTP_HOST` | `127.0.0.1` | HTTP listen address |
| `MCP_HTTP_PORT` | `3000` | HTTP listen port |
| `MCP_HTTP_ALLOWED_HOSTS` | localhost addresses | Comma-separated allowed `Host` hostnames, without ports |
| `MCP_HTTP_ALLOWED_ORIGINS` | localhost addresses | Comma-separated allowed `Origin` hostnames, without schemes or ports |

HTTP sessions keep anonymous cookies and `jsessionid` only in memory for one operation. Browser fallback repeats the operation from the beginning instead of trying to reuse the HTTP session.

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

The Jest suite covers parsers, HTTP mocks, pagination, fallback selection, browser cleanup, the two stateless MCP handlers, and Streamable HTTP discovery, calls, authentication, request validation and shutdown.

A small real HTTP search can be run after installation without writing a database:

```sh
node --input-type=module -e 'import { searchJobs } from "./modules/scraper/index.js"; const result = await searchJobs({ mode: "http", query: "developer", limit: 5, maxPages: 1 }); console.log(JSON.stringify(result, null, 2));'
```

Force the same check through Chromium with:

```sh
node --input-type=module -e 'import { searchJobs } from "./modules/scraper/index.js"; const result = await searchJobs({ mode: "browser", query: "developer", limit: 5, maxPages: 1 }); console.log(JSON.stringify(result, null, 2));'
```
