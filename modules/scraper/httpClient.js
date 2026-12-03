import { setTimeout as delay } from "node:timers/promises";
import { JOB_BANK_ORIGIN } from "../parsers/htmlUtils.js";
import { ScraperError, isAbortError } from "./errors.js";

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);
const SAFE_METHODS = new Set(["GET", "HEAD"]);

function sessionSuffix(value) {
  return String(value ?? "").match(/;jsessionid=[A-Za-z0-9._-]+/i)?.[0] ?? null;
}

function displayUrl(url) {
  return `${url.origin}${url.pathname.replace(/;jsessionid=[A-Za-z0-9._-]+/gi, "")}`;
}

export class HttpClient {
  constructor({
    baseUrl = JOB_BANK_ORIGIN,
    fetchImpl = fetch,
    userAgent = "CanadaJobScraper/2.0 (+https://www.jobbank.gc.ca/)",
    timeoutMs = 15_000,
    minIntervalMs = 1_000,
    retries = 2,
    retryDelayMs = 500,
    maxRedirects = 5,
  } = {}) {
    this.baseUrl = new URL(baseUrl);
    this.fetchImpl = fetchImpl;
    this.userAgent = userAgent;
    this.timeoutMs = timeoutMs;
    this.minIntervalMs = minIntervalMs;
    this.retries = retries;
    this.retryDelayMs = retryDelayMs;
    this.maxRedirects = maxRedirects;
    this.cookies = new Map();
    this.session = null;
    this.nextRequestAt = 0;
    this.closed = false;
  }

  learnSession(value) {
    this.session = sessionSuffix(value) ?? this.session;
  }

  prepareUrl(value) {
    const url = new URL(value, this.baseUrl);
    this.learnSession(url.toString());
    if (this.session && url.origin === this.baseUrl.origin && !sessionSuffix(url.toString())) {
      url.pathname += this.session;
    }
    return url;
  }

  storeCookies(response) {
    const values = response.headers.getSetCookie?.() ?? [];
    for (const value of values) {
      const [pair] = value.split(";");
      const separator = pair.indexOf("=");
      if (separator > 0) this.cookies.set(pair.slice(0, separator).trim(), pair.slice(separator + 1).trim());
    }
  }

  cookieHeader(url) {
    if (url.origin !== this.baseUrl.origin) return null;
    return [...this.cookies].map(([name, value]) => `${name}=${value}`).join("; ") || null;
  }

  async waitForRateLimit(signal) {
    const now = Date.now();
    const waitMs = Math.max(0, this.nextRequestAt - now);
    this.nextRequestAt = Math.max(now, this.nextRequestAt) + this.minIntervalMs;
    if (waitMs > 0) await delay(waitMs, undefined, { signal });
  }

  async fetchWithRedirects(url, options, signal) {
    let currentUrl = url;
    let method = options.method;
    let body = options.body;

    for (let redirectCount = 0; redirectCount <= this.maxRedirects; redirectCount += 1) {
      await this.waitForRateLimit(signal);
      const headers = new Headers(options.headers);
      headers.set("User-Agent", this.userAgent);
      headers.set("Accept", headers.get("Accept") ?? "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8");
      const cookie = this.cookieHeader(currentUrl);
      if (cookie) headers.set("Cookie", cookie);
      else headers.delete("Cookie");

      let response;
      try {
        response = await this.fetchImpl(currentUrl, {
          method,
          headers,
          body,
          redirect: "manual",
          signal,
        });
      } catch (error) {
        if (isAbortError(error)) {
          throw new ScraperError("Job Bank request timed out or was aborted", { code: "REQUEST_ABORTED", cause: error });
        }
        throw new ScraperError("Could not connect to Job Bank", { code: "NETWORK_ERROR", cause: error });
      }

      this.storeCookies(response);
      this.learnSession(response.url || currentUrl);
      if (!REDIRECT_STATUSES.has(response.status)) return { response, finalUrl: new URL(response.url || currentUrl) };

      const location = response.headers.get("location");
      if (!location) return { response, finalUrl: currentUrl };
      if (redirectCount === this.maxRedirects) {
        throw new ScraperError("Too many redirects from Job Bank", { code: "TOO_MANY_REDIRECTS" });
      }
      await response.body?.cancel();
      currentUrl = new URL(location, currentUrl);
      this.learnSession(currentUrl);
      if (response.status === 303 || ((response.status === 301 || response.status === 302) && method === "POST")) {
        method = "GET";
        body = undefined;
      }
    }

    throw new ScraperError("Too many redirects from Job Bank", { code: "TOO_MANY_REDIRECTS" });
  }

  async request(value, { method = "GET", headers, body, signal } = {}) {
    if (this.closed) throw new ScraperError("HTTP session is closed", { code: "SESSION_CLOSED" });
    method = method.toUpperCase();
    const url = this.prepareUrl(value);
    const attempts = SAFE_METHODS.has(method) ? this.retries + 1 : 1;
    let lastError;

    for (let attempt = 0; attempt < attempts; attempt += 1) {
      const timeout = AbortSignal.timeout(this.timeoutMs);
      const combinedSignal = signal ? AbortSignal.any([signal, timeout]) : timeout;
      try {
        const { response, finalUrl } = await this.fetchWithRedirects(url, { method, headers, body }, combinedSignal);
        if (response.ok) return { response, finalUrl };
        const retryable = response.status === 429 || response.status >= 500;
        await response.body?.cancel();
        lastError = new ScraperError(`Job Bank returned HTTP ${response.status} for ${displayUrl(finalUrl)}`, {
          code: "HTTP_ERROR",
          status: response.status,
        });
        if (!retryable || attempt === attempts - 1) throw lastError;
      } catch (error) {
        lastError = error;
        const retryable = error?.code === "NETWORK_ERROR" || error?.code === "REQUEST_ABORTED" && !signal?.aborted;
        if (!retryable || attempt === attempts - 1) throw error;
      }
      await delay(this.retryDelayMs * (attempt + 1), undefined, { signal });
    }

    throw lastError;
  }

  async getHtml(value, options) {
    const { response, finalUrl } = await this.request(value, options);
    return { html: await response.text(), finalUrl };
  }

  async postForm(value, body, { signal } = {}) {
    const { response, finalUrl } = await this.request(value, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded; charset=UTF-8",
        "Faces-Request": "partial/ajax",
        "X-Requested-With": "XMLHttpRequest",
        Accept: "application/xml, text/xml, */*; q=0.01",
      },
      body: body.toString(),
      signal,
    });
    return { html: await response.text(), finalUrl };
  }

  close() {
    this.cookies.clear();
    this.session = null;
    this.closed = true;
  }
}
