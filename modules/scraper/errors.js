export class ScraperError extends Error {
  constructor(message, { code = "SCRAPER_ERROR", cause, status } = {}) {
    super(message, { cause });
    this.name = "ScraperError";
    this.code = code;
    this.status = status;
  }
}

export function isAbortError(error) {
  return error?.name === "AbortError" || error?.name === "TimeoutError";
}

export function publicErrorMessage(error) {
  const message = error instanceof Error ? error.message : String(error);
  return message
    .replace(/;jsessionid=[A-Za-z0-9._-]+/gi, ";jsessionid=[redacted]")
    .replace(/(cookie\s*[:=]\s*)[^\s]+/gi, "$1[redacted]");
}
