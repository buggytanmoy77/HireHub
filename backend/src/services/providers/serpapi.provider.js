const { normalizeJob } = require("./normalize");

const isConfigured = () => Boolean(process.env.SERPAPI_API_KEY);

const resolveCountry = (location = "") => {
  const lower = String(location || "").toLowerCase();
  if (lower.includes("united states") || lower === "us" || lower === "usa") {
    return "us";
  }
  if (lower.includes("united kingdom") || lower === "uk") {
    return "gb";
  }
  return process.env.SERPAPI_COUNTRY || "in";
};

const search = async ({
  keywords,
  location = "India",
  limit = 10,
}) => {
  if (!isConfigured()) {
    return { totalCount: 0, jobs: [] };
  }

  const gl = resolveCountry(location);
  const cleanLoc = String(location || "India").trim();
  const isRemoteOnly = ["remote", "anywhere", "worldwide", "global"].includes(
    cleanLoc.toLowerCase()
  );

  const params = new URLSearchParams({
    engine: "google_jobs",
    q: isRemoteOnly ? `${keywords} remote` : keywords,
    location: isRemoteOnly ? "India" : cleanLoc || "India",
    gl,
    hl: "en",
    api_key: process.env.SERPAPI_API_KEY,
  });
  if (isRemoteOnly) {
    params.set("ltype", "1");
  }

  const url = `https://serpapi.com/search.json?${params.toString()}`;
  const response = await fetch(url, {
    signal: AbortSignal.timeout(9000),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`SerpApi error ${response.status}: ${errorText}`);
  }

  const data = await response.json();
  const rows = Array.isArray(data.jobs_results) ? data.jobs_results : [];

  return {
    totalCount: rows.length,
    jobs: rows.slice(0, limit).map((job) => {
      const applyLink =
        (Array.isArray(job.apply_options) && job.apply_options[0]?.link) ||
        job.share_link ||
        null;

      const sourceLabel = job.via
        ? String(job.via).replace(/^via\s+/i, "").trim()
        : "Google Jobs";

      return normalizeJob({
        externalId: job.job_id,
        source: "serpapi",
        sourceLabel,
        title: job.title,
        company: job.company_name,
        location: job.location || location,
        salary: job.detected_extensions?.salary || null,
        type: job.detected_extensions?.schedule_type || null,
        description: job.description,
        hasFullDescription: true,
        url: applyLink,
        updated: null,
      });
    }),
  };
};

module.exports = {
  name: "serpapi",
  quotaConstrained: true,
  isConfigured,
  search,
};
