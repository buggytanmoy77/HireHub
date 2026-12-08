const prisma = require("../config/db");
const { cleanDescription } = require("./providers/normalize");
const { getCachedQuery, setCachedQuery } = require("./cache.service");
const joobleProvider = require("./providers/jooble.provider");
const adzunaProvider = require("./providers/adzuna.provider");
const remotiveProvider = require("./providers/remotive.provider");
const arbeitnowProvider = require("./providers/arbeitnow.provider");
const greenhouseProvider = require("./providers/greenhouse.provider");
const jsearchProvider = require("./providers/jsearch.provider");
const serpapiProvider = require("./providers/serpapi.provider");

const DEFAULT_PROVIDERS = [
  joobleProvider,
  jsearchProvider,
  serpapiProvider,
  adzunaProvider,
  remotiveProvider,
  arbeitnowProvider,
  greenhouseProvider,
];

const DEFAULT_CACHE_TTL_MS = 2 * 60 * 60 * 1000;
const QUOTA_CACHE_TTL_MS = 6 * 60 * 60 * 1000;

const getActiveProviders = (
  providers = DEFAULT_PROVIDERS,
  { skipQuotaProviders = false } = {}
) =>
  providers.filter((provider) => {
    if (skipQuotaProviders && provider.quotaConstrained) {
      return false;
    }
    return typeof provider.isConfigured === "function"
      ? provider.isConfigured()
      : true;
  });

const cachedProviderSearch = async (
  provider,
  { keywords, location, page = 1, limit = 10 },
  { useCache = true } = {}
) => {
  const cacheKey = `job:v2:${provider.name}:${String(location || "India")
    .toLowerCase()
    .trim()}:${String(keywords || "")
    .toLowerCase()
    .trim()}:p${page}:l${limit}`;

  if (useCache) {
    const cached = await getCachedQuery(cacheKey);
    if (cached) {
      return { ...cached, fromCache: true };
    }
  }

  const fresh = await provider.search({ keywords, location, page, limit });
  if (useCache && Array.isArray(fresh?.jobs) && fresh.jobs.length > 0) {
    const ttl = provider.quotaConstrained
      ? QUOTA_CACHE_TTL_MS
      : DEFAULT_CACHE_TTL_MS;
    await setCachedQuery(cacheKey, fresh, ttl);
  }

  return { ...fresh, fromCache: false };
};

const shouldUpgradeDuplicate = (existing, candidate) => {
  if (!existing.hasFullDescription && candidate.hasFullDescription) {
    return true;
  }
  return (
    existing.hasFullDescription === candidate.hasFullDescription &&
    (candidate.description?.length || 0) > (existing.description?.length || 0) + 80
  );
};

/**
 * Deduplicate normalized jobs by dedupeKey and canonical URL, upgrading
 * snippet-only entries when a full-description listing matches.
 */
const deduplicateJobs = (jobs) => {
  const uniqueJobs = [];
  const indexByKey = new Map();

  for (const job of jobs) {
    const keys = [job.dedupeKey, job.url ? `url:${job.url}` : null].filter(Boolean);
    let existingIdx;

    for (const key of keys) {
      if (indexByKey.has(key)) {
        existingIdx = indexByKey.get(key);
        break;
      }
    }

    if (existingIdx !== undefined) {
      if (shouldUpgradeDuplicate(uniqueJobs[existingIdx], job)) {
        uniqueJobs[existingIdx] = job;
      }
      for (const key of keys) {
        indexByKey.set(key, existingIdx);
      }
      continue;
    }

    const idx = uniqueJobs.length;
    uniqueJobs.push(job);
    for (const key of keys) {
      indexByKey.set(key, idx);
    }
  }

  return uniqueJobs;
};

/**
 * Batch-persist normalized jobs into PostgreSQL JobListing and attach dbId.
 */
const persistJobListings = async (
  jobs,
  { includeEmbedding = false, includeExtractedSkills = false } = {}
) => {
  if (!Array.isArray(jobs) || jobs.length === 0) {
    return jobs;
  }

  try {
    const dedupeKeys = [...new Set(jobs.map((job) => job.dedupeKey).filter(Boolean))];
    if (dedupeKeys.length === 0) {
      return jobs;
    }

    const existingRows = await prisma.jobListing.findMany({
      where: { dedupeKey: { in: dedupeKeys } },
      select: {
        id: true,
        dedupeKey: true,
        hasFullDescription: true,
        description: true,
      },
    });

    const existingMap = new Map(
      existingRows.map((row) => [row.dedupeKey, row])
    );

    const toCreate = [];
    const toUpgrade = [];

    for (const job of jobs) {
      const existing = existingMap.get(job.dedupeKey);
      if (!existing) {
        toCreate.push({
          dedupeKey: job.dedupeKey,
          externalId: job.externalId,
          source: job.source,
          title: job.title,
          company: job.company,
          location: job.location,
          salary: job.salary,
          jobType: job.type,
          description: job.description || "",
          hasFullDescription: Boolean(job.hasFullDescription),
          url: job.url,
          postedAt: job.postedAt || null,
        });
      } else if (shouldUpgradeDuplicate(existing, job)) {
        toUpgrade.push({ id: existing.id, job });
      }
    }

    if (toCreate.length > 0) {
      await prisma.jobListing.createMany({
        data: toCreate,
        skipDuplicates: true,
      });
    }

    if (toUpgrade.length > 0) {
      await Promise.allSettled(
        toUpgrade.map(({ id, job }) =>
          prisma.jobListing.update({
            where: { id },
            data: {
              source: job.source,
              description: job.description || "",
              hasFullDescription: Boolean(job.hasFullDescription),
              url: job.url,
              salary: job.salary,
              jobType: job.type,
              embedding: [],
              extractedSkills: [],
              fetchedAt: new Date(),
            },
          })
        )
      );
    }

    const selectFields = { id: true, dedupeKey: true };
    if (includeEmbedding) selectFields.embedding = true;
    if (includeExtractedSkills) selectFields.extractedSkills = true;

    const persistedRows = await prisma.jobListing.findMany({
      where: { dedupeKey: { in: dedupeKeys } },
      select: selectFields,
    });

    const rowByKey = new Map(
      persistedRows.map((row) => [row.dedupeKey, row])
    );

    return jobs.map((job) => {
      const row = rowByKey.get(job.dedupeKey);
      const next = {
        ...job,
        dbId: row?.id ?? null,
      };
      if (includeEmbedding) {
        next.embedding = Array.isArray(row?.embedding) ? row.embedding : [];
      }
      if (includeExtractedSkills) {
        next.extractedSkills = Array.isArray(row?.extractedSkills)
          ? row.extractedSkills
          : [];
      }
      return next;
    });
  } catch (error) {
    console.error("Failed to persist job listings:", error.message);
    return jobs;
  }
};

const summarizeSources = (jobs) => {
  const counts = {};
  for (const job of jobs) {
    counts[job.source] = (counts[job.source] || 0) + 1;
  }
  return counts;
};

const searchJobs = async ({
  keywords,
  location = "India",
  page = 1,
  resultOnPage = 20,
  providers,
  persist = true,
}) => {
  if (!keywords) {
    throw new Error("Job search keywords are required");
  }

  const activeProviders = getActiveProviders(providers);
  if (activeProviders.length === 0) {
    throw new Error("No job search providers are configured");
  }

  const settled = await Promise.allSettled(
    activeProviders.map((provider) =>
      provider.search({ keywords, location, page, limit: resultOnPage })
    )
  );

  const rawJobs = [];
  let reportedTotal = 0;

  settled.forEach((result, idx) => {
    if (result.status === "fulfilled") {
      rawJobs.push(...(result.value.jobs || []));
      reportedTotal += result.value.totalCount || 0;
    } else {
      console.error(
        `Provider "${activeProviders[idx].name}" failed for "${keywords}":`,
        result.reason?.message || result.reason
      );
    }
  });

  const uniqueJobs = deduplicateJobs(rawJobs);
  const jobs = persist ? await persistJobListings(uniqueJobs) : uniqueJobs;

  return {
    totalCount: reportedTotal || jobs.length,
    sources: summarizeSources(jobs),
    jobs,
  };
};

const searchJobsForQueries = async ({
  queries,
  location = "India",
  maxQueries = 4,
  maxQuotaQueries = 2,
  resultOnPage = 10,
  providers,
  persist = true,
  includeEmbedding = false,
  includeExtractedSkills = false,
  skipQuotaProviders = false,
  useCache,
}) => {
  if (!Array.isArray(queries) || queries.length === 0) {
    throw new Error("At least one job search query is required");
  }

  const uniqueQueries = [
    ...new Set(
      queries
        .filter((query) => typeof query === "string" && query.trim().length > 0)
        .map((query) => query.trim())
    ),
  ];

  const selectedQueries = uniqueQueries.slice(0, maxQueries);
  if (selectedQueries.length === 0) {
    throw new Error("No valid job search queries found");
  }

  const activeProviders = getActiveProviders(providers, { skipQuotaProviders });
  if (activeProviders.length === 0) {
    throw new Error("No job search providers are configured");
  }

  const shouldCache = useCache !== undefined ? useCache : providers === undefined;

  const tasks = [];
  selectedQueries.forEach((query, queryIndex) => {
    for (const provider of activeProviders) {
      if (provider.quotaConstrained && queryIndex >= maxQuotaQueries) {
        continue;
      }
      tasks.push({
        query,
        providerName: provider.name,
        promise: cachedProviderSearch(
          provider,
          { keywords: query, location, page: 1, limit: resultOnPage },
          { useCache: shouldCache }
        ),
      });
    }
  });

  const settled = await Promise.allSettled(tasks.map((t) => t.promise));
  const allJobs = [];
  let cacheHits = 0;

  settled.forEach((result, index) => {
    if (result.status === "fulfilled") {
      if (result.value.fromCache) cacheHits += 1;
      allJobs.push(...(result.value.jobs || []));
    } else {
      const { query, providerName } = tasks[index];
      console.error(
        `Job search failed [${providerName}] for query "${query}":`,
        result.reason?.message || result.reason
      );
    }
  });

  const uniqueJobs = deduplicateJobs(allJobs);
  const persistedExternal = persist
    ? await persistJobListings(uniqueJobs, {
        includeEmbedding,
        includeExtractedSkills,
      })
    : uniqueJobs;

  const internalJobs = await fetchInternalJobs({
    includeEmbedding,
    includeExtractedSkills,
  });
  const jobs = deduplicateJobs([...internalJobs, ...persistedExternal]);

  return {
    queries: selectedQueries,
    sources: summarizeSources(jobs),
    cacheHits,
    totalProviderCalls: tasks.length,
    totalCount: jobs.length,
    jobs,
  };
};

const fetchInternalJobs = async ({
  includeEmbedding = false,
  includeExtractedSkills = false,
} = {}) => {
  try {
    const rows = await prisma.jobListing.findMany({
      where: { source: "internal" },
      orderBy: { fetchedAt: "desc" },
      take: 20,
    });
    if (!Array.isArray(rows)) return [];

    return rows.map((row) => ({
      id: row.dedupeKey || String(row.id),
      dbId: row.id,
      dedupeKey: row.dedupeKey,
      externalId: row.externalId,
      source: "internal",
      sourceLabel: "HireHub Direct",
      title: row.title,
      company: row.company,
      location: row.location,
      salary: row.salary,
      type: row.jobType,
      description: row.description,
      hasFullDescription: true,
      url: row.url || null,
      updated: (row.postedAt || row.fetchedAt)?.toISOString?.() || null,
      postedAt: row.postedAt || row.fetchedAt || null,
      ...(includeEmbedding
        ? { embedding: Array.isArray(row.embedding) ? row.embedding : [] }
        : {}),
      ...(includeExtractedSkills
        ? {
            extractedSkills: Array.isArray(row.extractedSkills)
              ? row.extractedSkills
              : [],
          }
        : {}),
    }));
  } catch (error) {
    console.error("Failed loading HireHub Direct jobs:", error.message);
    return [];
  }
};

module.exports = {
  cleanDescription,
  deduplicateJobs,
  persistJobListings,
  searchJobs,
  searchJobsForQueries,
};
