import { describe, expect, it, jest } from "@jest/globals";
import { HttpClient } from "./httpClient.js";

function htmlResponse(body, { status = 200, headers, url } = {}) {
  const response = new Response(body, { status, headers });
  if (url) Object.defineProperty(response, "url", { value: url });
  return response;
}

describe("HttpClient", () => {
  it("keeps cookies and jsessionid across redirects", async () => {
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce(htmlResponse("", {
        status: 302,
        headers: { Location: "/next;jsessionid=abc123", "Set-Cookie": "JSESSIONID=abc123; Path=/" },
      }))
      .mockResolvedValueOnce(htmlResponse("ok"))
      .mockResolvedValue(htmlResponse("ok"));
    const client = new HttpClient({ fetchImpl, minIntervalMs: 0, retries: 0 });

    const { response } = await client.request("/start");
    expect(await response.text()).toBe("ok");
    expect(fetchImpl).toHaveBeenCalledTimes(2);
    expect(fetchImpl.mock.calls[1][0].pathname).toBe("/next;jsessionid=abc123");
    expect(fetchImpl.mock.calls[1][1].headers.get("Cookie")).toBe("JSESSIONID=abc123");

    await client.request("/jobsearch/job_search_loader.xhtml");
    expect(fetchImpl.mock.calls[2][0].pathname).toBe("/jobsearch/job_search_loader.xhtml;jsessionid=abc123");
    client.close();
  });

  it("retries safe requests but never retries POST", async () => {
    const getFetch = jest.fn().mockRejectedValueOnce(new TypeError("connection reset"))
      .mockResolvedValueOnce(htmlResponse("ok"));
    const getClient = new HttpClient({ fetchImpl: getFetch, minIntervalMs: 0, retries: 1, retryDelayMs: 0 });
    expect((await getClient.request("/jobs")).response.status).toBe(200);
    expect(getFetch).toHaveBeenCalledTimes(2);

    const postFetch = jest.fn().mockRejectedValue(new TypeError("connection reset"));
    const postClient = new HttpClient({ fetchImpl: postFetch, minIntervalMs: 0, retries: 3 });
    await expect(postClient.request("/jobs", { method: "POST", body: "x=1" })).rejects.toMatchObject({ code: "NETWORK_ERROR" });
    expect(postFetch).toHaveBeenCalledTimes(1);
  });

  it("parses JSON and reports an invalid endpoint contract", async () => {
    const fetchImpl = jest.fn()
      .mockResolvedValueOnce(htmlResponse(JSON.stringify({ response: { docs: [{ city_id: "22437" }] } })))
      .mockResolvedValueOnce(htmlResponse("not json"));
    const client = new HttpClient({ fetchImpl, minIntervalMs: 0, retries: 0 });

    const { data } = await client.getJson("/core/ta-cityprovsuggest_en/select");
    expect(data.response.docs[0].city_id).toBe("22437");
    expect(fetchImpl.mock.calls[0][1].headers.get("Accept")).toBe("application/json");
    await expect(client.getJson("/invalid")).rejects.toMatchObject({
      code: "UNEXPECTED_RESPONSE",
      retryable: false,
      recommendation: expect.any(String),
    });
  });

  it("turns HTTP failures and timeouts into controlled errors", async () => {
    const notFound = new HttpClient({ fetchImpl: jest.fn().mockResolvedValue(htmlResponse("missing", { status: 404 })), minIntervalMs: 0 });
    await expect(notFound.request("/jobposting/1;jsessionid=private")).rejects.toThrow("HTTP 404");

    const abortingFetch = jest.fn((_, { signal }) => new Promise((_, reject) => {
      signal.addEventListener("abort", () => reject(signal.reason), { once: true });
    }));
    const timeout = new HttpClient({ fetchImpl: abortingFetch, minIntervalMs: 0, retries: 0, timeoutMs: 5 });
    await expect(timeout.request("/slow")).rejects.toMatchObject({ code: "REQUEST_ABORTED" });
  });
});
