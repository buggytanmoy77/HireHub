const { normalizeJob } = require("./normalize");

const isConfigured = () => Boolean(process.env.JSEARCH_API_KEY);

const resolveCountry = (location = "") => {
  const lower = String(location || "").toLowerCase();
  if (lower.includes("united states") || lower === "us" || lower === "usa") {
    return "us";
  }
  if (lower.includes("united kingdom") || lower === "uk") {
    return "gb";
  }
  return process.env.JSEARCH_COUNTRY || "in";
};

const search = async ({
  keywords,
  location = "India",
  page = 1,
  limit = 10,
}) => {
  if (!isConfigured()) {
    return { totalCount: 0, jobs: [] };
  }

  const host = process.env.JSEARCH_API_HOST || "jsearch.p.rapidapi.com";
  const country = resolveCountry(location);
  const queryText = location
    ? `${keywords} in ${location}`
    : keywords;

  const params = new URLSearchParams({
    query: queryText,
    page: String(page),
    num_pages: "1",
    country,
    date_posted: "month",
  });

  const url = `https://${host}/search?${params.toString()}`;
  const response = await fetch(url, {
    headers: {
      "x-rapidapi-key": process.env.JSEARCH_API_KEY,
      "x-rapidapi-host": host,
    },
    signal: AbortSignal.timeout(9000),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`JSearch API error ${response.status}: ${errorText}`);
  }

  const data = await response.json();
  const rows = Array.isArray(data.data) ? data.data : [];

  return {
    totalCount: rows.length,
    jobs: rows.slice(0, limit).map((job) => {
      const locParts = [job.job_city, job.job_state, job.job_country].filter(
        Boolean
      );
      const formattedLocation =
        locParts.length > 0
          ? locParts.join(", ")
          : job.job_is_remote
            ? `Remote (${country.toUpperCase()})`
            : location;

      return normalizeJob({
        externalId: job.job_id,
        source: "jsearch",
        sourceLabel: job.job_publisher || "Google Jobs",
        title: job.job_title,
        company: job.employer_name,
        location: formattedLocation,
        salary:
          job.job_min_salary && job.job_max_salary
            ? `${job.job_min_salary} - ${job.job_max_salary} ${job.job_salary_currency || ""}`.trim()
            : null,
        type: job.job_employment_type || (job.job_is_remote ? "Remote" : null),
        description: job.job_description,
        hasFullDescription: true,
        url: job.job_apply_link,
        updated: job.job_posted_at_datetime_utc,
      });
    }),
  };
};

module.exports = {
  name: "jsearch",
  quotaConstrained: true,
  isConfigured,
  search,
};
