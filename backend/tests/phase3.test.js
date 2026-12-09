const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const {
  cosineSimilarity,
  buildResumeEmbeddingText,
  buildJobEmbeddingText,
  embedText,
  embedBatch,
} = require("../src/services/embedding.service");

function loadRankingWithMockDb() {
  const dbPath = path.resolve(__dirname, "../src/config/db.js");
  const rankingPath = path.resolve(__dirname, "../src/services/ranking.service.js");

  delete require.cache[dbPath];
  delete require.cache[rankingPath];

  const resumeUpdates = [];
  const jobUpdates = [];

  require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: {
      resumeAnalysis: {
        update: async (args) => {
          resumeUpdates.push(args);
          return args;
        },
      },
      jobListing: {
        update: async (args) => {
          jobUpdates.push(args);
          return args;
        },
      },
    },
  };

  return {
    ranking: require(rankingPath),
    resumeUpdates,
    jobUpdates,
  };
}

test("cosineSimilarity handles identical, orthogonal, and mismatched vectors", () => {
  assert.equal(cosineSimilarity([1, 0, 0], [1, 0, 0]), 1);
  assert.equal(cosineSimilarity([1, 0], [0, 1]), 0);
  assert.equal(cosineSimilarity([], [1, 0]), 0);
  assert.equal(cosineSimilarity([1, 2], [1]), 0);
});

test("buildResumeEmbeddingText and buildJobEmbeddingText prioritize key metadata", () => {
  const resText = buildResumeEmbeddingText("Raw PDF text", {
    summary: "Backend developer",
    skills: ["Node.js", "PostgreSQL"],
    keywords: ["REST APIs"],
    suitableRoles: [{ role: "Backend Engineer" }],
  });
  assert.ok(resText.includes("Summary: Backend developer"));
  assert.ok(resText.includes("Skills: Node.js, PostgreSQL"));
  assert.ok(resText.includes("Target Roles: Backend Engineer"));

  const jobText = buildJobEmbeddingText({
    title: "Node.js Intern",
    company: "Acme",
    type: "internship",
    description: "Build APIs",
  });
  assert.ok(jobText.includes("Role: Node.js Intern"));
  assert.ok(jobText.includes("Build APIs"));
});

test("computeSkillOverlap matches aliases and respects word boundaries", () => {
  const { ranking } = loadRankingWithMockDb();

  const { score, matchedKeywords } = ranking.computeSkillOverlap(
    ["ReactJS", "Postgres", "Go", "C"],
    {
      title: "Frontend Developer",
      description:
        "Good company seeking React and PostgreSQL experience for web apps.",
    }
  );

  assert.deepEqual(matchedKeywords, ["ReactJS", "Postgres"]);
  assert.equal(score, 0.5);
});

test("rankJobsForCandidate sorts by hybrid score, persists missing embeddings, and strips raw vectors", async () => {
  const { ranking, resumeUpdates, jobUpdates } = loadRankingWithMockDb();

  let batchCalls = 0;
  const embedTextFn = async () => [1, 0, 0];
  const embedBatchFn = async (texts) => {
    batchCalls += 1;
    // Only uncached jobs are passed; first is weak semantic match, second is strong semantic match
    return texts.map((t) =>
      t.includes("Backend Engineer") ? [1, 0, 0] : [0, 1, 0]
    );
  };

  const jobs = [
    {
      id: "1",
      dbId: 101,
      title: "Sales Associate",
      company: "RetailCo",
      description: "Looking for outbound sales and CRM management.",
      hasFullDescription: true,
      embedding: [],
    },
    {
      id: "2",
      dbId: 102,
      title: "Backend Engineer",
      company: "CloudCo",
      description:
        "Build Node.js and PostgreSQL services with Express and REST APIs.",
      hasFullDescription: true,
      embedding: [],
    },
    {
      id: "3",
      dbId: 103,
      title: "Cached Snippet Role",
      company: "MiniCo",
      description: "Node.js role",
      hasFullDescription: false,
      embedding: [1, 0, 0], // Already cached in DB
    },
  ];

  const result = await ranking.rankJobsForCandidate({
    resumeId: 7,
    resumeText: "Node.js backend developer",
    analysis: {
      summary: "Backend developer",
      skills: ["Node.js", "PostgreSQL", "Express"],
      keywords: ["REST APIs"],
      embedding: [],
    },
    jobs,
    embedTextFn,
    embedBatchFn,
  });

  assert.equal(result.rankingMode, "hybrid-sbert");
  assert.equal(batchCalls, 1);
  // Only the 2 jobs without cached embeddings should trigger DB embedding updates
  assert.equal(resumeUpdates.length, 1);
  assert.equal(jobUpdates.length, 2);

  // Backend Engineer (full description + high semantic + high keyword) ranks #1
  assert.equal(result.jobs[0].id, "2");
  assert.ok(result.jobs[0].matchScore > result.jobs[1].matchScore);
  assert.ok(result.jobs[1].matchScore > result.jobs[2].matchScore);
  assert.equal(result.jobs[0].embedding, undefined);
  assert.ok(result.jobs[0].scoreBreakdown.matchedKeywords.includes("Node.js"));
});

test("rankJobsForCandidate falls back to keyword ranking when SBERT fails", async () => {
  const { ranking } = loadRankingWithMockDb();

  const result = await ranking.rankJobsForCandidate({
    resumeId: 7,
    resumeText: "Python developer",
    analysis: {
      skills: ["Python", "Docker"],
      keywords: [],
      embedding: [],
    },
    jobs: [
      { id: "1", title: "Marketing Intern", description: "Social media", hasFullDescription: true },
      { id: "2", title: "Python Backend Intern", description: "Python and Docker microservices", hasFullDescription: true },
    ],
    embedTextFn: async () => {
      throw new Error("Model download blocked offline");
    },
  });

  assert.equal(result.rankingMode, "keyword-fallback");
  assert.equal(result.jobs[0].id, "2");
  assert.ok(result.jobs[0].matchScore > result.jobs[1].matchScore);
});

test("computeLocationMatch scores Indian cities, Worldwide remote, and foreign locations accurately", () => {
  const { ranking } = loadRankingWithMockDb();

  assert.equal(ranking.computeLocationMatch("Bengaluru, Karnataka", "India").locationMatch, "exact");
  assert.equal(ranking.computeLocationMatch("Bengaluru, India", "Bengaluru").locationMatch, "exact");
  assert.equal(ranking.computeLocationMatch("Hyderabad", "Bengaluru").locationMatch, "country");
  assert.equal(ranking.computeLocationMatch("Worldwide", "India").locationMatch, "remote");
  assert.equal(ranking.computeLocationMatch("Berlin, Germany", "India").locationMatch, "other");
  assert.equal(ranking.computeLocationMatch("Remote (USA only)", "India").locationMatch, "other");
  // "Indiana" must not match "India"
  assert.equal(ranking.computeLocationMatch("Indianapolis, Indiana", "India").locationMatch, "other");
});

test("rankJobsForCandidate prioritizes matching location + skills first when sortBy=location", async () => {
  const { ranking } = loadRankingWithMockDb();

  const jobs = [
    {
      id: "de",
      title: "Senior Node.js Engineer",
      location: "Berlin, Germany",
      description: "Node.js PostgreSQL Express REST APIs Docker",
      hasFullDescription: true,
      embedding: [1, 0, 0],
    },
    {
      id: "in-low",
      title: "Junior Intern",
      location: "Pune, India",
      description: "General internship",
      hasFullDescription: true,
      embedding: [0.3, 0.9, 0],
    },
    {
      id: "in-high",
      title: "Backend Node.js Engineer",
      location: "Bengaluru, India",
      description: "Node.js PostgreSQL Express REST APIs",
      hasFullDescription: true,
      embedding: [0.7, 0.7, 0],
    },
    {
      id: "rem",
      title: "Remote Node.js Developer",
      location: "Worldwide",
      description: "Node.js PostgreSQL Express",
      hasFullDescription: true,
      embedding: [0.95, 0.05, 0],
    },
  ];

  const byLocation = await ranking.rankJobsForCandidate({
    resumeId: 7,
    resumeText: "Node.js developer",
    analysis: {
      skills: ["Node.js", "PostgreSQL", "Express", "REST APIs"],
      keywords: [],
      embedding: [1, 0, 0],
    },
    jobs,
    targetLocation: "India",
    sortBy: "location",
  });

  // India high-match first, India low-match second (both in India), Worldwide Remote third, Berlin last
  assert.deepEqual(
    byLocation.jobs.map((j) => j.id),
    ["in-high", "in-low", "rem", "de"]
  );

  const byRelevance = ranking.sortJobsByMode(byLocation.jobs, "relevance");
  assert.equal(byRelevance[0].id, "de");
});

test("embedBatch and embedText use remote EMBEDDING_API_URL in one batch and honor DISABLE_LOCAL_EMBEDDINGS", async () => {
  const originalFetch = global.fetch;
  const prevUrl = process.env.EMBEDDING_API_URL;
  const prevKey = process.env.EMBEDDING_API_KEY;
  const prevDisable = process.env.DISABLE_LOCAL_EMBEDDINGS;

  try {
    process.env.EMBEDDING_API_URL = "https://example-space.hf.space/embed";
    process.env.EMBEDDING_API_KEY = "secret-key";
    process.env.DISABLE_LOCAL_EMBEDDINGS = "true";

    const calls = [];
    global.fetch = async (url, options) => {
      calls.push({ url, options, body: JSON.parse(options.body) });
      return {
        ok: true,
        json: async () => ({
          embeddings: calls.at(-1).body.texts.map((_, i) => [i + 1, 0]),
        }),
      };
    };

    const batchVectors = await embedBatch(["Node.js developer", "", "React engineer"]);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, "https://example-space.hf.space/embed");
    assert.equal(calls[0].options.headers["x-api-key"], "secret-key");
    assert.deepEqual(calls[0].body.texts, ["Node.js developer", "React engineer"]);
    assert.deepEqual(batchVectors, [[1, 0], [], [2, 0]]);

    const singleVector = await embedText("Backend role");
    assert.equal(calls.length, 2);
    assert.deepEqual(singleVector, [1, 0]);

    // When remote fails and DISABLE_LOCAL_EMBEDDINGS=true, gracefully return empty vectors
    global.fetch = async () => {
      throw new Error("Space sleeping");
    };
    const fallbackVectors = await embedBatch(["Backend role"]);
    assert.deepEqual(fallbackVectors, [[]]);
  } finally {
    global.fetch = originalFetch;
    if (prevUrl === undefined) delete process.env.EMBEDDING_API_URL;
    else process.env.EMBEDDING_API_URL = prevUrl;
    if (prevKey === undefined) delete process.env.EMBEDDING_API_KEY;
    else process.env.EMBEDDING_API_KEY = prevKey;
    if (prevDisable === undefined) delete process.env.DISABLE_LOCAL_EMBEDDINGS;
    else process.env.DISABLE_LOCAL_EMBEDDINGS = prevDisable;
  }
});

test("embedBatch uses Gemini embeddings when EMBEDDING_PROVIDER=gemini and falls back when disabled", async () => {
  const genaiPath = require.resolve("@google/genai");
  const embeddingPath = path.resolve(__dirname, "../src/services/embedding.service.js");
  const prevGenaiCache = require.cache[genaiPath];
  const prevEmbeddingCache = require.cache[embeddingPath];
  const prevProvider = process.env.EMBEDDING_PROVIDER;
  const prevKey = process.env.GEMINI_API_KEY;
  const prevDisable = process.env.DISABLE_LOCAL_EMBEDDINGS;

  try {
    process.env.EMBEDDING_PROVIDER = "gemini";
    process.env.GEMINI_API_KEY = "test-gemini-key";
    process.env.DISABLE_LOCAL_EMBEDDINGS = "true";

    const calls = [];
    let shouldFail = false;

    require.cache[genaiPath] = {
      id: genaiPath,
      filename: genaiPath,
      loaded: true,
      exports: {
        GoogleGenAI: class MockGoogleGenAI {
          constructor({ apiKey }) {
            this.apiKey = apiKey;
            this.models = {
              embedContent: async (args) => {
                calls.push({ apiKey, args });
                if (shouldFail) {
                  throw new Error("Gemini quota reached");
                }
                return {
                  embeddings: args.contents.map((_, idx) => ({
                    values: [idx + 0.5, 0.5],
                  })),
                };
              },
            };
          }
        },
      },
    };
    delete require.cache[embeddingPath];
    const freshEmbedding = require(embeddingPath);

    const vectors = await freshEmbedding.embedBatch(["Node.js role", "", "React role"]);
    assert.equal(calls.length, 1);
    assert.equal(calls[0].apiKey, "test-gemini-key");
    assert.equal(calls[0].args.model, "gemini-embedding-001");
    assert.deepEqual(calls[0].args.contents, ["Node.js role", "React role"]);
    assert.equal(calls[0].args.config.outputDimensionality, 768);
    assert.deepEqual(vectors, [[0.5, 0.5], [], [1.5, 0.5]]);

    shouldFail = true;
    const fallback = await freshEmbedding.embedBatch(["Node.js role"]);
    assert.deepEqual(fallback, [[]]);
  } finally {
    if (prevGenaiCache) require.cache[genaiPath] = prevGenaiCache;
    else delete require.cache[genaiPath];
    if (prevEmbeddingCache) require.cache[embeddingPath] = prevEmbeddingCache;
    else delete require.cache[embeddingPath];
    if (prevProvider === undefined) delete process.env.EMBEDDING_PROVIDER;
    else process.env.EMBEDDING_PROVIDER = prevProvider;
    if (prevKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = prevKey;
    if (prevDisable === undefined) delete process.env.DISABLE_LOCAL_EMBEDDINGS;
    else process.env.DISABLE_LOCAL_EMBEDDINGS = prevDisable;
  }
});
