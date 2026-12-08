const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

test("jsearch and serpapi providers map Google Jobs India responses with full descriptions", async () => {
  const originalFetch = global.fetch;
  const prevJsearch = process.env.JSEARCH_API_KEY;
  const prevSerpapi = process.env.SERPAPI_API_KEY;

  try {
    process.env.JSEARCH_API_KEY = "test-rapidapi-key";
    process.env.SERPAPI_API_KEY = "test-serpapi-key";

    const fullBody =
      "We are seeking a Node.js and React engineer in Bengaluru with PostgreSQL, Docker, and REST APIs experience. ".repeat(
        3
      );

    global.fetch = async (url, options = {}) => {
      if (String(url).includes("jsearch.p.rapidapi.com")) {
        assert.equal(options.headers["x-rapidapi-key"], "test-rapidapi-key");
        assert.ok(String(url).includes("country=in"));
        return {
          ok: true,
          json: async () => ({
            data: [
              {
                job_id: "js-101",
                job_title: "Backend Developer",
                employer_name: "FinTech India",
                job_publisher: "Hirist",
                job_employment_type: "FULLTIME",
                job_apply_link: "https://hirist.tech/j/101?utm_source=google",
                job_description: fullBody,
                job_city: "Bengaluru",
                job_state: "Karnataka",
                job_country: "IN",
                job_posted_at_datetime_utc: "2026-12-05T00:00:00Z",
              },
            ],
          }),
        };
      }

      assert.ok(String(url).includes("engine=google_jobs"));
      assert.ok(String(url).includes("gl=in"));
      return {
        ok: true,
        json: async () => ({
          jobs_results: [
            {
              job_id: "serp-202",
              title: "ML Engineer Intern",
              company_name: "AI Labs India",
              location: "Hyderabad, Telangana",
              via: "via LinkedIn",
              description: fullBody,
              detected_extensions: {
                salary: "₹40,000 a month",
                schedule_type: "Internship",
              },
              apply_options: [
                { title: "LinkedIn", link: "https://linkedin.com/jobs/view/202" },
              ],
            },
          ],
        }),
      };
    };

    const jsearch = require("../src/services/providers/jsearch.provider");
    const serpapi = require("../src/services/providers/serpapi.provider");

    assert.equal(jsearch.quotaConstrained, true);
    assert.equal(serpapi.quotaConstrained, true);

    const jsRes = await jsearch.search({ keywords: "Backend Developer", location: "India" });
    assert.equal(jsRes.jobs.length, 1);
    assert.equal(jsRes.jobs[0].source, "jsearch");
    assert.equal(jsRes.jobs[0].sourceLabel, "Hirist");
    assert.equal(jsRes.jobs[0].hasFullDescription, true);
    assert.equal(jsRes.jobs[0].url, "https://hirist.tech/j/101");

    const serpRes = await serpapi.search({ keywords: "ML Engineer Intern", location: "Hyderabad" });
    assert.equal(serpRes.jobs.length, 1);
    assert.equal(serpRes.jobs[0].source, "serpapi");
    assert.equal(serpRes.jobs[0].salary, "₹40,000 a month");
    assert.equal(serpRes.jobs[0].hasFullDescription, true);
    assert.equal(serpRes.jobs[0].url, "https://linkedin.com/jobs/view/202");
  } finally {
    global.fetch = originalFetch;
    if (prevJsearch === undefined) delete process.env.JSEARCH_API_KEY;
    else process.env.JSEARCH_API_KEY = prevJsearch;
    if (prevSerpapi === undefined) delete process.env.SERPAPI_API_KEY;
    else process.env.SERPAPI_API_KEY = prevSerpapi;
  }
});

test("QueryCache L1/L2 caching avoids repeat provider calls and respects quota caps", async () => {
  const dbPath = path.resolve(__dirname, "../src/config/db.js");
  const cachePath = path.resolve(__dirname, "../src/services/cache.service.js");
  const jobServicePath = path.resolve(__dirname, "../src/services/job.service.js");

  for (const p of [dbPath, cachePath, jobServicePath]) {
    delete require.cache[p];
  }

  const queryCacheStore = new Map();
  require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: {
      queryCache: {
        findUnique: async ({ where }) => queryCacheStore.get(where.cacheKey) || null,
        upsert: async ({ where, create }) => {
          queryCacheStore.set(where.cacheKey, create);
          return create;
        },
      },
      jobListing: {
        findMany: async () => [],
      },
    },
  };

  const cacheService = require(cachePath);
  const jobService = require(jobServicePath);
  cacheService.clearMemoryCache();

  let quotaCalls = 0;
  let freeCalls = 0;

  const mockProviders = [
    {
      name: "jsearch",
      quotaConstrained: true,
      isConfigured: () => true,
      search: async ({ keywords }) => {
        quotaCalls += 1;
        return {
          totalCount: 1,
          jobs: [
            {
              id: `q-${keywords}`,
              dedupeKey: `q-${keywords}`,
              source: "jsearch",
              title: `${keywords} Role`,
              company: "IndiaCo",
              location: "Bengaluru",
              description: "Full description ".repeat(20),
              hasFullDescription: true,
              url: `https://example.com/${encodeURIComponent(keywords)}`,
            },
          ],
        };
      },
    },
    {
      name: "remotive",
      quotaConstrained: false,
      isConfigured: () => true,
      search: async ({ keywords }) => {
        freeCalls += 1;
        return {
          totalCount: 1,
          jobs: [
            {
              id: `f-${keywords}`,
              dedupeKey: `f-${keywords}`,
              source: "remotive",
              title: `Remote ${keywords}`,
              company: "RemoteCo",
              location: "Worldwide",
              description: "Full description ".repeat(20),
              hasFullDescription: true,
              url: `https://remotive.com/${encodeURIComponent(keywords)}`,
            },
          ],
        };
      },
    },
  ];

  // First call: 3 queries -> quota provider capped to 1 query (maxQuotaQueries=1), free runs 3
  const first = await jobService.searchJobsForQueries({
    queries: ["Backend Developer", "Node.js Developer", "Full Stack Developer"],
    location: "India",
    maxQueries: 3,
    maxQuotaQueries: 1,
    providers: mockProviders,
    persist: false,
    useCache: true,
  });

  assert.equal(quotaCalls, 1);
  assert.equal(freeCalls, 3);
  assert.equal(first.cacheHits, 0);
  assert.equal(queryCacheStore.size, 4);

  // Second call: served 100% from cache (0 new external calls!)
  const second = await jobService.searchJobsForQueries({
    queries: ["Backend Developer", "Node.js Developer", "Full Stack Developer"],
    location: "India",
    maxQueries: 3,
    maxQuotaQueries: 1,
    providers: mockProviders,
    persist: false,
    useCache: true,
  });

  assert.equal(quotaCalls, 1);
  assert.equal(freeCalls, 3);
  assert.equal(second.cacheHits, 4);

  // skipQuotaProviders skips jsearch cleanly (used for public /trending)
  await jobService.searchJobsForQueries({
    queries: ["AI Engineer"],
    location: "India",
    maxQueries: 1,
    skipQuotaProviders: true,
    providers: mockProviders,
    persist: false,
    useCache: false,
  });
  assert.equal(quotaCalls, 1);
  assert.equal(freeCalls, 4);
});
