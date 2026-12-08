const { normalizeJob } = require("./normalize");

const isConfigured = () => Boolean(process.env.JOOBLE_API_KEY);

let rateLimitedUntil = 0;

const resetCooldown = () => {
  rateLimitedUntil = 0;
};

const simplifyKeywords = (keywords = "") => {
  const words = String(keywords || "")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  return words.slice(0, 4).join(" ");
};

const search = async ({
  keywords,
  location = "India",
  page = 1,
  limit = 20,
}) => {
  if (!isConfigured()) {
    return { totalCount: 0, jobs: [] };
  }

  if (Date.now() < rateLimitedUntil) {
    return { totalCount: 0, jobs: [] };
  }

  const cleanKeywords = simplifyKeywords(keywords);
  const url = `https://in.jooble.org/api/${process.env.JOOBLE_API_KEY}`;

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      keywords: cleanKeywords,
      location,
      page,
      ResultOnPage: limit,
      companysearch: false,
    }),
    signal: AbortSignal.timeout(8000),
  });

  if (response.status === 429) {
    rateLimitedUntil = Date.now() + 2 * 60 * 60 * 1000;
    console.warn(
      "Jooble daily request limit reached (429); pausing Jooble requests for 2 hours."
    );
    return { totalCount: 0, jobs: [] };
  }

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Jooble API error ${response.status}: ${errorText}`);
  }

  const data = await response.json();

  return {
    totalCount: data.totalCount || 0,
    jobs: (data.jobs || []).map((job) =>
      normalizeJob({
        externalId: job.id,
        source: "jooble",
        sourceLabel: job.source || "Jooble",
        title: job.title,
        company: job.company,
        location: job.location,
        salary: job.salary,
        type: job.type,
        description: job.snippet,
        hasFullDescription: false,
        url: job.link,
        updated: job.updated,
      })
    ),
  };
};

module.exports = {
  name: "jooble",
  quotaConstrained: true,
  isConfigured,
  search,
  resetCooldown,
};
