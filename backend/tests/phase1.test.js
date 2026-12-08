const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

const sampleAnalysis = {
  summary: "Final-year ECE student with Node.js and React experience.",
  experienceLevel: "internship",
  jobType: ["internship", "entry-level"],
  preferredLocations: ["Bengaluru", "Remote"],
  workPreference: "hybrid",
  skills: ["Node.js", "Express", "PostgreSQL", "React"],
  keywords: ["Backend", "REST API", "Prisma"],
  education: ["B.Tech ECE, NIT Silchar"],
  experience: [{ role: "ML Intern", company: "IIT Guwahati", duration: "2 months" }],
  suitableRoles: [{ role: "Backend Intern", reason: "Built Express & Prisma APIs" }],
  searchQueries: ["Node.js Backend Intern", "Full Stack Intern React Node.js"],
};

function loadWithMocks({ cachedRecord = null, profileLocation = null, resume = null } = {}) {
  let geminiCalls = 0;
  let upsertedPayload = null;
  let lastJobSearchArgs = null;

  const dbPath = path.resolve(__dirname, "../src/config/db.js");
  const genaiPath = require.resolve("@google/genai");
  const aiServicePath = path.resolve(__dirname, "../src/services/ai.service.js");
  const jobServicePath = path.resolve(__dirname, "../src/services/job.service.js");
  const aiControllerPath = path.resolve(__dirname, "../src/controllers/ai.controller.js");
  const jobControllerPath = path.resolve(__dirname, "../src/controllers/job.controller.js");

  for (const p of [dbPath, genaiPath, aiServicePath, jobServicePath, aiControllerPath, jobControllerPath]) {
    delete require.cache[p];
  }

  require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: {
      resumeAnalysis: {
        findUnique: async () => cachedRecord,
        upsert: async ({ create }) => {
          upsertedPayload = create;
          return create;
        },
      },
      resume: {
        findUnique: async () => resume,
      },
      profile: {
        findUnique: async () => (profileLocation !== null ? { location: profileLocation } : null),
      },
    },
  };

  require.cache[genaiPath] = {
    id: genaiPath,
    filename: genaiPath,
    loaded: true,
    exports: {
      GoogleGenAI: class {
        constructor() {
          this.interactions = {
            create: async () => {
              geminiCalls += 1;
              return { output_text: JSON.stringify(sampleAnalysis) };
            },
          };
        }
      },
    },
  };

  require.cache[jobServicePath] = {
    id: jobServicePath,
    filename: jobServicePath,
    loaded: true,
    exports: {
      searchJobsForQueries: async (args) => {
        lastJobSearchArgs = args;
        return {
          queries: args.queries,
          totalCount: 1,
          jobs: [{ id: "1", title: "Backend Intern", company: "Acme", location: args.location }],
        };
      },
    },
  };

  const aiService = require(aiServicePath);
  const aiController = require(aiControllerPath);
  const jobController = require(jobControllerPath);

  return {
    aiService,
    aiController,
    jobController,
    getState: () => ({ geminiCalls, upsertedPayload, lastJobSearchArgs }),
  };
}

function createMockRes() {
  const res = {
    statusCode: 200,
    body: null,
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(payload) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

test("getOrCreateResumeAnalysis returns cached analysis when resumeUpdatedAt matches", async () => {
  const updatedAt = new Date("2026-12-01T10:00:00.000Z");
  const { aiService, getState } = loadWithMocks({
    cachedRecord: {
      id: 1,
      resumeId: 10,
      resumeUpdatedAt: updatedAt,
      ...sampleAnalysis,
    },
  });

  const result = await aiService.getOrCreateResumeAnalysis({
    id: 10,
    extractedText: "Sample resume text",
    updatedAt,
  });

  assert.equal(result.cached, true);
  assert.equal(getState().geminiCalls, 0);
  assert.deepEqual(result.analysis.skills, sampleAnalysis.skills);
});

test("getOrCreateResumeAnalysis refreshes when resumeUpdatedAt is newer than cache", async () => {
  const oldDate = new Date("2026-12-01T10:00:00.000Z");
  const newDate = new Date("2026-12-07T10:00:00.000Z");
  const { aiService, getState } = loadWithMocks({
    cachedRecord: {
      id: 1,
      resumeId: 10,
      resumeUpdatedAt: oldDate,
      ...sampleAnalysis,
    },
  });

  const result = await aiService.getOrCreateResumeAnalysis({
    id: 10,
    extractedText: "Updated resume text",
    updatedAt: newDate,
  });

  assert.equal(result.cached, false);
  assert.equal(getState().geminiCalls, 1);
  assert.equal(getState().upsertedPayload.resumeId, 10);
});

test("getRecommendedJobs resolves preferred location from resume analysis before fallback", async () => {
  const updatedAt = new Date("2026-12-01T10:00:00.000Z");
  const { jobController, getState } = loadWithMocks({
    resume: { id: 10, extractedText: "Resume text", updatedAt },
    cachedRecord: { id: 1, resumeId: 10, resumeUpdatedAt: updatedAt, ...sampleAnalysis },
    profileLocation: "Hyderabad",
  });

  const req = { user: { id: 42 }, query: {} };
  const res = createMockRes();
  await jobController.getRecommendedJobs(req, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.location, "Bengaluru");
  assert.equal(res.body.analysisCached, true);
  assert.equal(getState().lastJobSearchArgs.location, "Bengaluru");
  assert.equal(getState().geminiCalls, 0);
});

test("getRecommendedJobs falls back to profile location and query override works", async () => {
  const updatedAt = new Date("2026-12-01T10:00:00.000Z");
  const noLocationAnalysis = { ...sampleAnalysis, preferredLocations: [] };
  const { jobController } = loadWithMocks({
    resume: { id: 10, extractedText: "Resume text", updatedAt },
    cachedRecord: { id: 1, resumeId: 10, resumeUpdatedAt: updatedAt, ...noLocationAnalysis },
    profileLocation: "Hyderabad",
  });

  const resProfile = createMockRes();
  await jobController.getRecommendedJobs({ user: { id: 42 }, query: {} }, resProfile);
  assert.equal(resProfile.body.location, "Hyderabad");

  const resQuery = createMockRes();
  await jobController.getRecommendedJobs({ user: { id: 42 }, query: { location: "Pune" } }, resQuery);
  assert.equal(resQuery.body.location, "Pune");
});

test("analyzeUserResume returns cached flag from getOrCreateResumeAnalysis", async () => {
  const updatedAt = new Date("2026-12-01T10:00:00.000Z");
  const { aiController } = loadWithMocks({
    resume: { id: 10, extractedText: "Resume text", updatedAt },
    cachedRecord: { id: 1, resumeId: 10, resumeUpdatedAt: updatedAt, ...sampleAnalysis },
  });

  const res = createMockRes();
  await aiController.analyzeUserResume({ user: { id: 42 }, query: {} }, res);

  assert.equal(res.statusCode, 200);
  assert.equal(res.body.cached, true);
  assert.equal(res.body.analysis.experienceLevel, "internship");
});

test("getMyResume returns null when absent and returns saved resume with analysis when present", async () => {
  const dbPath = path.resolve(__dirname, "../src/config/db.js");
  const ikPath = path.resolve(__dirname, "../src/config/imagekit.js");
  const resumeCtrlPath = path.resolve(__dirname, "../src/controllers/resume.controller.js");

  for (const p of [dbPath, ikPath, resumeCtrlPath]) {
    delete require.cache[p];
  }

  let storedResume = null;
  require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: {
      resume: {
        findUnique: async () => storedResume,
      },
    },
  };
  require.cache[ikPath] = {
    id: ikPath,
    filename: ikPath,
    loaded: true,
    exports: {},
  };

  const resumeController = require(resumeCtrlPath);

  const emptyRes = createMockRes();
  await resumeController.getMyResume({ user: { id: 42 } }, emptyRes);
  assert.equal(emptyRes.statusCode, 200);
  assert.equal(emptyRes.body.resume, null);

  storedResume = {
    id: 10,
    fileName: "tanmoy-cv.pdf",
    fileUrl: "https://ik.imagekit.io/demo/tanmoy-cv.pdf",
    updatedAt: new Date("2026-12-01T10:00:00.000Z"),
    analysis: {
      summary: sampleAnalysis.summary,
      skills: sampleAnalysis.skills,
    },
  };

  const foundRes = createMockRes();
  await resumeController.getMyResume({ user: { id: 42 } }, foundRes);
  assert.equal(foundRes.statusCode, 200);
  assert.equal(foundRes.body.resume.fileName, "tanmoy-cv.pdf");
  assert.deepEqual(foundRes.body.resume.analysis.skills, sampleAnalysis.skills);
});
