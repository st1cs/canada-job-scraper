import { McpServer } from "@modelcontextprotocol/server";
import { serveStdio } from "@modelcontextprotocol/server/stdio";
import { JobScraper } from "../scraper/index.js";
import { startHttpServer } from "./httpServer.js";
import { registerTools } from "./tools.js";

export async function startMcpServer({
  scraper = new JobScraper(),
  logger = console,
  signal,
  transport = process.env.MCP_TRANSPORT ?? "stdio",
  httpOptions = {},
} = {}) {
  const factory = () => {
    const server = new McpServer(
      { name: "canada-job-scraper", version: "2.0.0" },
      { maxToolInputElements: 1000 },
    );
    registerTools(server, { scraper, signal });
    return server;
  };

  if (transport === "http") {
    return startHttpServer({ ...httpOptions, factory, logger, signal });
  }
  if (transport !== "stdio") {
    throw new Error("MCP_TRANSPORT must be stdio or http");
  }

  const server = factory();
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
