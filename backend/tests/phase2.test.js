const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const {
  cleanDescription,
  normalizeUrl,
  normalizeJob,
} = require("../src/services/providers/normalize");

function loadJobServiceWithMockDb() {
  const dbPath = path.resolve(__dirname, "../src/config/db.js");
  const jobServicePath = path.resolve(__dirname, "../src/services/job.service.js");

  delete require.cache[dbPath];
  delete require.cache[jobServicePath];

  const stored = new Map();
  let nextId = 100;

  require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: {
      jobListing: {
        findMany: async ({ where }) => {
          const keys = where?.dedupeKey?.in || [];
          return keys
            .filter((k) => stored.has(k))
            .map((k) => stored.get(k));
        },
        createMany: async ({ data }) => {
          for (const item of data) {
            if (!stored.has(item.dedupeKey)) {
              stored.set(item.dedupeKey, { id: nextId++, ...item });
            }
          }
          return { count: data.length };
        },
        update: async ({ where, data }) => {
          for (const [k, v] of stored.entries()) {
            if (v.id === where.id) {
              const updated = { ...v, ...data };
              stored.set(k, updated);
              return updated;
            }
          }
          return null;
        },
      },
    },
  };

  return {
    jobService: require(jobServicePath),
    stored,
  };
}

test("normalizeUrl strips tracking parameters and trailing slash", () => {
  const cleaned = normalizeUrl(
    "https://example.com/jobs/123/?utm_source=jooble&utm_medium=cpc&ref=feed&keep=1"
  );
  assert.equal(cleaned, "https://example.com/jobs/123?keep=1");
});

test("cleanDescription decodes HTML entities and strips tags", () => {
  const cleaned = cleanDescription("<p>Node.js &amp; <b>React</b>   Developer</p>");
  assert.equal(cleaned, "Node.js & React Developer");
});

test("deduplicateJobs upgrades snippet-only entry when full-description duplicate arrives", () => {
  const { jobService } = loadJobServiceWithMockDb();

  const snippetJob = normalizeJob({
    externalId: "j-1",
    source: "jooble",
    title: "Backend Developer",
    company: "Acme Corp",
    location: "Bengaluru",
    description: "Short snippet...",
    hasFullDescription: false,
    url: "https://in.jooble.org/desc/1",
  });

  const fullText = "We are hiring a Backend Developer with Node.js, PostgreSQL, Docker, and REST API design experience. ".repeat(3);
  const fullJob = normalizeJob({
    externalId: "a-1",
    source: "adzuna",
    title: "Backend Developer",
    company: "Acme Corp",
    location: "Bengaluru",
    description: fullText,
    hasFullDescription: true,
    url: "https://adzuna.in/jobs/1",
  });

  const deduped = jobService.deduplicateJobs([snippetJob, fullJob]);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].source, "adzuna");
  assert.equal(deduped[0].hasFullDescription, true);
});

test("searchJobsForQueries aggregates across providers, tolerates failures, and persists to JobListing", async () => {
  const { jobService, stored } = loadJobServiceWithMockDb();
  const fullDesc = "Build scalable backend APIs using Node.js, Express, PostgreSQL, and Redis in a fast-paced engineering team. ".repeat(3);

  const mockProviders = [
    {
      name: "jooble",
      isConfigured: () => true,
      search: async ({ keywords }) => ({
        totalCount: 1,
        jobs: [
          normalizeJob({
            externalId: `j-${keywords}`,
            source: "jooble",
            title: "Node.js Developer",
            company: "TechOne",
            location: "Bengaluru",
            description: "Snippet about Node.js role...",
            hasFullDescription: false,
            url: "https://jooble.org/1",
          }),
        ],
      }),
    },
    {
      name: "remotive",
      isConfigured: () => true,
      search: async () => ({
        totalCount: 1,
        jobs: [
          normalizeJob({
            externalId: "r-1",
            source: "remotive",
            title: "Node.js Developer",
            company: "TechOne",
            location: "Bengaluru",
            description: fullDesc,
            hasFullDescription: true,
            url: "https://remotive.com/jobs/1",
          }),
          normalizeJob({
            externalId: "r-2",
            source: "remotive",
            title: "Full Stack Engineer",
            company: "CloudTwo",
            location: "Remote",
            description: fullDesc,
            hasFullDescription: true,
            url: "https://remotive.com/jobs/2",
          }),
        ],
      }),
    },
    {
      name: "broken",
      isConfigured: () => true,
      search: async () => {
        throw new Error("Upstream timeout");
      },
    },
  ];

  const result = await jobService.searchJobsForQueries({
    queries: ["Node.js Developer"],
    location: "Bengaluru",
    providers: mockProviders,
  });

  assert.equal(result.totalCount, 2);
  assert.deepEqual(result.sources, { remotive: 2 });
  assert.equal(stored.size, 2);
  assert.ok(result.jobs.every((job) => typeof job.dbId === "number"));
});

test("remotive and adzuna providers map API responses into normalized full-description jobs", async () => {
  const originalFetch = global.fetch;
  const originalId = process.env.ADZUNA_APP_ID;
  const originalKey = process.env.ADZUNA_APP_KEY;

  try {
    process.env.ADZUNA_APP_ID = "test-id";
    process.env.ADZUNA_APP_KEY = "test-key";

    const longBody = "<p>Looking for a Python &amp; Node.js engineer with PostgreSQL, Docker, and cloud deployment experience. ".repeat(4) + "</p>";

    global.fetch = async (url) => {
      if (String(url).includes("remotive.com")) {
        return {
          ok: true,
          json: async () => ({
            "job-count": 1,
            jobs: [
              {
                id: 901,
                title: "Backend Engineer",
                company_name: "RemoteCo",
                candidate_required_location: "Worldwide",
                salary: "$80k",
                job_type: "full_time",
                description: longBody,
                url: "https://remotive.com/jobs/901?utm_source=api",
                publication_date: "2026-12-01T00:00:00Z",
              },
            ],
          }),
        };
      }

      return {
        ok: true,
        json: async () => ({
          count: 1,
          results: [
            {
              id: "adz-42",
              title: "Software Engineer",
              company: { display_name: "IndiaTech" },
              location: { display_name: "Bengaluru, India" },
              salary_min: 800000,
              salary_max: 1200000,
              contract_time: "full_time",
              description: longBody,
              redirect_url: "https://adzuna.in/land/42?utm_campaign=test",
              created: "2026-12-02T12:00:00Z",
            },
          ],
        }),
      };
    };

    const remotive = require("../src/services/providers/remotive.provider");
    const adzuna = require("../src/services/providers/adzuna.provider");

    const remRes = await remotive.search({ keywords: "Backend Engineer", limit: 5 });
    assert.equal(remRes.jobs.length, 1);
    assert.equal(remRes.jobs[0].source, "remotive");
    assert.equal(remRes.jobs[0].hasFullDescription, true);
    assert.equal(remRes.jobs[0].url, "https://remotive.com/jobs/901");

    const adzRes = await adzuna.search({ keywords: "Software Engineer", location: "Bengaluru", limit: 5 });
    assert.equal(adzRes.jobs.length, 1);
    assert.equal(adzRes.jobs[0].source, "adzuna");
    assert.equal(adzRes.jobs[0].salary, "800000 - 1200000");
    assert.equal(adzRes.jobs[0].hasFullDescription, true);
    assert.equal(adzRes.jobs[0].url, "https://adzuna.in/land/42");
  } finally {
    global.fetch = originalFetch;
    if (originalId === undefined) delete process.env.ADZUNA_APP_ID;
    else process.env.ADZUNA_APP_ID = originalId;
    if (originalKey === undefined) delete process.env.ADZUNA_APP_KEY;
    else process.env.ADZUNA_APP_KEY = originalKey;
  }
});
