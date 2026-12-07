const DEFAULT_MODEL = process.env.EMBEDDING_MODEL || "Xenova/all-MiniLM-L6-v2";

let extractorPromise = null;

const getExtractor = async () => {
  if (!extractorPromise) {
    extractorPromise = (async () => {
      const { pipeline } = await import("@huggingface/transformers");
      return pipeline("feature-extraction", DEFAULT_MODEL);
    })();
  }
  return extractorPromise;
};

/**
 * Compute cosine similarity in [0, 1] between two numeric vectors.
 */
const cosineSimilarity = (vecA, vecB) => {
  if (
    !Array.isArray(vecA) ||
    !Array.isArray(vecB) ||
    vecA.length === 0 ||
    vecA.length !== vecB.length
  ) {
    return 0;
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < vecA.length; i += 1) {
    const a = vecA[i];
    const b = vecB[i];
    dot += a * b;
    normA += a * a;
    normB += b * b;
  }

  if (normA === 0 || normB === 0) {
    return 0;
  }

  const raw = dot / (Math.sqrt(normA) * Math.sqrt(normB));
  return Math.max(0, Math.min(1, raw));
};

/**
 * Build high-signal text for SBERT resume embedding (fits MiniLM's context window).
 */
const buildResumeEmbeddingText = (resumeText = "", analysis = {}) => {
  const parts = [];
  if (analysis.summary) parts.push(`Summary: ${analysis.summary}`);
  if (Array.isArray(analysis.skills) && analysis.skills.length > 0) {
    parts.push(`Skills: ${analysis.skills.join(", ")}`);
  }
  if (Array.isArray(analysis.keywords) && analysis.keywords.length > 0) {
    parts.push(`Keywords: ${analysis.keywords.join(", ")}`);
  }
  if (Array.isArray(analysis.suitableRoles) && analysis.suitableRoles.length > 0) {
    const roles = analysis.suitableRoles.map((r) => r.role).filter(Boolean);
    if (roles.length > 0) parts.push(`Target Roles: ${roles.join(", ")}`);
  }
  if (resumeText) {
    parts.push(String(resumeText).slice(0, 1800));
  }
  return parts.join("\n").trim();
};

/**
 * Build focused text for SBERT job embedding.
 */
const buildJobEmbeddingText = (job = {}) => {
  const parts = [
    job.title ? `Role: ${job.title}` : "",
    job.company ? `Company: ${job.company}` : "",
    job.type ? `Type: ${job.type}` : "",
    job.description ? String(job.description).slice(0, 2000) : "",
  ].filter(Boolean);

  return parts.join("\n").trim();
};

/**
 * Generate a normalized SBERT embedding vector for a single text string.
 */
const embedText = async (text) => {
  const clean = String(text || "").trim();
  if (!clean) return [];

  const extractor = await getExtractor();
  const output = await extractor(clean, {
    pooling: "mean",
    normalize: true,
  });

  return Array.from(output.data);
};

/**
 * Generate normalized SBERT embeddings for an array of texts.
 */
const embedBatch = async (texts = []) => {
  const vectors = [];
  for (const text of texts) {
    vectors.push(await embedText(text));
  }
  return vectors;
};

module.exports = {
  DEFAULT_MODEL,
  cosineSimilarity,
  buildResumeEmbeddingText,
  buildJobEmbeddingText,
  embedText,
  embedBatch,
};
