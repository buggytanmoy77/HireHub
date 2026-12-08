import api from "./api";

const REC_CACHE_PREFIX = "hirehub:recommended:";

function getRecommendedCacheKey(userId, location) {
  const uid = userId || "anon";
  const loc = location && location.trim() ? location.trim().toLowerCase() : "default";
  return `${REC_CACHE_PREFIX}${uid}:${loc}`;
}

export function clearRecommendedSessionCache() {
  try {
    const keysToRemove = [];
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const key = sessionStorage.key(i);
      if (key && key.startsWith(REC_CACHE_PREFIX)) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach((k) => sessionStorage.removeItem(k));
  } catch {
    // Ignore storage access errors
  }
}

function updateCachedJobs(transformJob) {
  try {
    for (let i = 0; i < sessionStorage.length; i += 1) {
      const key = sessionStorage.key(i);
      if (!key || !key.startsWith(REC_CACHE_PREFIX)) continue;
      const raw = sessionStorage.getItem(key);
      if (!raw) continue;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed?.jobs)) continue;
      parsed.jobs = parsed.jobs.map(transformJob);
      sessionStorage.setItem(key, JSON.stringify(parsed));
    }
  } catch {
    // Ignore storage errors
  }
}

export function syncApplicationInJobCache(application) {
  if (!application) return;
  updateCachedJobs((job) => {
    const matchesByDbId =
      application.jobListingId && job.dbId === application.jobListingId;
    const matchesByUrl = application.jobUrl && job.url === application.jobUrl;
    if (!matchesByDbId && !matchesByUrl) {
      return job;
    }
    return {
      ...job,
      userApplication: {
        id: application.id,
        status: application.status,
        appliedAt: application.appliedAt,
      },
    };
  });
}

export function removeApplicationFromJobCache(applicationId) {
  if (!applicationId) return;
  updateCachedJobs((job) =>
    job.userApplication?.id === Number(applicationId)
      ? { ...job, userApplication: null }
      : job
  );
}

/*
 * Trending jobs — public, independent of the user's resume.
 */
export async function getTrendingJobs({ limit = 6 } = {}) {
  const res = await api.get("/jobs/trending", { params: { limit } });
  const jobs = Array.isArray(res.data) ? res.data : res.data?.jobs ?? [];
  return jobs.slice(0, limit);
}

// Resume-based recommendations cached per browser session until tabs close,
// resume changes, or explicit refresh is requested.
export async function getRecommendedJobs({
  userId,
  location,
  sortBy,
  forceRefresh = false,
} = {}) {
  const cacheKey = getRecommendedCacheKey(userId, location);

  if (!forceRefresh) {
    try {
      const cached = sessionStorage.getItem(cacheKey);
      if (cached) {
        return JSON.parse(cached);
      }
    } catch {
      // Fall through to network fetch
    }
  }

  const params = {};
  if (location && location.trim()) params.location = location.trim();
  if (sortBy) params.sortBy = sortBy;

  const res = await api.get("/jobs/recommended", { params });

  try {
    sessionStorage.setItem(cacheKey, JSON.stringify(res.data));
  } catch {
    // Ignore quota errors
  }

  return res.data;
}
