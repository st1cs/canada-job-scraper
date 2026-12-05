import { spawn } from "node:child_process";
import { mkdtemp, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "@jest/globals";

describe("package entry point", () => {
  it("starts through a symlinked npm executable", async () => {
    const directory = await mkdtemp(join(tmpdir(), "job-scraper-entrypoint-"));
    const executable = join(directory, "canada-job-scraper");
    await symlink(fileURLToPath(new URL("./index.js", import.meta.url)), executable);
    const child = spawn(process.execPath, [executable], {
      env: { ...process.env, MCP_TRANSPORT: "stdio", SCRAPER_MODE: "http" },
      stdio: ["ignore", "pipe", "pipe"],
    });
    const exited = new Promise((resolve) => child.once("exit", resolve));
    let stderr = "";
    child.stderr.on("data", (chunk) => { stderr += chunk; });

    try {
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => reject(new Error(`Entry point startup timeout: ${stderr}`)), 5000);
        const onData = () => {
          if (!stderr.includes("ready on stdio")) return;
          clearTimeout(timer);
          resolve();
        };
        child.stderr.on("data", onData);
        exited.then((code) => {
          clearTimeout(timer);
          reject(new Error(`Entry point exited before startup (${code}): ${stderr}`));
        });
      });
      child.kill("SIGTERM");
      expect(await exited).toBe(0);
    } finally {
      if (child.exitCode === null && child.signalCode === null) {
        child.kill("SIGTERM");
        await exited;
      }
      await rm(directory, { recursive: true, force: true });
    }
  });
});
