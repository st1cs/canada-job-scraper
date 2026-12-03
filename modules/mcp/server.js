import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { JobScraper } from "../scraper/index.js";
import { registerTools } from "./tools.js";

export async function startMcpServer({
  scraper = new JobScraper(),
  logger = console,
  signal,
} = {}) {
  const server = new McpServer(
    { name: "canada-job-scraper", version: "2.0.0" },
    { maxToolInputElements: 1000 },
  );
  registerTools(server, { scraper, signal });
  const handle = serveStdio(() => server);
  let closed = false;

  const close = async () => {
    if (closed) return;
    closed = true;
    await handle.close();
  };
  logger.error("Canada Job Scraper stateless MCP server is ready on stdio");
  return { server, handle, close };
}
