const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const {
  cosineSimilarity,
  buildResumeEmbeddingText,
  buildJobEmbeddingText,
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
