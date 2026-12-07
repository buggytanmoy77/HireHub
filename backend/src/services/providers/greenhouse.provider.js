const { normalizeJob, normalizeToken } = require("./normalize");

const getBoardTokens = () =>
  String(process.env.GREENHOUSE_BOARDS || "")
    .split(",")
    .map((token) => token.trim())
    .filter(Boolean);

const isConfigured = () => getBoardTokens().length > 0;

const fetchBoardJobs = async (boardToken) => {
  const url = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(
    boardToken
  )}/jobs?content=true`;

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(6000),
  });

  if (!response.ok) {
    throw new Error(`Greenhouse (${boardToken}) error ${response.status}`);
  }

  const data = await response.json();
  return (data.jobs || []).map((job) => ({ ...job, _boardToken: boardToken }));
};

const search = async ({ keywords, limit = 10 }) => {
  const boards = getBoardTokens();
  if (boards.length === 0) {
    return { totalCount: 0, jobs: [] };
  }

  const settled = await Promise.allSettled(boards.map(fetchBoardJobs));
  const rawJobs = settled.flatMap((result) =>
    result.status === "fulfilled" ? result.value : []
  );

  const queryTokens = normalizeToken(keywords)
    .split(" ")
    .filter((token) => token.length >= 2);

  const matched = rawJobs
    .filter((job) => {
      if (queryTokens.length === 0) return true;
      const haystack = normalizeToken(`${job.title || ""} ${job.content || ""}`);
      const hits = queryTokens.filter((token) => haystack.includes(token)).length;
      return hits >= Math.min(2, queryTokens.length);
    })
    .slice(0, limit)
    .map((job) =>
      normalizeJob({
        externalId: job.id,
        source: "greenhouse",
        sourceLabel: `Greenhouse (${job._boardToken})`,
        title: job.title,
        company: job._boardToken,
        location: job.location?.name || null,
        salary: null,
        type: null,
        description: job.content || "",
        hasFullDescription: true,
        url: job.absolute_url,
        updated: job.updated_at,
      })
    );

  return {
    totalCount: matched.length,
    jobs: matched,
  };
};

module.exports = {
  name: "greenhouse",
  isConfigured,
  search,
};
