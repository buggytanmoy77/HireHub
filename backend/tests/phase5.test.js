const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const { CURATED_SKILL_RESOURCES } = require("../src/data/learningResources");

function loadCourseServiceWithMockDb({
  seededRows = null,
  resumeRecord = null,
  jobListings = [],
} = {}) {
  const dbPath = path.resolve(__dirname, "../src/config/db.js");
  const courseServicePath = path.resolve(__dirname, "../src/services/course.service.js");
  const courseControllerPath = path.resolve(__dirname, "../src/controllers/course.controller.js");

  delete require.cache[dbPath];
  delete require.cache[courseServicePath];
  delete require.cache[courseControllerPath];

  const rows =
    seededRows ||
    CURATED_SKILL_RESOURCES.map((entry, idx) => ({
      id: idx + 1,
      slug: entry.slug,
      name: entry.name,
      aliases: entry.aliases,
      resources: entry.resources.map((r, rIdx) => ({
        id: idx * 100 + rIdx + 1,
        ...r,
      })),
    }));

  require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: {
      learningResource: {
        count: async () => rows.reduce((sum, s) => sum + s.resources.length, 0),
        createMany: async () => ({ count: 0 }),
      },
      skill: {
        upsert: async ({ create }) => ({ id: 1, ...create }),
        findMany: async ({ where } = {}) => {
          if (where?.slug?.in) {
            const set = new Set(where.slug.in);
            return rows.filter((r) => set.has(r.slug));
          }
          return rows;
        },
      },
      resume: {
        findUnique: async () => resumeRecord,
      },
      jobListing: {
        findMany: async () => jobListings,
      },
    },
  };

  return {
    courseService: require(courseServicePath),
    courseController: require(courseControllerPath),
  };
}

test("CURATED_SKILL_RESOURCES contains unique slugs and valid HTTPS URLs", () => {
  const slugs = new Set();
  assert.ok(CURATED_SKILL_RESOURCES.length >= 40);

  for (const entry of CURATED_SKILL_RESOURCES) {
    assert.ok(entry.slug && !slugs.has(entry.slug), `Duplicate slug: ${entry.slug}`);
    slugs.add(entry.slug);
    assert.ok(
      entry.resources.length >= 2,
      `Expected at least 2 resources for ${entry.slug}, found ${entry.resources.length}`
    );
    for (const res of entry.resources) {
      assert.ok(res.url.startsWith("https://"), `Invalid URL: ${res.url}`);
      assert.ok(
        ["playlist", "course", "documentation", "tutorial"].includes(res.type),
        `Unexpected type: ${res.type}`
      );
    }
  }
});

test("attachUpskillingToJobs maps missing skills (with aliases) to curated resources", async () => {
  const { courseService } = loadCourseServiceWithMockDb();

  const jobs = [
    {
      id: "1",
      title: "Backend Engineer",
      skillGap: {
        matchedSkills: ["Node.js"],
        missingSkills: ["k8s", "Postgres", "Kubernetes"],
      },
    },
  ];

  const enriched = await courseService.attachUpskillingToJobs(jobs);
  assert.equal(enriched[0].upskilling.length, 2);
  assert.deepEqual(
    enriched[0].upskilling.map((u) => u.slug),
    ["kubernetes", "postgresql"]
  );
  assert.ok(enriched[0].upskilling[0].resources.length >= 1);
});

test("listCuratedCatalog filters by query, type, difficulty, and skill slugs", async () => {
  const { courseService } = loadCourseServiceWithMockDb();

  const dockerDocs = await courseService.listCuratedCatalog({
    query: "docker",
    type: "documentation",
  });
  assert.equal(dockerDocs.totalSkills, 1);
  assert.equal(dockerDocs.skills[0].slug, "docker");
  assert.ok(dockerDocs.skills[0].resources.every((r) => r.type === "documentation"));

  const multi = await courseService.listCuratedCatalog({
    skills: "ReactJS,PostgreSQL",
  });
  assert.equal(multi.totalSkills, 2);

  const playlistsOnly = await courseService.listCuratedCatalog({
    type: "playlist",
    free: true,
  });
  assert.ok(playlistsOnly.totalSkills >= 10);
  assert.ok(playlistsOnly.typeCounts.playlist >= 10);
  assert.ok(playlistsOnly.freeCount >= 40);
  assert.ok(
    playlistsOnly.skills.every((s) =>
      s.resources.every((r) => r.type === "playlist" && r.isFree)
    )
  );
});

test("getPersonalizedCoursesForUser ranks missing skills by demand across stored jobs", async () => {
  const { courseService, courseController } = loadCourseServiceWithMockDb({
    resumeRecord: {
      id: 10,
      analysis: {
        skills: ["Node.js", "JavaScript"],
        keywords: ["REST APIs"],
        suitableRoles: [{ role: "Backend Developer" }],
      },
    },
    jobListings: [
      { extractedSkills: ["Node.js", "Docker", "PostgreSQL"] },
      { extractedSkills: ["Node.js", "Docker", "Redis"] },
      { extractedSkills: ["Docker", "Kubernetes"] },
    ],
  });

  const roadmap = await courseService.getPersonalizedCoursesForUser(42);
  assert.equal(roadmap.hasResume, true);
  assert.equal(roadmap.recommendedPaths[0].slug, "docker");
  assert.equal(roadmap.recommendedPaths[0].demandCount, 3);

  const res = {
    statusCode: 200,
    body: null,
    status(c) {
      this.statusCode = c;
      return this;
    },
    json(b) {
      this.body = b;
      return this;
    },
  };
  await courseController.getRecommendedCourses({ user: { id: 42 } }, res);
  assert.equal(res.statusCode, 200);
  assert.equal(res.body.recommendedPaths[0].slug, "docker");
});
