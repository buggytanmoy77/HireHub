const { normalizeJob } = require("./normalize");

const isConfigured = () =>
  Boolean(process.env.ADZUNA_APP_ID && process.env.ADZUNA_APP_KEY);

const resolveCountryCode = (location = "") => {
  const lower = String(location || "").toLowerCase();
  if (
    lower.includes("united states") ||
    lower === "us" ||
    lower === "usa"
  ) {
    return "us";
  }
  if (lower.includes("united kingdom") || lower === "uk") {
    return "gb";
  }
  return process.env.ADZUNA_COUNTRY || "in";
};

const formatSalary = (min, max) => {
  if (!min && !max) return null;
  if (min && max && min !== max) {
    return `${Math.round(min)} - ${Math.round(max)}`;
  }
  return `${Math.round(min || max)}`;
};

const search = async ({
  keywords,
  location = "India",
  page = 1,
  limit = 15,
}) => {
  if (!isConfigured()) {
    return { totalCount: 0, jobs: [] };
  }

  const country = resolveCountryCode(location);
  const params = new URLSearchParams({
    app_id: process.env.ADZUNA_APP_ID,
    app_key: process.env.ADZUNA_APP_KEY,
    results_per_page: String(Math.min(limit, 50)),
    what: keywords,
  });

  if (
    location &&
    !["remote", "india", "anywhere"].includes(location.toLowerCase())
  ) {
    params.set("where", location);
  }

  const url = `https://api.adzuna.com/v1/api/jobs/${country}/search/${page}?${params.toString()}`;
  const response = await fetch(url, {
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Adzuna API error ${response.status}: ${errorText}`);
  }

  const data = await response.json();

  return {
    totalCount: data.count || 0,
    jobs: (data.results || []).map((job) =>
      normalizeJob({
        externalId: job.id,
        source: "adzuna",
        sourceLabel: "Adzuna",
        title: job.title,
        company: job.company?.display_name,
        location: job.location?.display_name,
        salary: formatSalary(job.salary_min, job.salary_max),
        type: job.contract_time || job.contract_type || null,
        description: job.description,
        hasFullDescription: true,
        url: job.redirect_url,
        updated: job.created,
      })
    ),
  };
};

module.exports = {
  name: "adzuna",
  isConfigured,
  search,
};
