const prisma = require("../config/db");
const { CURATED_SKILL_RESOURCES } = require("../data/learningResources");
const { normalizeSkill, computeSkillGap } = require("./skill.service");

let seedInFlight = null;

const CURATED_BY_SLUG = new Map(
  CURATED_SKILL_RESOURCES.map((entry) => [entry.slug, entry])
);

const formatResource = (resource) => ({
  id: resource.id || null,
  title: resource.title,
  url: resource.url,
  provider: resource.provider,
  type: resource.type,
  difficulty: resource.difficulty,
  isFree: Boolean(resource.isFree),
});

const EXPECTED_RESOURCES_COUNT = CURATED_SKILL_RESOURCES.reduce(
  (sum, entry) => sum + entry.resources.length,
  0
);

/**
 * Idempotently seed Skill and LearningResource tables from CURATED_SKILL_RESOURCES.
 */
const ensureSeededResources = async ({ force = false } = {}) => {
  if (seedInFlight) {
    return seedInFlight;
  }

  seedInFlight = (async () => {
    try {
      if (!force && prisma?.learningResource?.count) {
        const existingCount = await prisma.learningResource.count();
        if (existingCount >= EXPECTED_RESOURCES_COUNT) {
          return { skipped: true, resourcesCount: existingCount };
        }
      }

      let skillsCount = 0;
      let resourcesCount = 0;

      for (const entry of CURATED_SKILL_RESOURCES) {
        const skill = await prisma.skill.upsert({
          where: { slug: entry.slug },
          update: {
            name: entry.name,
            aliases: entry.aliases || [],
          },
          create: {
            slug: entry.slug,
            name: entry.name,
            aliases: entry.aliases || [],
          },
        });
        skillsCount += 1;

        if (entry.resources.length > 0) {
          await prisma.learningResource.createMany({
            data: entry.resources.map((r) => ({
              skillId: skill.id,
              title: r.title,
              url: r.url,
              provider: r.provider,
              type: r.type,
              difficulty: r.difficulty || "beginner",
              isFree: r.isFree !== false,
            })),
            skipDuplicates: true,
          });
          resourcesCount += entry.resources.length;
        }
      }

      return { skipped: false, skillsCount, resourcesCount };
    } finally {
      seedInFlight = null;
    }
  })();

  return seedInFlight;
};

const loadSkillsBySlugs = async (slugs = []) => {
  const uniqueSlugs = [...new Set(slugs.filter(Boolean))];
  const map = new Map();
  if (uniqueSlugs.length === 0) return map;

  try {
    await ensureSeededResources();
    const rows = await prisma.skill.findMany({
      where: { slug: { in: uniqueSlugs } },
      include: { resources: true },
    });

    for (const row of rows) {
      if (row.resources?.length > 0) {
        map.set(row.slug, {
          skill: row.name,
          slug: row.slug,
          resources: row.resources.map(formatResource),
        });
      }
    }
    return map;
  } catch (error) {
    console.error("Failed loading skill resources from DB, using fallback:", error.message);
    for (const slug of uniqueSlugs) {
      const entry = CURATED_BY_SLUG.get(slug);
      if (entry) {
        map.set(slug, {
          skill: entry.name,
          slug: entry.slug,
          resources: entry.resources.map(formatResource),
        });
      }
    }
    return map;
  }
};

/**
 * Batch-attach curated upskilling pathways to jobs based on each job's missingSkills.
 */
const attachUpskillingToJobs = async (jobs = []) => {
  if (!Array.isArray(jobs) || jobs.length === 0) {
    return jobs;
  }

  const allMissing = [];
  for (const job of jobs) {
    const missing = job.skillGap?.missingSkills || [];
    for (const raw of missing) {
      allMissing.push(raw);
    }
  }

  if (allMissing.length === 0) {
    return jobs.map((job) => ({ ...job, upskilling: [] }));
  }

  const normalizedPairs = allMissing
    .map((raw) => ({ raw, ...normalizeSkill(raw) }))
    .filter((item) => item.slug);

  const resourceMap = await loadSkillsBySlugs(
    normalizedPairs.map((item) => item.slug)
  );

  return jobs.map((job) => {
    const missing = job.skillGap?.missingSkills || [];
    const seen = new Set();
    const upskilling = [];

    for (const rawSkill of missing) {
      const { slug, displayName } = normalizeSkill(rawSkill);
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);

      const match = resourceMap.get(slug);
      if (match && match.resources.length > 0) {
        upskilling.push({
          skill: displayName || match.skill,
          slug,
          resources: match.resources,
        });
      }
    }

    return {
      ...job,
      upskilling,
    };
  });
};

const loadAllCatalogSkills = async () => {
  try {
    await ensureSeededResources();
    const rows = await prisma.skill.findMany({
      include: { resources: true },
      orderBy: { name: "asc" },
    });
    return rows.map((row) => ({
      slug: row.slug,
      name: row.name,
      aliases: row.aliases || [],
      resources: (row.resources || []).map(formatResource),
    }));
  } catch (error) {
    console.error("Failed reading course catalog from DB, using fallback:", error.message);
    return [...CURATED_SKILL_RESOURCES]
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((entry) => ({
        slug: entry.slug,
        name: entry.name,
        aliases: entry.aliases || [],
        resources: entry.resources.map(formatResource),
      }));
  }
};

/**
 * Filter and return the curated learning repository.
 */
const listCuratedCatalog = async ({
  query = "",
  type = "",
  difficulty = "",
  skills = "",
  free = false,
} = {}) => {
  const allSkills = await loadAllCatalogSkills();
  const q = String(query || "").trim().toLowerCase();
  const typeFilter = String(type || "").trim().toLowerCase();
  const diffFilter = String(difficulty || "").trim().toLowerCase();
  const freeOnly = free === true || String(free).toLowerCase() === "true";
  const skillSlugs = new Set(
    String(skills || "")
      .split(",")
      .map((s) => normalizeSkill(s).slug)
      .filter(Boolean)
  );

  const typeCounts = {
    all: 0,
    playlist: 0,
    course: 0,
    documentation: 0,
    tutorial: 0,
  };
  let freeCount = 0;

  for (const skillEntry of allSkills) {
    for (const res of skillEntry.resources) {
      typeCounts.all += 1;
      if (res.type && Object.hasOwn(typeCounts, res.type)) {
        typeCounts[res.type] += 1;
      }
      if (res.isFree) freeCount += 1;
    }
  }

  const filteredSkills = [];

  for (const skillEntry of allSkills) {
    if (skillSlugs.size > 0 && !skillSlugs.has(skillEntry.slug)) {
      continue;
    }

    const skillTextMatches =
      !q ||
      skillEntry.name.toLowerCase().includes(q) ||
      skillEntry.slug.includes(q) ||
      skillEntry.aliases.some((alias) => alias.toLowerCase().includes(q));

    const resources = skillEntry.resources.filter((res) => {
      if (freeOnly && !res.isFree) return false;
      if (typeFilter && res.type.toLowerCase() !== typeFilter) return false;
      if (diffFilter && res.difficulty.toLowerCase() !== diffFilter) return false;
      if (
        q &&
        !skillTextMatches &&
        !res.title.toLowerCase().includes(q) &&
        !res.provider.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });

    if (resources.length > 0) {
      filteredSkills.push({
        skill: skillEntry.name,
        slug: skillEntry.slug,
        resources,
      });
    }
  }

  return {
    totalSkills: filteredSkills.length,
    totalResources: filteredSkills.reduce((acc, s) => acc + s.resources.length, 0),
    catalogSkillsTotal: allSkills.length,
    freeCount,
    typeCounts,
    skills: filteredSkills,
  };
};

/**
 * Build personalized upskilling pathways from the candidate's ResumeAnalysis
 * and missing skills detected across stored JobListings.
 */
const getPersonalizedCoursesForUser = async (userId) => {
  const resume = await prisma.resume.findUnique({
    where: { userId },
    select: {
      id: true,
      analysis: {
        select: {
          skills: true,
          keywords: true,
          suitableRoles: true,
        },
      },
    },
  });

  if (!resume) {
    return {
      hasResume: false,
      candidateSkills: [],
      recommendedPaths: [],
    };
  }

  const analysis = resume.analysis;
  if (!analysis) {
    return {
      hasResume: true,
      hasAnalysis: false,
      candidateSkills: [],
      recommendedPaths: [],
    };
  }

  const candidateTerms = [
    ...(analysis.skills || []),
    ...(analysis.keywords || []),
  ];

  // Aggregate missing skill frequencies across persisted jobs with extractedSkills
  const recentJobs = await prisma.jobListing.findMany({
    where: {
      extractedSkills: { isEmpty: false },
    },
    select: {
      extractedSkills: true,
    },
    orderBy: { fetchedAt: "desc" },
    take: 50,
  });

  const demandBySlug = new Map();
  for (const job of recentJobs) {
    const gap = computeSkillGap(candidateTerms, job.extractedSkills || []);
    for (const missing of gap.missingSkills) {
      const { slug, displayName } = normalizeSkill(missing);
      if (!slug) continue;
      const prev = demandBySlug.get(slug) || {
        slug,
        skill: displayName,
        demandCount: 0,
      };
      prev.demandCount += 1;
      demandBySlug.set(slug, prev);
    }
  }

  const sortedGaps = [...demandBySlug.values()].sort(
    (a, b) => b.demandCount - a.demandCount
  );

  const resourceMap = await loadSkillsBySlugs(sortedGaps.map((g) => g.slug));

  const recommendedPaths = [];
  for (const gap of sortedGaps) {
    const entry = resourceMap.get(gap.slug);
    if (entry && entry.resources.length > 0) {
      recommendedPaths.push({
        skill: entry.skill,
        slug: entry.slug,
        demandCount: gap.demandCount,
        resources: entry.resources,
      });
    }
  }

  return {
    hasResume: true,
    hasAnalysis: true,
    candidateSkills: analysis.skills || [],
    recommendedPaths,
  };
};

module.exports = {
  ensureSeededResources,
  attachUpskillingToJobs,
  listCuratedCatalog,
  getPersonalizedCoursesForUser,
};
