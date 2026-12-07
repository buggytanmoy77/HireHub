const { normalizeJob } = require("./normalize");

const isConfigured = () => Boolean(process.env.JOOBLE_API_KEY);

const search = async ({
  keywords,
  location = "India",
  page = 1,
  limit = 20,
}) => {
  if (!isConfigured()) {
    return { totalCount: 0, jobs: [] };
  }

  const url = `https://in.jooble.org/api/${process.env.JOOBLE_API_KEY}`;

  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      keywords,
      location,
      page,
      ResultOnPage: limit,
      companysearch: false,
    }),
    signal: AbortSignal.timeout(8000),
  });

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
  isConfigured,
  search,
};
