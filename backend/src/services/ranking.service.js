const prisma = require("../config/db");
const {
  cosineSimilarity,
  buildResumeEmbeddingText,
  buildJobEmbeddingText,
  embedText,
  embedBatch,
} = require("./embedding.service");

const SKILL_ALIASES = {
  js: "javascript",
  ts: "typescript",
  py: "python",
  "node.js": "nodejs",
  "node js": "nodejs",
  node: "nodejs",
  "react.js": "react",
  reactjs: "react",
  "next.js": "nextjs",
  "vue.js": "vue",
  vuejs: "vue",
  "express.js": "express",
  expressjs: "express",
  postgres: "postgresql",
  psql: "postgresql",
  mongo: "mongodb",
  k8s: "kubernetes",
  "c++": "cpp",
  "c#": "csharp",
  "rest api": "rest apis",
  restful: "rest apis",
  ml: "machine learning",
  dl: "deep learning",
  ai: "artificial intelligence",
  genai: "generative ai",
};

const normalizeSkillTerm = (term = "") => {
  const cleaned = String(term || "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
  return SKILL_ALIASES[cleaned] || cleaned;
};

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const textContainsSkill = (haystack, rawTerm) => {
  const normalized = normalizeSkillTerm(rawTerm);
  if (!normalized) return false;

  const variants = new Set([String(rawTerm).toLowerCase().trim(), normalized]);
  for (const [alias, canonical] of Object.entries(SKILL_ALIASES)) {
    if (canonical === normalized) {
      variants.add(alias);
    }
  }

  for (const variant of variants) {
    if (!variant) continue;
    const pattern = new RegExp(
      `(?:^|[^a-z0-9])${escapeRegex(variant)}(?:$|[^a-z0-9])`,
      "i"
    );
    if (pattern.test(haystack)) {
      return true;
    }
  }
  return false;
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

/**
 * Rank aggregated jobs using hybrid SBERT cosine similarity + exact skill overlap.
 * Falls back gracefully to keyword-only ranking if SBERT fails to load.
 */
const rankJobsForCandidate = async ({
  resumeId,
  resumeText,
  analysis,
  jobs,
  semanticWeight = 0.65,
  keywordWeight = 0.35,
  embedTextFn = embedText,
  embedBatchFn = embedBatch,
}) => {
  if (!Array.isArray(jobs) || jobs.length === 0) {
    return { rankingMode: "hybrid-sbert", jobs: [] };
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

    const { embedding: _omitEmbedding, ...publicJob } = job;

    return {
      ...publicJob,
      matchScore: Math.round(hybridScore * 100),
      scoreBreakdown: {
        semantic: Number(semanticScore.toFixed(4)),
        keyword: Number(keywordScore.toFixed(4)),
        hybrid: Number(hybridScore.toFixed(4)),
        matchedKeywords,
      },
    };
  });

  scored.sort((a, b) => b.matchScore - a.matchScore);

  return {
    rankingMode,
    jobs: scored,
  };
};

module.exports = {
  normalizeSkillTerm,
  computeSkillOverlap,
  ensureResumeEmbedding,
  ensureJobEmbeddings,
  rankJobsForCandidate,
};
