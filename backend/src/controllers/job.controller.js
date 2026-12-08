const prisma = require("../config/db");

const { getOrCreateResumeAnalysis } = require("../services/ai.service");
const { getCachedQuery, setCachedQuery } = require("../services/cache.service");
const {
  searchJobsForQueries,
} = require("../services/job.service");
const {
  rankJobsForCandidate,
  sortJobsByMode,
} = require("../services/ranking.service");
const { analyzeJobsSkillGaps } = require("../services/skill.service");
const { attachUpskillingToJobs } = require("../services/course.service");
const { attachTrackedStatusToJobs } = require("../services/application.service");

const resolveTargetLocation = ({
  queryLocation,
  preferredLocations,
  profileLocation,
}) => {
  const candidates = [
    queryLocation,
    Array.isArray(preferredLocations) ? preferredLocations[0] : null,
    profileLocation,
    "India",
  ];

  for (const candidate of candidates) {
    if (typeof candidate === "string" && candidate.trim().length > 0) {
      return candidate.trim();
    }
  }

  return "India";
};

const GERMAN_POSTING_REGEX =
  /\b(m\/w\/d|w\/m\/d|werkstudent|ab sofort|wir suchen|deutschkenntnisse|vollzeit|teilzeit|festanstellung)\b/i;

const filterRelevantJobs = (jobs, candidateSkills = []) => {
  if (!Array.isArray(jobs) || jobs.length === 0) return [];
  const hasSkills = Array.isArray(candidateSkills) && candidateSkills.length >= 3;

  const filtered = jobs.filter((job) => {
    if (job.source === "internal") return true;
    const headerText = `${job.title || ""} ${String(job.description || "").slice(0, 600)}`;
    if (GERMAN_POSTING_REGEX.test(headerText)) return false;

    if (!hasSkills) return true;
    const score = Number(job.matchScore || 0);
    const matchedCount = job.skillGap?.matchedSkills?.length || 0;
    return score >= 22 || matchedCount >= 2;
  });

  if (filtered.length >= Math.min(8, jobs.length)) {
    return filtered;
  }

  return jobs.filter((job) => {
    const headerText = `${job.title || ""} ${String(job.description || "").slice(0, 600)}`;
    return job.source === "internal" || !GERMAN_POSTING_REGEX.test(headerText);
  });
};

const ALLOWED_SORTS = new Set(["location", "relevance", "skills"]);

const getRecommendedJobs = async (req, res) => {
  try {
    const userId = req.user.id;
    const forceRefresh = req.query.refresh === "true";
    const sortBy = ALLOWED_SORTS.has(req.query.sortBy)
      ? req.query.sortBy
      : "location";

    // 1. Get user's resume and profile location
    const [resume, profile] = await Promise.all([
      prisma.resume.findUnique({
        where: {
          userId,
        },
        select: {
          id: true,
          extractedText: true,
          updatedAt: true,
        },
      }),
      prisma.profile.findUnique({
        where: {
          userId,
        },
        select: {
          location: true,
        },
      }),
    ]);

    if (!resume) {
      return res.status(404).json({
        message: "Resume not found. Please upload a resume first.",
      });
    }

    if (!resume.extractedText) {
      return res.status(400).json({
        message: "Resume text is not available.",
      });
    }

    // 2. Load cached analysis or run Gemini once per resume version
    const { analysis, cached } = await getOrCreateResumeAnalysis(resume, {
      forceRefresh,
      includeEmbedding: true,
    });

    // 3. Resolve search location from query, resume preference, profile, or fallback
    const location = resolveTargetLocation({
      queryLocation: req.query.location,
      preferredLocations: analysis.preferredLocations,
      profileLocation: profile?.location,
    });

    const jobResults = await searchJobsForQueries({
      queries: analysis.searchQueries,
      location,
      maxQueries: 4,
      resultOnPage: 10,
      includeEmbedding: true,
      includeExtractedSkills: true,
    });

    // 4. Hybrid re-ranking (SBERT cosine similarity + exact skill overlap + location tier)
    const { rankingMode, jobs: rankedJobs } = await rankJobsForCandidate({
      resumeId: resume.id,
      resumeText: resume.extractedText,
      analysis,
      jobs: jobResults.jobs,
      targetLocation: location,
      sortBy,
    });

    // 5. Diagnostic skill-gap analysis & relevance filtering
    const jobsWithGaps = await analyzeJobsSkillGaps({
      analysis,
      jobs: rankedJobs,
    });
    const relevantJobs = filterRelevantJobs(jobsWithGaps, analysis.skills);

    const sortedJobs =
      sortBy === "skills" ? sortJobsByMode(relevantJobs, "skills") : relevantJobs;

    // 6. Attach curated upskilling pathways and tracked application state
    const jobsWithUpskilling = await attachUpskillingToJobs(sortedJobs);
    const enrichedJobs = await attachTrackedStatusToJobs(
      userId,
      jobsWithUpskilling
    );

    // 7. Return ranked jobs with skill gaps and upskilling pathways
    return res.status(200).json({
      message: "Recommended jobs fetched successfully",

      roles: analysis.suitableRoles,

      candidateSkills: analysis.skills,

      queries: jobResults.queries,

      location,

      sortBy,

      analysisCached: cached,

      rankingMode,

      sources: jobResults.sources,

      cacheHits: jobResults.cacheHits,

      totalJobs: enrichedJobs.length,

      jobs: enrichedJobs,
    });
  } catch (error) {
    console.error("Recommended jobs error:", error);

    return res.status(500).json({
      message: "Failed to fetch recommended jobs",
    });
  }
};

const getTrendingJobs = async (req, res) => {
  try {
    const trendingCacheKey = "trending:india:v1";
    const cached = await getCachedQuery(trendingCacheKey);
    if (cached) {
      return res.status(200).json({
        message: "Trending jobs fetched successfully",
        cached: true,
        ...cached,
      });
    }

    // Popular job categories (skip quota-limited Google Jobs APIs on public trending feed)
    const trendingQueries = [
      "Software Engineer",
      "Backend Developer",
      "Data Engineer",
      "AI Engineer",
      "DevOps Engineer",
      "Cloud Engineer",
      "Full Stack Developer",
      "Machine Learning Engineer",
    ];

    const jobResults = await searchJobsForQueries({
      queries: trendingQueries,
      location: "India",
      maxQueries: 8,
      resultOnPage: 10,
      skipQuotaProviders: process.env.ENABLE_QUOTA_PROVIDERS_ON_TRENDING !== "true",
    });

    const payload = {
      sources: jobResults.sources,
      totalJobs: jobResults.totalCount,
      jobs: jobResults.jobs,
    };

    if (jobResults.jobs.length > 0) {
      await setCachedQuery(trendingCacheKey, payload, 60 * 60 * 1000);
    }

    return res.status(200).json({
      message: "Trending jobs fetched successfully",
      cached: false,
      ...payload,
    });

  } catch (error) {
    console.error("Trending jobs error:", error);

    return res.status(500).json({
      message: "Failed to fetch trending jobs",
    });
  }
};



module.exports = {
  getRecommendedJobs,
  getTrendingJobs
};