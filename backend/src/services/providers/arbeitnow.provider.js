const { normalizeJob, normalizeToken } = require("./normalize");

const CACHE_TTL_MS = 5 * 60 * 1000;
let cachedFeed = null;
let cachedAt = 0;

const isConfigured = () => process.env.DISABLE_ARBEITNOW !== "true";

const fetchArbeitnowFeed = async () => {
  const now = Date.now();
  if (cachedFeed && now - cachedAt < CACHE_TTL_MS) {
    return cachedFeed;
  }

  const response = await fetch("https://www.arbeitnow.com/api/job-board-api", {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Arbeitnow API error ${response.status}: ${errorText}`);
  }

  const data = await response.json();
  cachedFeed = Array.isArray(data.data) ? data.data : [];
  cachedAt = now;
  return cachedFeed;
};

const GERMAN_POSTING_REGEX =
  /\b(m\/w\/d|w\/m\/d|werkstudent|ab sofort|wir suchen|deutschkenntnisse|vollzeit|teilzeit|festanstellung|unterstützung)\b/i;

const isLikelyNonEnglishGerman = (job) => {
  const title = String(job.title || "");
  const desc = String(job.description || "");
  if (GERMAN_POSTING_REGEX.test(title)) return true;
  const germanStopwords = desc.match(/\b(und|mit|für|oder|wir|ihre|unsere|sie|der|die|das)\b/gi);
  return Array.isArray(germanStopwords) && germanStopwords.length >= 6;
};

const matchesQuery = (job, queryTokens) => {
  if (isLikelyNonEnglishGerman(job)) return false;
  if (queryTokens.length === 0) return true;

  const titleAndTags = normalizeToken(
    `${job.title || ""} ${(job.tags || []).join(" ")}`
  );
  const titleHits = queryTokens.filter((token) =>
    titleAndTags.includes(token)
  ).length;
  if (titleHits < 1) return false;

  const haystack = normalizeToken(
    `${job.title || ""} ${(job.tags || []).join(" ")} ${job.description || ""}`
  );
  const hits = queryTokens.filter((token) => haystack.includes(token)).length;
  return hits >= Math.min(2, queryTokens.length);
};

const search = async ({ keywords, limit = 10 }) => {
  if (!isConfigured()) {
    return { totalCount: 0, jobs: [] };
  }

  const feed = await fetchArbeitnowFeed();
  const queryTokens = normalizeToken(keywords)
    .split(" ")
    .filter((token) => token.length >= 2);

  const matched = feed
    .filter((job) => matchesQuery(job, queryTokens))
    .slice(0, limit)
    .map((job) =>
      normalizeJob({
        externalId: job.slug,
        source: "arbeitnow",
        sourceLabel: "Arbeitnow",
        title: job.title,
        company: job.company_name,
        location: job.remote ? `${job.location || "Remote"} (Remote)` : job.location,
        salary: null,
        type: Array.isArray(job.job_types) && job.job_types.length > 0
          ? job.job_types.join(", ")
          : null,
        description: job.description,
        hasFullDescription: true,
        url: job.url,
        updated: job.created_at
          ? new Date(job.created_at * 1000).toISOString()
          : null,
      })
    );

  return {
    totalCount: matched.length,
    jobs: matched,
  };
};

module.exports = {
  name: "arbeitnow",
  isConfigured,
  search,
};
