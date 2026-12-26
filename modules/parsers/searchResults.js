import { load } from "cheerio";
import {
  JOB_BANK_ORIGIN,
  absoluteUrl,
  cleanText,
  extractJobId,
  extractProvince,
  inlineText,
  normalizeJobUrl,
  parsePublishedAt,
} from "./htmlUtils.js";
import { normalizeSalary } from "./salary.js";

export function parseSearchResults(html, { baseUrl = JOB_BANK_ORIGIN } = {}) {
  const $ = load(html);
  const jobs = [];

  $("article").each((_, article) => {
    const $article = $(article);
    const $resultLink = $article.find("a.resultJobItem").first();
    if (!$resultLink.length) return;

    const href = $resultLink.attr("href");
    const jobId = extractJobId($article.attr("id")) ?? extractJobId(href);
    if (!jobId) return;

    const resultUrl = absoluteUrl(href, baseUrl);
    const isExternal = resultUrl ? new URL(resultUrl).origin !== new URL(baseUrl).origin : false;
    const location = inlineText($article.find(".location").first())
      .replace(/^Location\s*/i, "")
      .trim();
    const date = inlineText($article.find(".date").first());
    const articleText = inlineText($article);
    const source = inlineText($article.find(".title .job-source .wb-inv").first()) || "Job Bank";
    const sourceText = inlineText($article.find(".source").first());
    const externalHref = isExternal
      ? resultUrl
      : absoluteUrl($article.find("a.external[href], a[rel~='external'][href]").first().attr("href"), baseUrl);
    const salary = inlineText($article.find(".salary").first()).replace(/^Salary\s*/i, "") || null;

    jobs.push({
      jobId,
      jobTitle: inlineText($article.find(".noctitle").first()) || null,
      business: inlineText($article.find(".business").first()) || null,
      salary,
      salaryNormalized: normalizeSalary(salary),
      location: location || null,
      province: extractProvince(location),
      jobUrl: normalizeJobUrl(href, jobId),
      externalUrl: externalHref,
      source,
      sourceJobId: sourceText.match(/Job number:\s*([^\s]+)/i)?.[1] ?? null,
      description: null,
      publishedAt: parsePublishedAt(date),
      date: date || null,
      directApply: /direct apply/i.test(articleText) || $article.find("[class*='direct-apply']").length > 0,
      remote: /\bremote\b/i.test(articleText),
      hybrid: /\bhybrid\b/i.test(articleText),
      isNew: $article.find(".new").length > 0,
      applicationOptions: [],
    });
  });

  return {
    jobs,
    hasMoreResults: $("#moreresultbutton").length > 0,
  };
}

export function parseMoreResults(html, options) {
  return parseSearchResults(html, options);
}

export function isSearchResponse(html) {
  const $ = load(html);
  const text = cleanText($("main").text() || $("body").text());
  return (
    $("article a.resultJobItem").length > 0 ||
    /no results|0 results|did not match any jobs|aucun résultat/i.test(text)
  );
}
