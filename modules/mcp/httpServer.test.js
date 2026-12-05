import { request as httpRequest } from "node:http";
import { afterEach, describe, expect, it, jest } from "@jest/globals";
import { startMcpServer } from "./server.js";

const TOKEN = "test-token-with-at-least-32-bytes";
const logger = { error: jest.fn() };
const applications = [];

afterEach(async () => {
  await Promise.all(applications.splice(0).map((app) => app.close()));
});

async function start(httpOptions = {}) {
  const scraper = {
    searchJobs: jest.fn().mockResolvedValue({ jobs: [], nextCursor: null }),
    getJob: jest.fn(),
  };
  const app = await startMcpServer({
    transport: "http",
    scraper,
    logger,
    httpOptions: { host: "127.0.0.1", port: 0, bearerToken: TOKEN, ...httpOptions },
  });
  applications.push(app);
  return { app, scraper };
}

function request(app, { token = TOKEN, body, headers = {}, url = app.url } = {}) {
  return fetch(url, {
    method: "POST",
    headers: {
      Accept: "application/json, text/event-stream",
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...headers,
    },
    body: JSON.stringify(body ?? { jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }),
  });
}

async function mcpResponse(response) {
  const text = await response.text();
  const event = text.split(/\r?\n/).find((line) => line.startsWith("data:"));
  return JSON.parse(event ? event.slice(5).trim() : text);
}

function requestWithHost(app, host) {
  const url = new URL(app.url);
  return new Promise((resolve, reject) => {
    const req = httpRequest({
      hostname: url.hostname,
      port: url.port,
      path: url.pathname,
      method: "POST",
      headers: {
        Host: host,
        Authorization: `Bearer ${TOKEN}`,
        Accept: "application/json, text/event-stream",
        "Content-Type": "application/json",
      },
    }, (res) => {
      res.resume();
      res.on("end", () => resolve(res.statusCode));
    });
    req.on("error", reject);
    req.end(JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list", params: {} }));
  });
}

describe("Streamable HTTP MCP server", () => {
  it("serves initialization, tool discovery and tool calls", async () => {
    const { app, scraper } = await start();
    const initialized = await request(app, {
      body: {
        jsonrpc: "2.0",
        id: 1,
        method: "initialize",
        params: {
          protocolVersion: "2025-03-26",
          capabilities: {},
          clientInfo: { name: "test-client", version: "1.0.0" },
        },
      },
    });
    expect(initialized.status).toBe(200);
    expect((await mcpResponse(initialized)).result.serverInfo.name).toBe("canada-job-scraper");

    const tools = await mcpResponse(await request(app));
    expect(tools.result.tools.map((tool) => tool.name)).toEqual(["search_jobs", "get_job"]);

    const called = await mcpResponse(await request(app, {
      body: {
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "search_jobs", arguments: { query: "developer", province: "on", limit: 1 } },
      },
    }));
    expect(called.result.structuredContent.jobs).toEqual([]);
    expect(scraper.searchJobs).toHaveBeenCalledWith(expect.objectContaining({ province: "ON", maxPages: 1 }));
  });

  it("rejects missing and invalid bearer tokens without calling the scraper", async () => {
    const { app, scraper } = await start();
    const missing = await request(app, { token: null });
    expect(missing.status).toBe(401);
    expect(missing.headers.get("www-authenticate")).toBe("Bearer");
    expect((await request(app, { token: "wrong-token" })).status).toBe(401);
    expect(scraper.searchJobs).not.toHaveBeenCalled();
  });

  it("enforces host, origin, route and request-size boundaries", async () => {
    const { app } = await start();
    expect(await requestWithHost(app, "evil.example")).toBe(403);
    expect((await request(app, { headers: { Origin: "https://evil.example" } })).status).toBe(403);
    expect((await request(app, { url: `${app.url}/other` })).status).toBe(404);

    const oversized = await request(app, {
      body: { jsonrpc: "2.0", id: 1, method: "tools/list", params: {}, padding: "x".repeat(65 * 1024) },
    });
    expect(oversized.status).toBe(413);
  });

  it("requires secure HTTP configuration and rejects unknown transports", async () => {
    await expect(start({ bearerToken: "short" })).rejects.toThrow("MCP_BEARER_TOKEN");
    await expect(startMcpServer({ transport: "websocket" })).rejects.toThrow("MCP_TRANSPORT");
  });

  it("closes the listener and supports idempotent shutdown", async () => {
    const { app } = await start();
    await app.close();
    await app.close();
    await expect(request(app)).rejects.toThrow();
  });
});
