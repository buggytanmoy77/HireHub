const test = require("node:test");
const assert = require("node:assert/strict");
const path = require("node:path");

function loadPhase6WithMockDb({
  users = [],
  resumes = [],
  jobListings = [],
  applications = [],
} = {}) {
  const dbPath = path.resolve(__dirname, "../src/config/db.js");
  const appServicePath = path.resolve(__dirname, "../src/services/application.service.js");
  const recServicePath = path.resolve(__dirname, "../src/services/recruiter.service.js");
  const roleMwPath = path.resolve(__dirname, "../src/middlewares/role.middleware.js");

  for (const p of [dbPath, appServicePath, recServicePath, roleMwPath]) {
    delete require.cache[p];
  }

  let nextAppId = 1;
  let nextJobId = 100;

  require.cache[dbPath] = {
    id: dbPath,
    filename: dbPath,
    loaded: true,
    exports: {
      user: {
        findUnique: async ({ where }) =>
          users.find((u) => u.id === where.id) || null,
      },
      resume: {
        findUnique: async ({ where }) =>
          resumes.find((r) => r.userId === where.userId) || null,
      },
      jobListing: {
        findUnique: async ({ where }) =>
          jobListings.find((j) => j.id === where.id) || null,
        create: async ({ data }) => {
          const row = {
            id: nextJobId++,
            fetchedAt: new Date(),
            ...data,
          };
          jobListings.push(row);
          return row;
        },
        findMany: async ({ where } = {}) =>
          jobListings.filter(
            (j) =>
              (!where?.postedById || j.postedById === where.postedById) &&
              (!where?.source || j.source === where.source)
          ),
      },
      application: {
        findMany: async ({ where } = {}) =>
          applications
            .filter((a) => !where?.userId || a.userId === where.userId)
            .map((a) => ({
              ...a,
              jobListing:
                jobListings.find((j) => j.id === a.jobListingId) || null,
            })),
        findUnique: async ({ where }) => {
          if (where.id) {
            const found = applications.find((a) => a.id === where.id);
            if (!found) return null;
            return {
              ...found,
              jobListing:
                jobListings.find((j) => j.id === found.jobListingId) || null,
            };
          }
          if (where.userId_jobListingId) {
            return (
              applications.find(
                (a) =>
                  a.userId === where.userId_jobListingId.userId &&
                  a.jobListingId === where.userId_jobListingId.jobListingId
              ) || null
            );
          }
          return null;
        },
        findFirst: async ({ where }) =>
          applications.find(
            (a) => a.userId === where.userId && a.jobUrl === where.jobUrl
          ) || null,
        create: async ({ data }) => {
          const row = {
            id: nextAppId++,
            createdAt: new Date(),
            updatedAt: new Date(),
            ...data,
          };
          applications.push(row);
          return {
            ...row,
            jobListing:
              jobListings.find((j) => j.id === row.jobListingId) || null,
          };
        },
        update: async ({ where, data }) => {
          const idx = applications.findIndex((a) => a.id === where.id);
          if (idx === -1) return null;
          applications[idx] = {
            ...applications[idx],
            ...data,
            updatedAt: new Date(),
          };
          return {
            ...applications[idx],
            jobListing:
              jobListings.find((j) => j.id === applications[idx].jobListingId) ||
              null,
          };
        },
        delete: async ({ where }) => {
          const idx = applications.findIndex((a) => a.id === where.id);
          if (idx !== -1) applications.splice(idx, 1);
          return { id: where.id };
        },
      },
    },
  };

  return {
    appService: require(appServicePath),
    recService: require(recServicePath),
    roleMw: require(roleMwPath),
    state: { applications, jobListings },
  };
}

test("upsertTrackedApplication saves, deduplicates, and updates external applications", async () => {
  const { appService, state } = loadPhase6WithMockDb({
    resumes: [{ userId: 1, fileUrl: "https://cdn.example/resume.pdf" }],
  });

  const saved = await appService.upsertTrackedApplication(1, {
    jobTitle: "Backend Intern",
    company: "Acme",
    jobUrl: "https://example.com/jobs/1?utm_source=jooble",
    source: "jooble",
    status: "SAVED",
  });
  assert.equal(saved.created, true);
  assert.equal(saved.application.status, "SAVED");
  assert.equal(saved.application.appliedAt, null);

  // Applying to the same normalized URL updates the existing record instead of duplicating
  const applied = await appService.upsertTrackedApplication(1, {
    jobTitle: "Backend Intern",
    company: "Acme",
    jobUrl: "https://example.com/jobs/1",
    source: "jooble",
    status: "APPLIED",
  });
  assert.equal(applied.created, false);
  assert.equal(state.applications.length, 1);
  assert.equal(applied.application.status, "APPLIED");
  assert.ok(applied.application.appliedAt);

  const list = await appService.listApplicationsForUser(1);
  assert.equal(list.counts.ALL, 1);
  assert.equal(list.counts.APPLIED, 1);
});

test("direct internal application requires resume, attaches resumeUrl, and locks recruiter status", async () => {
  const { appService, recService } = loadPhase6WithMockDb({
    users: [
      { id: 1, name: "Student", email: "s@nit.ac.in", role: "CANDIDATE" },
      { id: 2, name: "Recruiter", email: "r@acme.com", role: "RECRUITER" },
      { id: 3, name: "Other Recruiter", email: "other@co.com", role: "RECRUITER" },
    ],
    resumes: [{ userId: 1, fileUrl: "https://cdn.example/student-cv.pdf" }],
    jobListings: [
      {
        id: 55,
        source: "internal",
        postedById: 2,
        title: "Full Stack Intern",
        company: "Acme",
        location: "Bengaluru",
        description: "Node.js and React",
      },
    ],
  });

  // Student without resume cannot direct-apply
  await assert.rejects(
    () =>
      appService.upsertTrackedApplication(99, {
        jobListingId: 55,
        status: "APPLIED",
      }),
    (err) => err.statusCode === 400
  );

  // Student saves internal job first, then transitions SAVED -> APPLIED via upsert
  const savedInternal = await appService.upsertTrackedApplication(1, {
    jobListingId: 55,
    status: "SAVED",
  });
  assert.equal(savedInternal.application.status, "SAVED");
  assert.equal(savedInternal.application.jobDescription, "Node.js and React");

  // Student with resume applies directly (upgrades SAVED -> APPLIED)
  const direct = await appService.upsertTrackedApplication(1, {
    jobListingId: 55,
    status: "APPLIED",
    coverNote: "Built HireHub with Node.js & React.",
  });
  assert.equal(direct.created, false);
  assert.equal(direct.application.status, "APPLIED");
  assert.equal(direct.application.isDirectInternal, true);
  assert.equal(direct.application.resumeUrl, "https://cdn.example/student-cv.pdf");

  // Unrelated recruiter cannot update applicant status
  await assert.rejects(
    () => recService.updateApplicantStatus(3, direct.application.id, { status: "INTERVIEW" }),
    (err) => err.statusCode === 404
  );

  // Owning recruiter moves candidate to INTERVIEW
  const reviewed = await recService.updateApplicantStatus(
    2,
    direct.application.id,
    { status: "INTERVIEW" }
  );
  assert.equal(reviewed.status, "INTERVIEW");

  // Candidate cannot manually override recruiter-managed status
  await assert.rejects(
    () => appService.updateApplication(1, direct.application.id, { status: "OFFER" }),
    (err) => err.statusCode === 403
  );

  // Candidate can still save personal notes on internal application
  const noted = await appService.updateApplication(1, direct.application.id, {
    notes: "Technical round on Friday",
  });
  assert.equal(noted.notes, "Technical round on Friday");
});

test("createInternalJob extracts skills and requireRecruiter enforces RECRUITER role", async () => {
  const { recService, roleMw } = loadPhase6WithMockDb({
    users: [
      { id: 1, role: "CANDIDATE" },
      { id: 2, role: "RECRUITER" },
    ],
  });

  const job = await recService.createInternalJob(2, {
    title: "Backend Intern",
    company: "Campus Lab",
    location: "Guwahati",
    description: "Looking for Node.js, PostgreSQL, and Docker skills.",
  });
  assert.equal(job.source, "internal");
  assert.equal(job.hasFullDescription, true);
  assert.ok(job.extractedSkills.includes("Node.js"));
  assert.ok(job.extractedSkills.includes("PostgreSQL"));

  let nextCalled = false;
  const candidateRes = {
    statusCode: 200,
    status(c) {
      this.statusCode = c;
      return this;
    },
    json() {
      return this;
    },
  };
  await roleMw.requireRecruiter(
    { user: { id: 1 } },
    candidateRes,
    () => {
      nextCalled = true;
    }
  );
  assert.equal(candidateRes.statusCode, 403);
  assert.equal(nextCalled, false);

  await roleMw.requireRecruiter(
    { user: { id: 2 } },
    candidateRes,
    () => {
      nextCalled = true;
    }
  );
  assert.equal(nextCalled, true);

  // Recruiter must be blocked from candidate-only routes
  let candidateNext = false;
  const recruiterBlockedRes = {
    statusCode: 200,
    status(c) {
      this.statusCode = c;
      return this;
    },
    json() {
      return this;
    },
  };
  await roleMw.requireCandidate(
    { user: { id: 2 } },
    recruiterBlockedRes,
    () => {
      candidateNext = true;
    }
  );
  assert.equal(recruiterBlockedRes.statusCode, 403);
  assert.equal(candidateNext, false);

  await roleMw.requireCandidate(
    { user: { id: 1 } },
    recruiterBlockedRes,
    () => {
      candidateNext = true;
    }
  );
  assert.equal(candidateNext, true);
});

test("attachTrackedStatusToJobs maps tracked applications and generateCoverPitch returns template fallback", async () => {
  const prevKey = process.env.GEMINI_API_KEY;
  delete process.env.GEMINI_API_KEY;

  try {
    const { appService } = loadPhase6WithMockDb({
      users: [{ id: 1, name: "Tanmoy" }],
      applications: [
        {
          id: 7,
          userId: 1,
          jobListingId: 101,
          jobUrl: null,
          status: "INTERVIEW",
          appliedAt: new Date("2026-12-05T00:00:00Z"),
        },
      ],
    });

    const jobs = await appService.attachTrackedStatusToJobs(1, [
      { id: "1", dbId: 101, title: "ML Intern" },
      { id: "2", dbId: 102, title: "Cloud Intern" },
    ]);
    assert.equal(jobs[0].userApplication.status, "INTERVIEW");
    assert.equal(jobs[1].userApplication, null);

    const pitch = await appService.generateCoverPitch({
      userId: 1,
      jobTitle: "Backend Engineer",
      company: "Acme",
      matchedSkills: ["Node.js", "PostgreSQL"],
    });
    assert.equal(pitch.source, "template");
    assert.ok(pitch.pitch.includes("Backend Engineer"));
    assert.ok(pitch.pitch.includes("Tanmoy"));
  } finally {
    if (prevKey !== undefined) process.env.GEMINI_API_KEY = prevKey;
  }
});
