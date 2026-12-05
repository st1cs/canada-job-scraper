import { createHash, timingSafeEqual } from "node:crypto";
import { createServer } from "node:http";
import { createMcpHandler } from "@modelcontextprotocol/server";
import {
  hostHeaderValidation,
  originValidation,
  toNodeHandler,
} from "@modelcontextprotocol/node";
import { publicErrorMessage } from "../scraper/errors.js";

const LOCALHOSTS = ["localhost", "127.0.0.1", "[::1]"];
const MAX_REQUEST_BODY_SIZE = 64 * 1024;

function parseList(value) {
  if (value === undefined) return undefined;
  const values = value.split(",").map((item) => item.trim()).filter(Boolean);
  return values.length ? values : undefined;
}

function sendJson(res, status, body, headers = {}) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", ...headers });
  res.end(JSON.stringify(body));
}

function tokenHash(token) {
  return createHash("sha256").update(token).digest();
}

function isAuthorized(authorization, expectedHash) {
  if (typeof authorization !== "string") return false;
  const match = /^Bearer ([^\s]+)$/i.exec(authorization);
  return Boolean(match) && timingSafeEqual(tokenHash(match[1]), expectedHash);
}

function parsePort(value) {
  const port = Number(value);
  if (value === "" || !Number.isInteger(port) || port < 0 || port > 65535) {
    throw new Error("MCP_HTTP_PORT must be an integer between 0 and 65535");
  }
  return port;
}

export async function startHttpServer({
  factory,
  logger = console,
  signal,
  host = process.env.MCP_HTTP_HOST ?? "127.0.0.1",
  port = process.env.MCP_HTTP_PORT ?? "3000",
  bearerToken = process.env.MCP_BEARER_TOKEN,
  allowedHosts = parseList(process.env.MCP_HTTP_ALLOWED_HOSTS) ?? LOCALHOSTS,
  allowedOrigins = parseList(process.env.MCP_HTTP_ALLOWED_ORIGINS) ?? LOCALHOSTS,
}) {
  if (typeof bearerToken !== "string" || Buffer.byteLength(bearerToken) < 32) {
    throw new Error("MCP_BEARER_TOKEN must contain at least 32 bytes when MCP_TRANSPORT=http");
  }

  const expectedHash = tokenHash(bearerToken);
  const reportError = (error) => logger.error(`MCP HTTP error: ${publicErrorMessage(error)}`);
  const handler = createMcpHandler(factory, {
    legacy: "stateless",
    maxRequestBodySize: MAX_REQUEST_BODY_SIZE,
    onerror: reportError,
  });
  const nodeHandler = toNodeHandler(handler, {
    maxRequestBodySize: MAX_REQUEST_BODY_SIZE,
    onerror: reportError,
  });
  const validateHost = hostHeaderValidation(allowedHosts);
  const validateOrigin = originValidation(allowedOrigins);

  const httpServer = createServer({ maxHeaderSize: 16 * 1024 }, async (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.setHeader("X-Content-Type-Options", "nosniff");
    try {
      if (!validateHost(req, res) || !validateOrigin(req, res)) return;
      if (new URL(req.url ?? "/", "http://localhost").pathname !== "/mcp") {
        sendJson(res, 404, { error: "Not found" });
        return;
      }
      if (!isAuthorized(req.headers.authorization, expectedHash)) {
        sendJson(res, 401, { error: "Unauthorized" }, { "WWW-Authenticate": "Bearer" });
        return;
      }
      await nodeHandler(req, res);
    } catch (error) {
      reportError(error);
      if (res.destroyed) return;
      if (res.headersSent) {
        res.destroy();
      } else {
        sendJson(res, 500, { error: "Internal server error" });
      }
    }
  });
  httpServer.headersTimeout = 10_000;
  httpServer.requestTimeout = 120_000;
  httpServer.keepAliveTimeout = 5_000;
  httpServer.maxConnections = 50;

  const listenPort = parsePort(port);
  await new Promise((resolve, reject) => {
    const onError = (error) => {
      httpServer.off("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      httpServer.off("error", onError);
      resolve();
    };
    httpServer.once("error", onError);
    httpServer.once("listening", onListening);
    httpServer.listen(listenPort, host);
  });
  httpServer.on("error", reportError);

  const address = httpServer.address();
  const actualPort = typeof address === "object" && address ? address.port : listenPort;
  const urlHost = host.includes(":") && !host.startsWith("[") ? `[${host}]` : host;
  const url = `http://${urlHost}:${actualPort}/mcp`;
  let closePromise;
  const close = () => {
    if (!closePromise) {
      closePromise = (async () => {
        signal?.removeEventListener("abort", onAbort);
        await handler.close();
        await new Promise((resolve, reject) => {
          httpServer.close((error) => error ? reject(error) : resolve());
        });
      })();
    }
    return closePromise;
  };
  const onAbort = () => void close().catch(reportError);
  signal?.addEventListener("abort", onAbort, { once: true });

  logger.error(`Canada Job Scraper stateless MCP server is ready on ${url}`);
  return { handle: httpServer, url, close };
}
