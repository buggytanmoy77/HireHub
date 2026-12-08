const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

function loadSkillServiceWithMockDb() {
  const dbPath = path.resolve(__dirname, "../src/config/db.js");
  const skillPath = path.resolve(__dirname, "../src/services/skill.service.js");

  delete require.cache[dbPath];
  delete require.cache[skillPath];

  const dbUpdates = [];
  require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: {
      jobListing: {
        update: async (args) => {
          dbUpdates.push(args);
          return args;
        },
      },
    },
  };

  return {
    skillService: require(skillPath),
    dbUpdates,
  };
}

test("normalizeSkill maps common aliases to canonical display names", () => {
  const { skillService } = loadSkillServiceWithMockDb();

  assert.equal(skillService.normalizeSkill("ReactJS").displayName, "React");
  assert.equal(skillService.normalizeSkill("psql").displayName, "PostgreSQL");
  assert.equal(skillService.normalizeSkill("k8s").displayName, "Kubernetes");
  assert.equal(skillService.normalizeSkill("Node.js").slug, "nodejs");
});

test("extractSkillsFromText finds technical skills cleanly with word boundaries", () => {
  const { skillService } = loadSkillServiceWithMockDb();

  const skills = skillService.extractSkillsFromText(
    "Good company seeking NodeJS, React.js, Postgres, Docker, and RESTful APIs experience."
  );

  assert.ok(skills.includes("Node.js"));
  assert.ok(skills.includes("React"));
  assert.ok(skills.includes("PostgreSQL"));
  assert.ok(skills.includes("Docker"));
  assert.ok(skills.includes("REST APIs"));
  // "Good" must not trigger "Go"
  assert.ok(!skills.includes("Go"));
});

test("computeSkillGap partitions matched and missing skills with accurate percentage", () => {
  const { skillService } = loadSkillServiceWithMockDb();

  const gap = skillService.computeSkillGap(
    ["NodeJS", "React.js", "PostgreSQL"],
    ["Node.js", "React", "Docker", "Kubernetes"]
  );

  assert.deepEqual(gap.matchedSkills, ["Node.js", "React"]);
  assert.deepEqual(gap.missingSkills, ["Docker", "Kubernetes"]);
  assert.equal(gap.skillMatchPercent, 50);

  const emptyGap = skillService.computeSkillGap(["Python"], []);
  assert.equal(emptyGap.skillMatchPercent, null);
});

test("analyzeJobsSkillGaps reuses cached skills, enriches full jobs via LLM batch, and falls back on error", async () => {
  const { skillService, dbUpdates } = loadSkillServiceWithMockDb();

  let llmBatchCalls = 0;
  const jobs = [
    {
      id: "1",
      dbId: 501,
      title: "Cached Role",
      description: "React and Node.js",
      hasFullDescription: true,
      extractedSkills: ["React", "TypeScript"],
    },
    {
      id: "2",
      dbId: 502,
      title: "Backend Engineer",
      description: "Build scalable APIs with Node.js, PostgreSQL, and GraphQL.",
      hasFullDescription: true,
      extractedSkills: [],
    },
    {
      id: "3",
      dbId: 503,
      title: "Snippet Role",
      description: "Looking for Python developer",
      hasFullDescription: false,
      extractedSkills: [],
    },
  ];

  const result = await skillService.analyzeJobsSkillGaps({
    analysis: {
      skills: ["ReactJS", "Node.js"],
      keywords: ["REST APIs"],
    },
    jobs,
    enableLlm: true,
    llmBatchFn: async (batch) => {
      llmBatchCalls += 1;
      assert.equal(batch.length, 1);
      assert.equal(batch[0].id, "2");
      return new Map([[0, ["Redis", "PostgreSQL"]]]);
    },
  });

  assert.equal(llmBatchCalls, 1);
  assert.equal(dbUpdates.length, 2); // Job 502 and Job 503 persisted

  // Job 1 reused cached skills
  assert.equal(result[0].skillGap.extractionSource, "cached");
  assert.deepEqual(result[0].skillGap.matchedSkills, ["React"]);
  assert.deepEqual(result[0].skillGap.missingSkills, ["TypeScript"]);
  assert.equal(result[0].extractedSkills, undefined);

  // Job 2 merged taxonomy (Node.js, PostgreSQL, GraphQL) + LLM (Redis)
  assert.equal(result[1].skillGap.extractionSource, "hybrid");
  assert.deepEqual(result[1].skillGap.matchedSkills, ["Node.js"]);
  assert.ok(result[1].skillGap.missingSkills.includes("PostgreSQL"));
  assert.ok(result[1].skillGap.missingSkills.includes("GraphQL"));
  assert.ok(result[1].skillGap.missingSkills.includes("Redis"));

  // Job 3 used taxonomy on snippet
  assert.equal(result[2].skillGap.extractionSource, "taxonomy");
  assert.deepEqual(result[2].skillGap.missingSkills, ["Python"]);

  // Verify graceful fallback when LLM throws
  const fallback = await skillService.analyzeJobsSkillGaps({
    analysis: { skills: ["Docker"], keywords: [] },
    jobs: [
      {
        id: "4",
        title: "DevOps Intern",
        description: "Docker and Kubernetes",
        hasFullDescription: true,
        extractedSkills: [],
      },
    ],
    enableLlm: true,
    llmBatchFn: async () => {
      throw new Error("Gemini quota exhausted");
    },
  });

  assert.equal(fallback[0].skillGap.extractionSource, "taxonomy");
  assert.deepEqual(fallback[0].skillGap.matchedSkills, ["Docker"]);
  assert.deepEqual(fallback[0].skillGap.missingSkills, ["Kubernetes"]);
});

test("extractSkillsFromText avoids false positives on next-generation, prose go, and language level C1/C2", () => {
  const { extractSkillsFromText } = require("../src/services/skill.service");

  const nonWebText =
    "Build next-generation hardware! We go on 2 company retreats a year. Go above and beyond. Deutsch C1/C2 required. Option C.";
  const falseExtracted = extractSkillsFromText(nonWebText);
  assert.equal(falseExtracted.includes("Next.js"), false);
  assert.equal(falseExtracted.includes("Go"), false);
  assert.equal(falseExtracted.includes("C"), false);

  const realTechText =
    "Senior engineer skilled in Next.js, Go, Python, and C, C++ systems programming.";
  const trueExtracted = extractSkillsFromText(realTechText);
  assert.ok(trueExtracted.includes("Next.js"));
  assert.ok(trueExtracted.includes("Go"));
  assert.ok(trueExtracted.includes("C"));
});
