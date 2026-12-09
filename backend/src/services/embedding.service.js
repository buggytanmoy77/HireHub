const DEFAULT_MODEL = process.env.EMBEDDING_MODEL || "Xenova/all-MiniLM-L6-v2";
const DEFAULT_GEMINI_MODEL =
  process.env.GEMINI_EMBEDDING_MODEL || "gemini-embedding-001";
const DEFAULT_GEMINI_DIMENSIONS = 768;
const DEFAULT_REMOTE_TIMEOUT_MS = 20000;
const REMOTE_BATCH_SIZE = 32;

let extractorPromise = null;
let geminiClient = null;
let geminiClientApiKey = null;

const isLocalEmbeddingsDisabled = () =>
  process.env.DISABLE_LOCAL_EMBEDDINGS === "true";

const isGeminiProviderSelected = () =>
  String(process.env.EMBEDDING_PROVIDER || "").trim().toLowerCase() ===
  "gemini";

const getGeminiClient = () => {
  const apiKey = String(process.env.GEMINI_API_KEY || "").trim();
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is required for Gemini embeddings");
  }
  if (!geminiClient || geminiClientApiKey !== apiKey) {
    const { GoogleGenAI } = require("@google/genai");
    geminiClient = new GoogleGenAI({ apiKey });
    geminiClientApiKey = apiKey;
  }
  return geminiClient;
};

const fetchGeminiEmbeddings = async (texts) => {
  const ai = getGeminiClient();
  const parsedDims = Number(process.env.GEMINI_EMBEDDING_DIMENSIONS);
  const outputDimensionality =
    Number.isFinite(parsedDims) && parsedDims > 0
      ? parsedDims
      : DEFAULT_GEMINI_DIMENSIONS;

  const allEmbeddings = [];
  for (let i = 0; i < texts.length; i += REMOTE_BATCH_SIZE) {
    const chunk = texts.slice(i, i + REMOTE_BATCH_SIZE);
    const response = await ai.models.embedContent({
      model: DEFAULT_GEMINI_MODEL,
      contents: chunk,
      config: {
        taskType: "SEMANTIC_SIMILARITY",
        outputDimensionality,
      },
    });

    if (
      !Array.isArray(response?.embeddings) ||
      response.embeddings.length !== chunk.length
    ) {
      throw new Error("Invalid Gemini embeddings response payload");
    }

    for (const item of response.embeddings) {
      allEmbeddings.push(
        Array.isArray(item?.values) ? item.values.map(Number) : []
      );
    }
  }

  return allEmbeddings;
};

const getRemoteEmbeddingConfig = () => {
  const url = String(process.env.EMBEDDING_API_URL || "").trim();
  if (!url) return null;

  const parsedTimeout = Number(process.env.EMBEDDING_API_TIMEOUT_MS);
  const timeoutMs =
    Number.isFinite(parsedTimeout) && parsedTimeout > 0
      ? parsedTimeout
      : DEFAULT_REMOTE_TIMEOUT_MS;

  return {
    url,
    apiKey: String(process.env.EMBEDDING_API_KEY || "").trim(),
    timeoutMs,
  };
};

const fetchRemoteEmbeddings = async (texts, config) => {
  const headers = { "Content-Type": "application/json" };
  if (config.apiKey) {
    headers["x-api-key"] = config.apiKey;
  }

  const allEmbeddings = [];
  for (let i = 0; i < texts.length; i += REMOTE_BATCH_SIZE) {
    const chunk = texts.slice(i, i + REMOTE_BATCH_SIZE);
    const response = await fetch(config.url, {
      method: "POST",
      headers,
      body: JSON.stringify({ texts: chunk }),
      signal: AbortSignal.timeout(config.timeoutMs),
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    const data = await response.json();
    if (
      !Array.isArray(data?.embeddings) ||
      data.embeddings.length !== chunk.length
    ) {
      throw new Error("Invalid embeddings response payload");
    }

    for (const vec of data.embeddings) {
      allEmbeddings.push(Array.isArray(vec) ? vec.map(Number) : []);
    }
  }

  return allEmbeddings;
};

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

const embedLocalText = async (cleanText) => {
  const extractor = await getExtractor();
  const output = await extractor(cleanText, {
    pooling: "mean",
    normalize: true,
  });
  return Array.from(output.data);
};

/**
 * Generate a normalized SBERT embedding vector for a single text string.
 */
const embedText = async (text) => {
  const clean = String(text || "").trim();
  if (!clean) return [];

  const [vector] = await embedBatch([clean]);
  return vector || [];
};

/**
 * Generate normalized SBERT embeddings for an array of texts.
 */
const embedBatch = async (texts = []) => {
  if (!Array.isArray(texts) || texts.length === 0) return [];

  const cleaned = texts.map((text) => String(text || "").trim());
  const nonEmptyIndices = [];
  const nonEmptyTexts = [];

  cleaned.forEach((text, idx) => {
    if (text) {
      nonEmptyIndices.push(idx);
      nonEmptyTexts.push(text);
    }
  });

  const results = cleaned.map(() => []);
  if (nonEmptyTexts.length === 0) return results;

  if (isGeminiProviderSelected()) {
    try {
      const geminiVectors = await fetchGeminiEmbeddings(nonEmptyTexts);
      nonEmptyIndices.forEach((origIdx, i) => {
        results[origIdx] = geminiVectors[i] || [];
      });
      return results;
    } catch (error) {
      console.warn("Gemini embedding API failed:", error.message);
      if (isLocalEmbeddingsDisabled()) {
        return results;
      }
    }
  }

  const remoteConfig = getRemoteEmbeddingConfig();
  if (remoteConfig) {
    try {
      const remoteVectors = await fetchRemoteEmbeddings(
        nonEmptyTexts,
        remoteConfig
      );
      nonEmptyIndices.forEach((origIdx, i) => {
        results[origIdx] = remoteVectors[i] || [];
      });
      return results;
    } catch (error) {
      console.warn("Remote embedding API failed:", error.message);
      if (isLocalEmbeddingsDisabled()) {
        return results;
      }
    }
  }

  if (isLocalEmbeddingsDisabled()) {
    return results;
  }

  for (let i = 0; i < nonEmptyIndices.length; i += 1) {
    results[nonEmptyIndices[i]] = await embedLocalText(nonEmptyTexts[i]);
  }
  return results;
};

module.exports = {
  DEFAULT_MODEL,
  cosineSimilarity,
  buildResumeEmbeddingText,
  buildJobEmbeddingText,
  embedText,
  embedBatch,
};
