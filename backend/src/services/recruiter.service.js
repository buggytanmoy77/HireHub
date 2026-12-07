const crypto = require("node:crypto");
const prisma = require("../config/db");
const { cleanDescription } = require("./providers/normalize");
const { extractSkillsFromText } = require("./skill.service");
const { embedText, buildJobEmbeddingText } = require("./embedding.service");
const { APPLICATION_STATUSES } = require("./application.service");

const createInternalJob = async (
  recruiterId,
  { title, company, location, salary, type, description } = {}
) => {
  const cleanTitle = cleanDescription(title || "");
  const cleanCompany = cleanDescription(company || "");
  const cleanBody = cleanDescription(description || "");

  if (!cleanTitle || !cleanCompany || !cleanBody) {
    const err = new Error("Title, company, and description are required");
    err.statusCode = 400;
    throw err;
  }

  const cleanLocation = location ? String(location).trim() : "India";
  const cleanSalary = salary ? String(salary).trim() : null;
  const cleanType = type ? String(type).trim() : "Full-time";
  const dedupeKey = `internal-${recruiterId}-${crypto.randomUUID().slice(0, 12)}`;
  const extractedSkills = extractSkillsFromText(`${cleanTitle} ${cleanBody}`);

  let embedding = [];
  try {
    embedding = await embedText(
      buildJobEmbeddingText({
        title: cleanTitle,
        company: cleanCompany,
        type: cleanType,
        description: cleanBody,
      })
    );
  } catch {
    embedding = [];
  }

  const job = await prisma.jobListing.create({
    data: {
      dedupeKey,
      externalId: dedupeKey,
      source: "internal",
      postedById: recruiterId,
      title: cleanTitle,
      company: cleanCompany,
      location: cleanLocation,
      salary: cleanSalary,
      jobType: cleanType,
      description: cleanBody,
      hasFullDescription: true,
      url: null,
      extractedSkills,
      embedding,
      postedAt: new Date(),
    },
  });

  return job;
};

const listRecruiterJobs = async (recruiterId) => {
  const jobs = await prisma.jobListing.findMany({
    where: {
      postedById: recruiterId,
      source: "internal",
    },
    include: {
      applications: {
        include: {
          user: {
            select: {
              id: true,
              name: true,
              email: true,
            },
          },
        },
        orderBy: { createdAt: "desc" },
      },
    },
    orderBy: { fetchedAt: "desc" },
  });

  return jobs.map((job) => ({
    id: job.id,
    title: job.title,
    company: job.company,
    location: job.location,
    salary: job.salary,
    type: job.jobType,
    description: job.description,
    extractedSkills: job.extractedSkills,
    postedAt: job.postedAt || job.fetchedAt,
    applicantCount: job.applications.length,
    applications: job.applications.map((app) => ({
      id: app.id,
      status: app.status,
      coverNote: app.coverNote,
      resumeUrl: app.resumeUrl,
      appliedAt: app.appliedAt || app.createdAt,
      candidate: app.user,
    })),
  }));
};

const updateApplicantStatus = async (recruiterId, applicationId, { status } = {}) => {
  const nextStatus = String(status || "").toUpperCase();
  if (!APPLICATION_STATUSES.includes(nextStatus) || nextStatus === "SAVED") {
    const err = new Error(
      "Status must be one of APPLIED, UNDER_REVIEW, INTERVIEW, OFFER, REJECTED"
    );
    err.statusCode = 400;
    throw err;
  }

  const existing = await prisma.application.findUnique({
    where: { id: Number(applicationId) },
    include: {
      jobListing: {
        select: { postedById: true },
      },
    },
  });

  if (!existing || existing.jobListing?.postedById !== recruiterId) {
    const err = new Error("Application not found for your postings");
    err.statusCode = 404;
    throw err;
  }

  const updated = await prisma.application.update({
    where: { id: existing.id },
    data: { status: nextStatus },
  });

  return {
    id: updated.id,
    status: updated.status,
    updatedAt: updated.updatedAt,
  };
};

module.exports = {
  createInternalJob,
  listRecruiterJobs,
  updateApplicantStatus,
};
