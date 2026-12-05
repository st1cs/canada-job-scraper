#!/usr/bin/env node

import { realpathSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { startMcpServer } from "./modules/mcp/server.js";
import { publicErrorMessage } from "./modules/scraper/errors.js";
import { JobScraper } from "./modules/scraper/index.js";

export async function runServer({ mode = process.env.SCRAPER_MODE ?? "auto", logger = console } = {}) {
  const controller = new AbortController();
  const app = await startMcpServer({
    scraper: new JobScraper({ mode, logger }),
    logger,
    signal: controller.signal,
  });
  const shutdown = async () => {
    controller.abort(new Error("Server shutdown requested"));
    await app.close();
  };
  process.once("SIGTERM", () => void shutdown());
  process.once("SIGINT", () => void shutdown());
  return app;
}

if (process.argv[1] && import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href) {
  runServer().catch((error) => {
    console.error(publicErrorMessage(error));
    process.exitCode = 1;
  });
}
