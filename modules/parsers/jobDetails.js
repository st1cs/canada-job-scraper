import { load } from "cheerio";
import {
  JOB_BANK_ORIGIN,
  absoluteUrl,
  canonicalJobUrl,
  cleanText,
  extractJobId,
  extractProvince,
  htmlToText,
  inlineText,
  parsePublishedAt,
} from "./htmlUtils.js";
import { parseApplicationOptions } from "./applicationOptions.js";
import { normalizeSalary } from "./salary.js";

function descriptionText($, $description) {
  if (!$description.length) return null;
  const html = $description.html() ?? "";
  const source = /&lt;[a-z!/]/i.test(html) ? $description.text() : html;
  return htmlToText(source) || null;
}

function extractSections($, pattern) {
  const sections = [];
  $("main h2, main h3, .job-posting-content h2, .job-posting-content h3").each((_, heading) => {
    const $heading = $(heading);
    const title = inlineText($heading);
    if (!pattern.test(title)) return;
    const content = [];
    $heading.nextUntil("h2, h3").each((__, element) => {
      const text = htmlToText($.html(element));
      if (text) content.push(text);
    });
    sections.push([title, ...content].join("\n"));
  });
  return sections.join("\n\n") || null;
}

export function parseJobDetails(html, { jobId: requestedJobId, baseUrl = JOB_BANK_ORIGIN } = {}) {
  const $ = load(html);
  const jobId = requestedJobId ??
    extractJobId($("link[rel='canonical']").attr("href")) ??
    extractJobId($("[data-jobid]").first().attr("data-jobid") ? `jobposting/${$("[data-jobid]").first().attr("data-jobid")}` : "");
  const $description = $("[property='description'], #job-description, .job-description").first();
  const locality = inlineText($("[property='addressLocality']").first());
  const region = inlineText($("[property='addressRegion']").first());
  const location = locality && region
    ? `${locality} (${region})`
    : inlineText($("[property='joblocation'], [property='jobLocation'], .job-location, .location").first())
      .replace(/^Location\s*/i, "")
      .trim();
  const $baseSalary = $("[property='baseSalary']").first().clone();
  $baseSalary.find("[property='unitText']").before(" ");
  const salary = (inlineText($(".salary").first()) || inlineText($baseSalary)).replace(/^Salary\s*/i, "") || null;
  const dateText = inlineText($("[property='datePosted'], .date-business .date").first());
  const externalUrl = absoluteUrl($("#externalJobLink[href]").first().attr("href"), baseUrl);
  const text = htmlToText($.html($("main"))).replace(/\n/g, " ");

  return {
    jobId: jobId ?? null,
    jobTitle: inlineText($("h1 [property='title'], h1.title, h1").first()) || null,
    business: inlineText($(".date-business .business [property='name'], .business [property='name'], .business").first()) || null,
    salary,
    salaryNormalized: normalizeSalary(salary),
    location: location || null,
    province: extractProvince(location),
    jobUrl: jobId ? canonicalJobUrl(jobId) : absoluteUrl($("link[rel='canonical']").attr("href"), baseUrl),
    externalUrl,
    source: externalUrl ? new URL(externalUrl).hostname.replace(/^www\./, "") : "Job Bank",
    description: descriptionText($, $description),
    requirements: extractSections($, /requirements|experience and specialization|education|tasks/i),
    conditions: extractSections($, /work conditions|physical capabilities|work setting|benefits/i),
    publishedAt: parsePublishedAt(dateText),
    validUntil: parsePublishedAt(inlineText($("[property='validThrough']").first())),
    directApply: /direct apply/i.test(text) || $("#direct-apply-popup").length > 0,
    remote: /\bremote\b/i.test(text),
    hybrid: /\bhybrid\b/i.test(text),
    applicationOptions: parseApplicationOptions(html),
  };
}

export function parseApplicationForm(html, { baseUrl = JOB_BANK_ORIGIN } = {}) {
  const $ = load(html);
  const $form = $("form#seekeractivity").first();
  if (!$form.length || !$("#applynowbutton").length) return null;

  const hiddenFields = {};
  $form.find("input[type='hidden'][name]").each((_, input) => {
    const $input = $(input);
    hiddenFields[$input.attr("name")] = $input.attr("value") ?? "";
  });

  const $jobId = $form.find("input[name$=':jobid'], input[name='jobid']").first();
  const jobId = $jobId.attr("value");
  const viewState = $form.find("input[name='jakarta.faces.ViewState']").attr("value");
  if (!jobId || !viewState) {
    throw new Error("Job Bank application form is missing jobId or ViewState");
  }

  return {
    action: absoluteUrl($form.attr("action") ?? canonicalJobUrl(jobId), baseUrl),
    jobId,
    jobIdField: $jobId.attr("name"),
    viewState,
    hiddenFields,
  };
}

export function buildApplicationRequestBody(form) {
  const body = new URLSearchParams(form.hiddenFields);
  body.set(form.jobIdField, form.jobId);
  body.set("jakarta.faces.ViewState", form.viewState);
  body.set("jakarta.faces.partial.ajax", "true");
  body.set("jakarta.faces.partial.render", "applynow markappliedgroup");
  body.set("jakarta.faces.partial.execute", form.jobIdField);
  body.set("jakarta.faces.behavior.event", "action");
  body.set("action", "applynowbutton");
  return body;
}
