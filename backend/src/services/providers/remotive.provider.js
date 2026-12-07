const { normalizeJob } = require("./normalize");

const isConfigured = () => process.env.DISABLE_REMOTIVE !== "true";

const search = async ({ keywords, limit = 10 }) => {
  if (!isConfigured()) {
    return { totalCount: 0, jobs: [] };
  }

  const params = new URLSearchParams({
    search: keywords,
    limit: String(Math.min(limit, 25)),
  });

  const url = `https://remotive.com/api/remote-jobs?${params.toString()}`;
  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8000),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Remotive API error ${response.status}: ${errorText}`);
  }

  const data = await response.json();
  const jobs = (data.jobs || []).slice(0, limit).map((job) =>
    normalizeJob({
      externalId: job.id,
      source: "remotive",
      sourceLabel: "Remotive",
      title: job.title,
      company: job.company_name,
      location: job.candidate_required_location || "Remote",
      salary: job.salary || null,
      type: job.job_type ? job.job_type.replace(/_/g, " ") : "Remote",
      description: job.description,
      hasFullDescription: true,
      url: job.url,
      updated: job.publication_date,
    })
  );

  return {
    totalCount: data["job-count"] || jobs.length,
    jobs,
  };
};

module.exports = {
  name: "remotive",
  isConfigured,
  search,
};
