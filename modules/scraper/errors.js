export class ScraperError extends Error {
  constructor(message, { code = "SCRAPER_ERROR", cause, status, retryable = false, recommendation = null } = {}) {
    super(message, { cause });
    this.name = "ScraperError";
    this.code = code;
    this.status = status;
    this.retryable = retryable;
    this.recommendation = recommendation;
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

export function publicErrorDetails(error) {
  return {
    code: error?.code ?? "SCRAPER_ERROR",
    message: publicErrorMessage(error),
    status: error?.status ?? null,
    retryable: error?.retryable ?? false,
    recommendation: error?.recommendation ?? null,
  };
}
