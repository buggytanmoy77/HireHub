const prisma = require("../config/db");

const MAX_MEMORY_ENTRIES = 200;
const memoryCache = new Map();

const getFromMemory = (key) => {
  const entry = memoryCache.get(key);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    memoryCache.delete(key);
    return null;
  }
  return entry.value;
};

const setInMemory = (key, value, ttlMs) => {
  if (memoryCache.size >= MAX_MEMORY_ENTRIES) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) memoryCache.delete(oldestKey);
  }
  memoryCache.set(key, {
    value,
    expiresAt: Date.now() + ttlMs,
  });
};

/**
 * Retrieve cached JSON results from L1 (memory) or L2 (PostgreSQL QueryCache).
 */
const getCachedQuery = async (cacheKey) => {
  const memHit = getFromMemory(cacheKey);
  if (memHit !== null) {
    return memHit;
  }

  try {
    if (!prisma?.queryCache?.findUnique) {
      return null;
    }

    const row = await prisma.queryCache.findUnique({
      where: { cacheKey },
    });

    if (!row) return null;
    if (new Date(row.expiresAt).getTime() <= Date.now()) {
      return null;
    }

    const remainingMs = new Date(row.expiresAt).getTime() - Date.now();
    setInMemory(cacheKey, row.results, Math.max(1000, remainingMs));
    return row.results;
  } catch (error) {
    console.error("QueryCache read error:", error.message);
    return null;
  }
};

/**
 * Store JSON results in L1 (memory) and L2 (PostgreSQL QueryCache) with TTL.
 */
const setCachedQuery = async (cacheKey, results, ttlMs = 2 * 60 * 60 * 1000) => {
  setInMemory(cacheKey, results, ttlMs);

  try {
    if (!prisma?.queryCache?.upsert) {
      return;
    }
    const expiresAt = new Date(Date.now() + ttlMs);
    await prisma.queryCache.upsert({
      where: { cacheKey },
      update: { results, expiresAt },
      create: { cacheKey, results, expiresAt },
    });
  } catch (error) {
    console.error("QueryCache write error:", error.message);
  }
};

const clearMemoryCache = () => {
  memoryCache.clear();
};

module.exports = {
  getCachedQuery,
  setCachedQuery,
  clearMemoryCache,
};
