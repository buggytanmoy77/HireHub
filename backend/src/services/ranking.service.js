const prisma = require("../config/db");
const {
  cosineSimilarity,
  buildResumeEmbeddingText,
  buildJobEmbeddingText,
  embedText,
  embedBatch,
} = require("./embedding.service");
const { normalizeSkillTerm, textContainsSkill } = require("./skill.service");

const INDIA_LOCATION_TERMS = [
  "india",
  "bengaluru",
  "bangalore",
  "hyderabad",
  "pune",
  "mumbai",
  "navi mumbai",
  "thane",
  "delhi",
  "new delhi",
  "ncr",
  "gurgaon",
  "gurugram",
  "noida",
  "greater noida",
  "faridabad",
  "chennai",
  "kolkata",
  "ahmedabad",
  "gandhinagar",
  "jaipur",
  "kochi",
  "cochin",
  "thiruvananthapuram",
  "trivandrum",
  "chandigarh",
  "indore",
  "bhopal",
  "nagpur",
  "surat",
  "vadodara",
  "coimbatore",
  "visakhapatnam",
  "vizag",
  "mysuru",
  "mysore",
  "mangaluru",
  "mangalore",
  "bhubaneswar",
  "guwahati",
  "silchar",
  "lucknow",
  "kanpur",
  "patna",
  "ranchi",
  "dehradun",
  "karnataka",
  "maharashtra",
  "telangana",
  "tamil nadu",
  "uttar pradesh",
  "west bengal",
  "gujarat",
  "kerala",
  "assam",
  "haryana",
  "punjab",
  "rajasthan",
];

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const containsLocationToken = (haystack, token) => {
  if (!haystack || !token) return false;
  const pattern = new RegExp(
    `(?:^|[^a-z])${escapeRegex(token)}(?:$|[^a-z])`,
    "i"
  );
  return pattern.test(haystack);
};

const isIndianLocation = (loc = "") => {
  const lower = String(loc || "").toLowerCase();
  return INDIA_LOCATION_TERMS.some((term) => containsLocationToken(lower, term));
};

const expandTargetAliases = (targetLocation = "") => {
  const lower = String(targetLocation || "").toLowerCase().trim();
  if (!lower) return [];
  const aliases = [lower];
  if (lower === "bengaluru" || lower === "bangalore") {
    aliases.push("bengaluru", "bangalore");
  } else if (lower === "gurugram" || lower === "gurgaon") {
    aliases.push("gurugram", "gurgaon");
  } else if (lower === "delhi" || lower === "new delhi" || lower === "ncr") {
    aliases.push("delhi", "new delhi", "ncr");
  }
  return [...new Set(aliases)];
};

/**
 * Score how well a job's location matches the candidate's target location.
 * Tiers: 4=exact, 3=same country (India), 2=worldwide remote, 1=unknown, 0=other region.
 */
const computeLocationMatch = (jobLocation = "", targetLocation = "India") => {
  const rawJobLoc = String(jobLocation || "").trim();
  if (!rawJobLoc) {
    return { locationMatch: "unknown", locationTier: 1, locationScore: 0.3 };
  }

  const jobLower = rawJobLoc.toLowerCase();
  const targetLower = String(targetLocation || "India").toLowerCase().trim();
  const targetAliases = expandTargetAliases(targetLower);

  const exactDirect = targetAliases.some((alias) =>
    containsLocationToken(jobLower, alias)
  );
  const jobIsIndia = isIndianLocation(jobLower);
  const targetIsIndia = isIndianLocation(targetLower);

  if (exactDirect || (targetLower === "india" && jobIsIndia)) {
    return { locationMatch: "exact", locationTier: 4, locationScore: 1 };
  }

  if (targetIsIndia && jobIsIndia) {
    return { locationMatch: "country", locationTier: 3, locationScore: 0.85 };
  }

  const hasWorldwideRemote =
    containsLocationToken(jobLower, "worldwide") ||
    containsLocationToken(jobLower, "anywhere") ||
    containsLocationToken(jobLower, "global") ||
    (jobLower === "remote" || jobLower === "remote (worldwide)");

  if (hasWorldwideRemote) {
    return { locationMatch: "remote", locationTier: 2, locationScore: 0.6 };
  }

  // Generic "remote" without explicit global qualifier: treat as remote unless tied to a foreign region
  if (containsLocationToken(jobLower, "remote")) {
    const foreignRegionHints = [
      "usa",
      "us only",
      "united states",
      "uk",
      "united kingdom",
      "europe",
      "eu",
      "emea",
      "germany",
      "canada",
      "australia",
      "latam",
      "apac",
    ];
    const restrictedForeign = foreignRegionHints.some((hint) =>
      containsLocationToken(jobLower, hint)
    );
    if (!restrictedForeign) {
      return { locationMatch: "remote", locationTier: 2, locationScore: 0.6 };
    }
  }

  return { locationMatch: "other", locationTier: 0, locationScore: 0 };
};

/**
 * Compute exact/aliased skill keyword overlap in [0, 1].
 */
const computeSkillOverlap = (candidateTerms = [], job = {}) => {
  const haystack = `${job.title || ""} ${job.description || ""}`.toLowerCase();
  const seenCanonical = new Set();
  const uniqueCandidateTerms = [];

  for (const term of candidateTerms) {
    const canonical = normalizeSkillTerm(term);
    if (!canonical || seenCanonical.has(canonical)) continue;
    seenCanonical.add(canonical);
    uniqueCandidateTerms.push({ raw: term, canonical });
  }

  if (uniqueCandidateTerms.length === 0) {
    return { score: 0, matchedKeywords: [] };
  }

  const matchedKeywords = [];
  for (const item of uniqueCandidateTerms) {
    if (textContainsSkill(haystack, item.raw)) {
      matchedKeywords.push(item.raw);
    }
  }

  // Saturate around 5 matched skills for short/focused postings while rewarding breadth
  const denominator = Math.min(uniqueCandidateTerms.length, 6);
  const score = Math.min(1, matchedKeywords.length / Math.max(1, denominator));

  return { score, matchedKeywords };
};

/**
 * Ensure the candidate's ResumeAnalysis has a persisted SBERT embedding.
 */
const ensureResumeEmbedding = async ({
  resumeId,
  resumeText,
  analysis,
  embedTextFn = embedText,
}) => {
  if (Array.isArray(analysis?.embedding) && analysis.embedding.length > 0) {
    return analysis.embedding;
  }

  const text = buildResumeEmbeddingText(resumeText, analysis);
  const vector = await embedTextFn(text);

  if (resumeId && vector.length > 0 && prisma?.resumeAnalysis?.update) {
    try {
      await prisma.resumeAnalysis.update({
        where: { resumeId },
        data: { embedding: vector },
      });
    } catch (error) {
      console.error("Failed to persist resume embedding:", error.message);
    }
  }

  return vector;
};

/**
 * Ensure all jobs have SBERT embeddings, embedding only uncached ones and
 * persisting newly generated vectors to JobListing.
 */
const ensureJobEmbeddings = async (jobs, { embedBatchFn = embedBatch } = {}) => {
  const missingJobs = jobs.filter(
    (job) => !Array.isArray(job.embedding) || job.embedding.length === 0
  );

  if (missingJobs.length === 0) {
    return jobs;
  }

  const texts = missingJobs.map((job) => buildJobEmbeddingText(job));
  const vectors = await embedBatchFn(texts);

  const updates = [];
  missingJobs.forEach((job, idx) => {
    const vector = vectors[idx] || [];
    job.embedding = vector;
    if (job.dbId && vector.length > 0 && prisma?.jobListing?.update) {
      updates.push(
        prisma.jobListing.update({
          where: { id: job.dbId },
          data: { embedding: vector },
        })
      );
    }
  });

  if (updates.length > 0) {
    await Promise.allSettled(updates);
  }

  return jobs;
};

const sortJobsByMode = (jobs, sortBy = "location") => {
  const copy = [...jobs];
  if (sortBy === "relevance") {
    return copy.sort(
      (a, b) =>
        (b.matchScore ?? 0) - (a.matchScore ?? 0) ||
        (b.locationTier ?? 0) - (a.locationTier ?? 0)
    );
  }
  if (sortBy === "skills") {
    return copy.sort(
      (a, b) =>
        (b.skillGap?.skillMatchPercent ?? -1) -
          (a.skillGap?.skillMatchPercent ?? -1) ||
        (b.matchScore ?? 0) - (a.matchScore ?? 0) ||
        (b.locationTier ?? 0) - (a.locationTier ?? 0)
    );
  }
  // Default "location": target location tier first, then hybrid skill+SBERT match
  return copy.sort(
    (a, b) =>
      (b.locationTier ?? 0) - (a.locationTier ?? 0) ||
      (b.matchScore ?? 0) - (a.matchScore ?? 0)
  );
};

/**
 * Rank aggregated jobs using hybrid SBERT cosine similarity + exact skill overlap,
 * with location affinity metadata and configurable sort order.
 * Falls back gracefully to keyword-only ranking if SBERT fails to load.
 */
const rankJobsForCandidate = async ({
  resumeId,
  resumeText,
  analysis,
  jobs,
  targetLocation = "India",
  sortBy = "location",
  semanticWeight = 0.65,
  keywordWeight = 0.35,
  embedTextFn = embedText,
  embedBatchFn = embedBatch,
}) => {
  if (!Array.isArray(jobs) || jobs.length === 0) {
    return { rankingMode: "hybrid-sbert", sortBy, jobs: [] };
  }

  const candidateTerms = [
    ...(Array.isArray(analysis?.skills) ? analysis.skills : []),
    ...(Array.isArray(analysis?.keywords) ? analysis.keywords : []),
  ];

  let resumeEmbedding = [];
  let rankingMode = "hybrid-sbert";

  try {
    resumeEmbedding = await ensureResumeEmbedding({
      resumeId,
      resumeText,
      analysis,
      embedTextFn,
    });
    if (resumeEmbedding.length > 0) {
      await ensureJobEmbeddings(jobs, { embedBatchFn });
    } else {
      rankingMode = "keyword-fallback";
    }
  } catch (error) {
    console.error("SBERT ranking failed, using keyword fallback:", error.message);
    rankingMode = "keyword-fallback";
  }

  const scored = jobs.map((job) => {
    const { score: keywordScore, matchedKeywords } = computeSkillOverlap(
      candidateTerms,
      job
    );

    const semanticScore =
      rankingMode === "hybrid-sbert"
        ? cosineSimilarity(resumeEmbedding, job.embedding)
        : 0;

    const rawHybrid =
      rankingMode === "hybrid-sbert"
        ? semanticWeight * semanticScore + keywordWeight * keywordScore
        : keywordScore;

    // Slight confidence adjustment for truncated snippet-only postings
    const confidenceFactor = job.hasFullDescription ? 1 : 0.9;
    const hybridScore = Math.max(0, Math.min(1, rawHybrid * confidenceFactor));
    const { locationMatch, locationTier, locationScore } = computeLocationMatch(
      job.location,
      targetLocation
    );

    const { embedding: _omitEmbedding, ...publicJob } = job;

    return {
      ...publicJob,
      matchScore: Math.round(hybridScore * 100),
      locationMatch,
      locationTier,
      scoreBreakdown: {
        semantic: Number(semanticScore.toFixed(4)),
        keyword: Number(keywordScore.toFixed(4)),
        hybrid: Number(hybridScore.toFixed(4)),
        location: Number(locationScore.toFixed(4)),
        matchedKeywords,
      },
    };
  });

  const sorted = sortJobsByMode(scored, sortBy);

  return {
    rankingMode,
    sortBy,
    jobs: sorted,
  };
};

module.exports = {
  normalizeSkillTerm,
  computeLocationMatch,
  sortJobsByMode,
  computeSkillOverlap,
  ensureResumeEmbedding,
  ensureJobEmbeddings,
  rankJobsForCandidate,
};
