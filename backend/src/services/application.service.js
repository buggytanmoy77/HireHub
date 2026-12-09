const { GoogleGenAI } = require("@google/genai");
const prisma = require("../config/db");
const { normalizeUrl } = require("./providers/normalize");

const APPLICATION_STATUSES = [
  "SAVED",
  "APPLIED",
  "UNDER_REVIEW",
  "INTERVIEW",
  "OFFER",
  "REJECTED",
];

const JOB_LISTING_INCLUDE = {
  jobListing: {
    select: {
      description: true,
      salary: true,
      jobType: true,
      extractedSkills: true,
    },
  },
};

const formatApplication = (app) => ({
  id: app.id,
  jobListingId: app.jobListingId,
  jobTitle: app.jobTitle,
  company: app.company,
  location: app.location,
  jobUrl: app.jobUrl,
  source: app.source,
  isDirectInternal: app.source === "internal",
  status: app.status,
  coverNote: app.coverNote,
  resumeUrl: app.resumeUrl,
  notes: app.notes,
  appliedAt: app.appliedAt,
  createdAt: app.createdAt,
  updatedAt: app.updatedAt,
  ...(app.jobListing
    ? {
        jobDescription: app.jobListing.description || null,
        jobSalary: app.jobListing.salary || null,
        jobType: app.jobListing.jobType || null,
        jobSkills: Array.isArray(app.jobListing.extractedSkills)
          ? app.jobListing.extractedSkills
          : [],
      }
    : {}),
});

const buildCounts = (apps) => {
  const counts = {
    ALL: apps.length,
    SAVED: 0,
    APPLIED: 0,
    UNDER_REVIEW: 0,
    INTERVIEW: 0,
    OFFER: 0,
    REJECTED: 0,
  };
  for (const app of apps) {
    if (Object.hasOwn(counts, app.status)) {
      counts[app.status] += 1;
    }
  }
  return counts;
};

const listApplicationsForUser = async (userId, { status } = {}) => {
  const allApps = await prisma.application.findMany({
    where: { userId },
    orderBy: { updatedAt: "desc" },
    include: JOB_LISTING_INCLUDE,
  });

  const counts = buildCounts(allApps);
  const statusFilter =
    status && APPLICATION_STATUSES.includes(String(status).toUpperCase())
      ? String(status).toUpperCase()
      : null;

  const filtered = statusFilter
    ? allApps.filter((a) => a.status === statusFilter)
    : allApps;

  return {
    counts,
    applications: filtered.map(formatApplication),
  };
};

const upsertTrackedApplication = async (userId, payload = {}) => {
  const requestedStatus = String(payload.status || "SAVED").toUpperCase();
  if (!APPLICATION_STATUSES.includes(requestedStatus)) {
    const err = new Error("Invalid application status");
    err.statusCode = 400;
    throw err;
  }

  let listing = null;
  if (payload.jobListingId) {
    listing = await prisma.jobListing.findUnique({
      where: { id: Number(payload.jobListingId) },
    });
    if (!listing) {
      const err = new Error("Job listing not found");
      err.statusCode = 404;
      throw err;
    }
  }

  const jobTitle = (listing?.title || payload.jobTitle || "").trim();
  if (!jobTitle) {
    const err = new Error("Job title is required");
    err.statusCode = 400;
    throw err;
  }

  const source = listing?.source || payload.source || "external";
  const jobUrl = normalizeUrl(listing?.url || payload.jobUrl) || payload.jobUrl || null;
  const company = listing?.company || payload.company || null;
  const location = listing?.location || payload.location || null;

  // For direct internal applications, snapshot user's uploaded resume if present
  let resumeUrl = null;
  if (requestedStatus === "APPLIED") {
    const resume = await prisma.resume.findUnique({
      where: { userId },
      select: { fileUrl: true },
    });
    if (source === "internal" && !resume?.fileUrl) {
      const err = new Error("Please upload your resume before applying directly.");
      err.statusCode = 400;
      throw err;
    }
    resumeUrl = resume?.fileUrl || null;
  }

  let existing = null;
  if (listing?.id) {
    existing = await prisma.application.findUnique({
      where: {
        userId_jobListingId: {
          userId,
          jobListingId: listing.id,
        },
      },
    });
  } else if (jobUrl) {
    existing = await prisma.application.findFirst({
      where: { userId, jobUrl },
    });
  }

  if (existing) {
    // Prevent candidate from overriding recruiter-controlled review statuses on internal postings
    const isInternalManaged =
      existing.source === "internal" &&
      ["UNDER_REVIEW", "INTERVIEW", "OFFER", "REJECTED"].includes(existing.status);

    const nextStatus = isInternalManaged ? existing.status : requestedStatus;
    const updated = await prisma.application.update({
      where: { id: existing.id },
      data: {
        status: nextStatus,
        coverNote:
          payload.coverNote !== undefined ? payload.coverNote : existing.coverNote,
        notes: payload.notes !== undefined ? payload.notes : existing.notes,
        resumeUrl: resumeUrl || existing.resumeUrl,
        appliedAt:
          nextStatus !== "SAVED" && !existing.appliedAt
            ? new Date()
            : existing.appliedAt,
      },
      include: JOB_LISTING_INCLUDE,
    });
    return { application: formatApplication(updated), created: false };
  }

  const created = await prisma.application.create({
    data: {
      userId,
      jobListingId: listing?.id || null,
      jobTitle,
      company,
      location,
      jobUrl,
      source,
      status: requestedStatus,
      coverNote: payload.coverNote || null,
      resumeUrl,
      notes: payload.notes || null,
      appliedAt: requestedStatus !== "SAVED" ? new Date() : null,
    },
    include: JOB_LISTING_INCLUDE,
  });

  return { application: formatApplication(created), created: true };
};

const updateApplication = async (userId, applicationId, updates = {}) => {
  const existing = await prisma.application.findUnique({
    where: { id: Number(applicationId) },
  });

  if (!existing || existing.userId !== userId) {
    const err = new Error("Application not found");
    err.statusCode = 404;
    throw err;
  }

  let nextStatus = existing.status;
  if (updates.status !== undefined) {
    const candidateStatus = String(updates.status).toUpperCase();
    if (!APPLICATION_STATUSES.includes(candidateStatus)) {
      const err = new Error("Invalid application status");
      err.statusCode = 400;
      throw err;
    }
    if (existing.source === "internal" && candidateStatus !== existing.status) {
      const err = new Error(
        "Status for HireHub Direct applications is managed by the recruiter."
      );
      err.statusCode = 403;
      throw err;
    }
    nextStatus = candidateStatus;
  }

  const updated = await prisma.application.update({
    where: { id: existing.id },
    data: {
      status: nextStatus,
      notes: updates.notes !== undefined ? updates.notes : existing.notes,
      coverNote:
        updates.coverNote !== undefined ? updates.coverNote : existing.coverNote,
      appliedAt:
        nextStatus !== "SAVED" && !existing.appliedAt
          ? new Date()
          : existing.appliedAt,
    },
    include: JOB_LISTING_INCLUDE,
  });

  return formatApplication(updated);
};

const deleteApplication = async (userId, applicationId) => {
  const existing = await prisma.application.findUnique({
    where: { id: Number(applicationId) },
  });

  if (!existing || existing.userId !== userId) {
    const err = new Error("Application not found");
    err.statusCode = 404;
    throw err;
  }

  await prisma.application.delete({
    where: { id: existing.id },
  });

  return { deletedId: existing.id };
};

/**
 * Attach existing Application status onto recommended jobs for a user in 1 query.
 */
const attachTrackedStatusToJobs = async (userId, jobs = []) => {
  if (!userId || !Array.isArray(jobs) || jobs.length === 0) {
    return jobs;
  }

  try {
    const apps = await prisma.application.findMany({
      where: { userId },
      select: {
        id: true,
        jobListingId: true,
        jobUrl: true,
        status: true,
        appliedAt: true,
      },
    });

    const byDbId = new Map();
    const byUrl = new Map();
    for (const app of apps) {
      if (app.jobListingId) byDbId.set(app.jobListingId, app);
      if (app.jobUrl) byUrl.set(app.jobUrl, app);
    }

    return jobs.map((job) => {
      const match =
        (job.dbId && byDbId.get(job.dbId)) ||
        (job.url && byUrl.get(job.url)) ||
        null;
      return {
        ...job,
        userApplication: match
          ? {
              id: match.id,
              status: match.status,
              appliedAt: match.appliedAt,
            }
          : null,
      };
    });
  } catch (error) {
    console.error("Failed attaching tracked applications:", error.message);
    return jobs;
  }
};

/**
 * Draft a concise 3-4 sentence tailored cover note from the candidate's resume analysis.
 */
const generateCoverPitch = async ({
  userId,
  jobTitle,
  company,
  description = "",
  matchedSkills = [],
}) => {
  if (!jobTitle) {
    const err = new Error("Job title is required");
    err.statusCode = 400;
    throw err;
  }

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      name: true,
      resume: {
        select: {
          analysis: {
            select: {
              summary: true,
              skills: true,
              experienceLevel: true,
            },
          },
        },
      },
    },
  });

  const analysis = user?.resume?.analysis;
  const candidateName = user?.name || "Candidate";
  const highlightSkills =
    matchedSkills.length > 0
      ? matchedSkills.slice(0, 5)
      : (analysis?.skills || []).slice(0, 5);

  const buildFallbackPitch = () => {
    const skillText =
      highlightSkills.length > 0
        ? `with hands-on experience in ${highlightSkills.join(", ")}`
        : "with a strong engineering foundation";
    const summaryLine = analysis?.summary
      ? `${analysis.summary} `
      : "";
    return `Dear Hiring Team${company ? ` at ${company}` : ""},\n\nI am excited to apply for the ${jobTitle} position${company ? ` at ${company}` : ""}. ${summaryLine}I bring practical project experience ${skillText}, and I am eager to contribute to your engineering team.\n\nBest regards,\n${candidateName}`;
  };

  if (!process.env.GEMINI_API_KEY) {
    return { pitch: buildFallbackPitch(), source: "template" };
  }

  try {
    const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
    const prompt = `
Write a concise, genuine 3-4 sentence cover note for a candidate applying to a job.
Do not invent experience or skills not listed. Keep it professional and ready to send.

Candidate Name: ${candidateName}
Candidate Summary: ${analysis?.summary || "Early-career software/engineering candidate"}
Candidate Skills: ${(analysis?.skills || []).join(", ") || "Software Engineering"}
Target Role: ${jobTitle}
Company: ${company || "Hiring Team"}
Matched Skills: ${highlightSkills.join(", ")}
Job Snippet: ${String(description || "").slice(0, 800)}
`;
    const response = await ai.interactions.create({
      model: "gemini-3.5-flash-lite",
      input: prompt,
    });
    const text = (response.output_text || "").trim();
    if (text) {
      return { pitch: text, source: "ai" };
    }
  } catch (error) {
    console.error("AI pitch generation failed, using template:", error.message);
  }

  return { pitch: buildFallbackPitch(), source: "template" };
};

module.exports = {
  APPLICATION_STATUSES,
  listApplicationsForUser,
  upsertTrackedApplication,
  updateApplication,
  deleteApplication,
  attachTrackedStatusToJobs,
  generateCoverPitch,
};
