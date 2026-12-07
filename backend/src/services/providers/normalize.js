const crypto = require("node:crypto");
const he = require("he");

const TRACKING_PARAMS = new Set([
  "utm_source",
  "utm_medium",
  "utm_campaign",
  "utm_term",
  "utm_content",
  "utm_id",
  "ref",
  "fbclid",
  "gclid",
]);

/**
 * Decode HTML entities and strip HTML tags into clean single-spaced plain text.
 */
const cleanDescription = (description = "") => {
  if (!description || typeof description !== "string") {
    return "";
  }

  return he
    .decode(description)
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
};

/**
 * Strip common tracking parameters and trailing slashes from job URLs.
 */
const normalizeUrl = (rawUrl = "") => {
  if (!rawUrl || typeof rawUrl !== "string") {
    return null;
  }

  const trimmed = rawUrl.trim();
  if (!trimmed) return null;

  try {
    const parsed = new URL(trimmed);
    for (const key of [...parsed.searchParams.keys()]) {
      if (TRACKING_PARAMS.has(key.toLowerCase())) {
        parsed.searchParams.delete(key);
      }
    }
    if (parsed.pathname.length > 1 && parsed.pathname.endsWith("/")) {
      parsed.pathname = parsed.pathname.slice(0, -1);
    }
    return parsed.toString();
  } catch {
    return trimmed;
  }
};

const normalizeToken = (value = "") =>
  String(value || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

const parseDateSafe = (value) => {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

/**
 * Build a stable deduplication key across providers.
 * Prefers normalized (title + company + location) when company is present so
 * cross-board duplicates collapse, falling back to normalized URL or source ID.
 */
const buildDedupeKey = ({
  title,
  company,
  location,
  url,
  source,
  externalId,
}) => {
  const normTitle = normalizeToken(title);
  const normCompany = normalizeToken(company);
  const normLocation = normalizeToken(location);

  let rawKey;
  if (normTitle && normCompany) {
    rawKey = `tcl:${normTitle}|${normCompany}|${normLocation || "any"}`;
  } else if (url) {
    rawKey = `url:${normalizeUrl(url) || url}`;
  } else {
    rawKey = `src:${source || "unknown"}:${externalId || normTitle || "item"}`;
  }

  return crypto.createHash("sha256").update(rawKey).digest("hex").slice(0, 40);
};

/**
 * Normalize a provider job payload into HireHub's unified job contract.
 */
const normalizeJob = (job) => {
  const description = cleanDescription(job.description || "");
  const url = normalizeUrl(job.url) || job.url || null;
  const postedDate = parseDateSafe(job.updated || job.postedAt);

  const normalized = {
    id: job.externalId ? String(job.externalId) : null,
    externalId: job.externalId ? String(job.externalId) : null,
    source: job.source || "unknown",
    sourceLabel: job.sourceLabel || job.source || null,
    title: cleanDescription(job.title || "") || "Untitled Role",
    company: job.company ? String(job.company).trim() : null,
    location: job.location ? String(job.location).trim() : null,
    salary: job.salary ? String(job.salary).trim() : null,
    type: job.type ? String(job.type).trim() : null,
    description,
    hasFullDescription: Boolean(job.hasFullDescription && description.length >= 180),
    url,
    updated: postedDate ? postedDate.toISOString() : job.updated || null,
    postedAt: postedDate,
  };

  normalized.dedupeKey = buildDedupeKey(normalized);
  if (!normalized.id) {
    normalized.id = normalized.dedupeKey;
  }

  return normalized;
};

module.exports = {
  cleanDescription,
  normalizeUrl,
  normalizeToken,
  buildDedupeKey,
  normalizeJob,
};
