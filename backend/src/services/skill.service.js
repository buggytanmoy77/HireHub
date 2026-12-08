const { GoogleGenAI } = require("@google/genai");
const prisma = require("../config/db");

/**
 * Canonical technical skill taxonomy: [slug, displayName, aliases[]]
 */
const SKILL_CATALOG = [
  // Languages
  ["javascript", "JavaScript", ["js", "ecmascript", "es6"]],
  ["typescript", "TypeScript", ["ts"]],
  ["python", "Python", ["py", "python3"]],
  ["java", "Java", ["core java", "jdk"]],
  ["cpp", "C++", ["c plus plus"]],
  ["c", "C", ["c language"]],
  ["csharp", "C#", ["c sharp", ".net", "dotnet"]],
  ["go", "Go", ["golang"]],
  ["rust", "Rust", []],
  ["sql", "SQL", ["t-sql", "pl/sql"]],
  ["bash", "Bash", ["shell scripting", "shell"]],

  // Frontend
  ["react", "React", ["react.js", "reactjs"]],
  ["nextjs", "Next.js", ["nextjs", "next js"]],
  ["vue", "Vue.js", ["vue", "vuejs"]],
  ["angular", "Angular", ["angularjs"]],
  ["html", "HTML", ["html5"]],
  ["css", "CSS", ["css3", "scss", "sass"]],
  ["tailwindcss", "Tailwind CSS", ["tailwind"]],
  ["redux", "Redux", ["redux toolkit"]],
  ["vite", "Vite", []],

  // Backend & APIs
  ["nodejs", "Node.js", ["node", "node.js", "node js", "nodejs"]],
  ["express", "Express.js", ["express", "expressjs", "express.js"]],
  ["fastapi", "FastAPI", ["fast api"]],
  ["django", "Django", []],
  ["flask", "Flask", []],
  ["springboot", "Spring Boot", ["spring", "spring framework"]],
  ["graphql", "GraphQL", []],
  ["rest-apis", "REST APIs", ["rest api", "restful", "rest", "restful apis"]],
  ["microservices", "Microservices", ["microservice"]],
  ["websockets", "WebSockets", ["websocket", "socket.io"]],
  ["grpc", "gRPC", []],

  // Databases & ORMs
  ["postgresql", "PostgreSQL", ["postgres", "psql", "pg"]],
  ["mysql", "MySQL", []],
  ["mongodb", "MongoDB", ["mongo", "mongoose"]],
  ["redis", "Redis", []],
  ["prisma", "Prisma", ["prisma orm"]],
  ["sqlite", "SQLite", []],
  ["elasticsearch", "Elasticsearch", ["elastic search"]],
  ["supabase", "Supabase", []],
  ["firebase", "Firebase", []],

  // Cloud & DevOps
  ["docker", "Docker", ["containers", "containerization"]],
  ["kubernetes", "Kubernetes", ["k8s"]],
  ["aws", "AWS", ["amazon web services", "ec2", "s3", "aws lambda"]],
  ["gcp", "Google Cloud", ["google cloud platform", "gcp"]],
  ["azure", "Microsoft Azure", ["azure"]],
  ["linux", "Linux", ["ubuntu", "unix"]],
  ["git", "Git", ["github", "gitlab"]],
  ["cicd", "CI/CD", ["ci cd", "continuous integration", "continuous deployment"]],
  ["github-actions", "GitHub Actions", []],
  ["terraform", "Terraform", []],
  ["nginx", "Nginx", []],

  // AI / ML / Data
  ["machine-learning", "Machine Learning", ["ml"]],
  ["deep-learning", "Deep Learning", ["dl", "neural networks"]],
  ["pytorch", "PyTorch", ["torch"]],
  ["tensorflow", "TensorFlow", ["tf"]],
  ["scikit-learn", "Scikit-learn", ["sklearn"]],
  ["nlp", "NLP", ["natural language processing"]],
  ["llm", "LLMs", ["large language models", "large language model", "llms", "genai", "generative ai"]],
  ["rag", "RAG", ["retrieval augmented generation"]],
  ["langchain", "LangChain", []],
  ["huggingface", "Hugging Face", ["transformers"]],
  ["pandas", "Pandas", []],
  ["numpy", "NumPy", []],
  ["spark", "Apache Spark", ["pyspark", "spark"]],
  ["kafka", "Apache Kafka", ["kafka"]],
  ["airflow", "Apache Airflow", ["airflow"]],
  ["power-bi", "Power BI", ["powerbi"]],
  ["tableau", "Tableau", []],
  ["computer-vision", "Computer Vision", ["opencv"]],

  // Testing & Fundamentals
  ["dsa", "Data Structures & Algorithms", ["data structures", "algorithms", "dsa"]],
  ["system-design", "System Design", ["distributed systems"]],
  ["oop", "OOP", ["object oriented programming", "object-oriented programming"]],
  ["jest", "Jest", []],
  ["pytest", "Pytest", []],
  ["playwright", "Playwright", []],
  ["selenium", "Selenium", []],

  // Mobile
  ["react-native", "React Native", []],
  ["flutter", "Flutter", ["dart"]],
  ["android", "Android", []],
  ["kotlin", "Kotlin", []],
  ["swift", "Swift", ["ios"]],
];

const ALIAS_TO_CANONICAL = new Map();
const SLUG_TO_DISPLAY = new Map();
const TERM_LOOKUP = new Map();

for (const [slug, displayName, aliases] of SKILL_CATALOG) {
  SLUG_TO_DISPLAY.set(slug, displayName);
  const terms = [displayName, slug, ...aliases];
  for (const term of terms) {
    const key = String(term).toLowerCase().trim();
    if (!key) continue;
    ALIAS_TO_CANONICAL.set(key, slug);
    TERM_LOOKUP.set(key, { slug, displayName });
  }
}

const escapeRegex = (str) => str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Normalize any raw skill string into { slug, displayName }.
 */
const normalizeSkill = (raw = "") => {
  const cleaned = String(raw || "")
    .replace(/\s+/g, " ")
    .trim();
  const lower = cleaned.toLowerCase();

  if (!lower) {
    return { slug: "", displayName: "" };
  }

  if (TERM_LOOKUP.has(lower)) {
    return TERM_LOOKUP.get(lower);
  }

  const slug = lower
    .replace(/[^a-z0-9+#.\s-]/g, "")
    .replace(/\s+/g, "-");

  return {
    slug,
    displayName: cleaned,
  };
};

const normalizeSkillTerm = (raw = "") => normalizeSkill(raw).slug;

const AMBIGUOUS_SHORT_SLUGS = new Set(["c", "go"]);

const isTrueShortSkillMatch = (rawText, slug) => {
  if (!rawText) return false;
  const text = String(rawText);

  if (slug === "c") {
    if (
      /(?:^|[^a-z0-9])c\s+(?:language|programming)(?:$|[^a-z0-9])/i.test(text)
    ) {
      return true;
    }
    return /(?:^|[\s,/(|])C(?=(?:\s*[,/|)]|\s+and\s+(?:C\+\+|Python|Java|Rust|Go|Embedded)|(?:\s+(?:programming|language|compiler))))/.test(
      text
    );
  }

  if (slug === "go") {
    if (/(?:^|[^a-z0-9])golang(?:$|[^a-z0-9])/i.test(text)) {
      return true;
    }
    const strippedSentenceGo = text.replace(
      /(?:^|[.!?\n]\s+)Go\s+(?:to|above|beyond|far|ahead|back|through|for|with|on|in|out|up|into|deep|live|fast)\b/g,
      " "
    );
    return /(?:^|[^A-Za-z0-9])Go(?=$|[^A-Za-z0-9])/.test(strippedSentenceGo);
  }

  return false;
};

/**
 * Check with word-boundary awareness whether a job text contains a raw skill or its aliases.
 */
const textContainsSkill = (haystack, rawTerm) => {
  if (!haystack || !rawTerm) return false;
  const { slug, displayName } = normalizeSkill(rawTerm);
  if (!slug) return false;

  if (AMBIGUOUS_SHORT_SLUGS.has(slug)) {
    return isTrueShortSkillMatch(haystack, slug);
  }

  const variants = new Set([
    String(rawTerm).toLowerCase().trim(),
    displayName.toLowerCase(),
  ]);
  for (const [alias, canonicalSlug] of ALIAS_TO_CANONICAL.entries()) {
    if (canonicalSlug === slug) {
      variants.add(alias);
    }
  }

  for (const variant of variants) {
    if (!variant || variant.length <= 1) continue;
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
 * Deterministically extract canonical skills from text using the skill taxonomy.
 */
const extractSkillsFromText = (text = "") => {
  if (!text || typeof text !== "string") return [];
  const lower = text.toLowerCase();
  const found = [];
  const seen = new Set();

  for (const [slug, displayName, aliases] of SKILL_CATALOG) {
    if (seen.has(slug)) continue;

    if (AMBIGUOUS_SHORT_SLUGS.has(slug)) {
      if (isTrueShortSkillMatch(text, slug)) {
        seen.add(slug);
        found.push(displayName);
      }
      continue;
    }

    const variants = [displayName.toLowerCase(), slug, ...aliases];

    for (const variant of variants) {
      if (!variant || variant.length <= 1) continue;
      const pattern = new RegExp(
        `(?:^|[^a-z0-9])${escapeRegex(variant)}(?:$|[^a-z0-9])`,
        "i"
      );
      if (pattern.test(lower)) {
        seen.add(slug);
        found.push(displayName);
        break;
      }
    }
  }

  return found;
};

const batchJobSkillsSchema = {
  type: "object",
  properties: {
    jobs: {
      type: "array",
      items: {
        type: "object",
        properties: {
          index: { type: "integer" },
          requiredSkills: {
            type: "array",
            items: { type: "string" },
          },
        },
        required: ["index", "requiredSkills"],
      },
    },
  },
  required: ["jobs"],
};

const extractSkillsWithGeminiBatch = async (jobs) => {
  if (!process.env.GEMINI_API_KEY || jobs.length === 0) {
    return new Map();
  }

  const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
  const serialized = jobs
    .map(
      (job, index) =>
        `[${index}] Title: ${job.title}\nDescription: ${String(
          job.description || ""
        ).slice(0, 1500)}`
    )
    .join("\n\n---\n\n");

  const prompt = `
Extract concrete technical skills, languages, frameworks, tools, databases, and cloud/ML technologies required or strongly expected in each job posting below.
Rules:
1. Only include specific technical skills explicitly supported by each posting.
2. Keep skill names concise (e.g., "Node.js", "PostgreSQL", "Docker", "React").
3. Return an entry for each job index.

Jobs:
${serialized}
`;

  const response = await ai.interactions.create({
    model: "gemini-3.5-flash-lite",
    input: prompt,
    response_format: {
      type: "text",
      mime_type: "application/json",
      schema: batchJobSkillsSchema,
    },
  });

  const parsed = JSON.parse(response.output_text);
  const byIndex = new Map();
  for (const item of parsed.jobs || []) {
    if (typeof item.index === "number" && Array.isArray(item.requiredSkills)) {
      byIndex.set(item.index, item.requiredSkills);
    }
  }
  return byIndex;
};

const mergeNormalizedSkillLists = (...lists) => {
  const seen = new Set();
  const merged = [];

  for (const list of lists) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      const { slug, displayName } = normalizeSkill(raw);
      if (!slug || seen.has(slug)) continue;
      seen.add(slug);
      merged.push(displayName);
    }
  }

  return merged;
};

/**
 * Compare normalized candidate skills against job requirements.
 */
const computeSkillGap = (candidateTerms = [], jobRequiredSkills = []) => {
  const candidateMap = new Map();
  for (const term of candidateTerms) {
    const { slug, displayName } = normalizeSkill(term);
    if (slug && !candidateMap.has(slug)) {
      candidateMap.set(slug, displayName);
    }
  }

  const requiredMap = new Map();
  for (const term of jobRequiredSkills) {
    const { slug, displayName } = normalizeSkill(term);
    if (slug && !requiredMap.has(slug)) {
      requiredMap.set(slug, displayName);
    }
  }

  const requiredSkills = [...requiredMap.values()];
  const matchedSkills = [];
  const missingSkills = [];

  for (const [slug, displayName] of requiredMap.entries()) {
    if (candidateMap.has(slug)) {
      matchedSkills.push(displayName);
    } else {
      missingSkills.push(displayName);
    }
  }

  const skillMatchPercent =
    requiredSkills.length > 0
      ? Math.round((matchedSkills.length / requiredSkills.length) * 100)
      : null;

  return {
    requiredSkills,
    matchedSkills,
    missingSkills,
    skillMatchPercent,
  };
};

/**
 * Extract & persist required skills for jobs, then compute diagnostic skill gaps
 * against the candidate's resume analysis.
 */
const analyzeJobsSkillGaps = async ({
  analysis,
  jobs,
  maxLlmJobs = 10,
  llmBatchFn = extractSkillsWithGeminiBatch,
  enableLlm = process.env.ENABLE_LLM_SKILL_EXTRACTION !== "false",
} = {}) => {
  if (!Array.isArray(jobs) || jobs.length === 0) {
    return [];
  }

  const candidateTerms = [
    ...(Array.isArray(analysis?.skills) ? analysis.skills : []),
    ...(Array.isArray(analysis?.keywords) ? analysis.keywords : []),
  ];

  // Identify top full-description jobs that lack cached extractedSkills
  const llmCandidates = [];
  if (enableLlm) {
    for (let i = 0; i < jobs.length && llmCandidates.length < maxLlmJobs; i += 1) {
      const job = jobs[i];
      const hasCached =
        Array.isArray(job.extractedSkills) && job.extractedSkills.length > 0;
      if (!hasCached && job.hasFullDescription) {
        llmCandidates.push({ jobIndex: i, job });
      }
    }
  }

  let llmSkillsByJobIdx = new Map();
  if (llmCandidates.length > 0) {
    try {
      const rawMap = await llmBatchFn(llmCandidates.map((c) => c.job));
      for (const [batchIdx, skills] of rawMap.entries()) {
        const target = llmCandidates[batchIdx];
        if (target) {
          llmSkillsByJobIdx.set(target.jobIndex, skills);
        }
      }
    } catch (error) {
      console.error("LLM batch skill extraction failed, using taxonomy:", error.message);
    }
  }

  const dbUpdates = [];

  const enriched = jobs.map((job, idx) => {
    const hasCached =
      Array.isArray(job.extractedSkills) && job.extractedSkills.length > 0;

    let requiredSkills;
    let extractionSource;

    if (hasCached) {
      const normalizedCached = mergeNormalizedSkillLists(job.extractedSkills);
      const rawJobText = `${job.title || ""} ${job.description || ""}`.trim();
      const REVALIDATE_SLUGS = new Set(["c", "go", "nextjs"]);
      requiredSkills = rawJobText
        ? normalizedCached.filter((skillName) => {
            const { slug } = normalizeSkill(skillName);
            if (!REVALIDATE_SLUGS.has(slug)) return true;
            return textContainsSkill(rawJobText, skillName);
          })
        : normalizedCached;
      extractionSource = "cached";

      if (
        job.dbId &&
        requiredSkills.length !== normalizedCached.length &&
        prisma?.jobListing?.update
      ) {
        dbUpdates.push(
          prisma.jobListing.update({
            where: { id: job.dbId },
            data: { extractedSkills: requiredSkills },
          })
        );
      }
    } else {
      const heuristic = extractSkillsFromText(
        `${job.title || ""} ${job.description || ""}`
      );
      const llm = llmSkillsByJobIdx.get(idx) || [];
      requiredSkills = mergeNormalizedSkillLists(heuristic, llm);
      extractionSource = llm.length > 0 ? "hybrid" : "taxonomy";

      if (
        job.dbId &&
        requiredSkills.length > 0 &&
        prisma?.jobListing?.update
      ) {
        dbUpdates.push(
          prisma.jobListing.update({
            where: { id: job.dbId },
            data: { extractedSkills: requiredSkills },
          })
        );
      }
    }

    const gap = computeSkillGap(candidateTerms, requiredSkills);
    const { extractedSkills: _omitExtracted, ...cleanJob } = job;

    return {
      ...cleanJob,
      skillGap: {
        ...gap,
        extractionSource,
      },
    };
  });

  if (dbUpdates.length > 0) {
    await Promise.allSettled(dbUpdates);
  }

  return enriched;
};

module.exports = {
  SKILL_CATALOG,
  normalizeSkill,
  normalizeSkillTerm,
  textContainsSkill,
  extractSkillsFromText,
  mergeNormalizedSkillLists,
  computeSkillGap,
  analyzeJobsSkillGaps,
};
