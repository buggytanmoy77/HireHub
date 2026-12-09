import { useState, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/authContext";
import Icon from "../components/icons";
import JobCard, { JobCardSkeleton } from "../components/jobs/jobCard";
import { getRecommendedJobs } from "../services/jobs";

function sortClientJobs(jobs, sortBy) {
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
  // "location": target location tier first, then hybrid skill+SBERT match
  return copy.sort(
    (a, b) =>
      (b.locationTier ?? 0) - (a.locationTier ?? 0) ||
      (b.matchScore ?? 0) - (a.matchScore ?? 0)
  );
}

export default function Jobs() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [status, setStatus] = useState("loading"); // loading | ready | error | no-resume
  const [error, setError] = useState("");
  const [sortBy, setSortBy] = useState("location");
  const [searchQuery, setSearchQuery] = useState("");
  const [locationInput, setLocationInput] = useState("");
  const [activeLocation, setActiveLocation] = useState("");
  const [onlyLocalOrRemote, setOnlyLocalOrRemote] = useState(false);
  const [refreshTick, setRefreshTick] = useState(0);

  useEffect(() => {
    let cancelled = false;

    getRecommendedJobs({
      userId: user?.id,
      location: activeLocation || undefined,
      forceRefresh: refreshTick > 0,
    })
      .then((res) => {
        if (cancelled) return;
        setData(res);
        if (!activeLocation && res.location) {
          setLocationInput(res.location);
        }
        setStatus("ready");
      })
      .catch((err) => {
        if (cancelled) return;
        if (err.response?.status === 404) {
          setStatus("no-resume");
        } else {
          setStatus("error");
          setError(err.response?.data?.message || "Something went wrong");
        }
      });

    return () => {
      cancelled = true;
    };
  }, [user?.id, activeLocation, refreshTick]);

  const visibleJobs = useMemo(() => {
    const raw = data?.jobs || [];
    const term = searchQuery.trim().toLowerCase();

    const filtered = raw.filter((job) => {
      if (
        onlyLocalOrRemote &&
        job.locationMatch !== "exact" &&
        job.locationMatch !== "country" &&
        job.locationMatch !== "remote"
      ) {
        return false;
      }

      if (!term) return true;

      const skillsText = [
        ...(job.skillGap?.matchedSkills || []),
        ...(job.skillGap?.missingSkills || []),
        ...(job.skillGap?.requiredSkills || []),
      ].join(" ");

      const haystack = [
        job.title,
        job.company,
        job.location,
        job.type,
        job.sourceLabel,
        job.source,
        job.description,
        skillsText,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return haystack.includes(term);
    });

    return sortClientJobs(filtered, sortBy);
  }, [data, sortBy, onlyLocalOrRemote, searchQuery]);

  function handleLocationSubmit(e) {
    e.preventDefault();
    const trimmed = locationInput.trim();
    if (trimmed && trimmed !== (activeLocation || data?.location)) {
      setStatus("loading");
      setActiveLocation(trimmed);
    }
  }

  if (status === "loading") {
    return (
      <div className="shell page-pad">
        <div className="page-head">
          <h1>Your recommended jobs</h1>
          <p className="lede">Finding jobs that match your resume…</p>
        </div>
        <div className="job-grid">
          {Array.from({ length: 6 }, (_, i) => <JobCardSkeleton key={i} />)}
        </div>
      </div>
    );
  }

  if (status === "no-resume") {
    return (
      <div className="shell page-pad">
        <div className="empty-state">
          <h3>You haven't uploaded a resume yet</h3>
          <p className="muted">Upload one to get personalized job recommendations.</p>
          <Link to="/resume" className="btn btn-primary">Upload your resume</Link>
        </div>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="shell page-pad">
        <div className="empty-state">
          <h3>Couldn't load recommendations</h3>
          <p className="muted">{error}</p>
        </div>
      </div>
    );
  }

  const {
    roles = [],
    candidateSkills = [],
    location,
    rankingMode,
  } = data;

  return (
    <div className="shell page-pad">
      <div className="page-head">
        <h1>Your recommended jobs</h1>
        <p className="lede">Based on your resume, these roles are a strong fit.</p>
        <div className="jobs-meta-strip">
          {location && <span className="jobs-meta-pill">Location: {location}</span>}
          {rankingMode && (
            <span className="jobs-meta-pill">
              {rankingMode === "hybrid-sbert"
                ? "Ranked with SBERT + Skill Match"
                : "Ranked by Skill Match"}
            </span>
          )}
          {candidateSkills.length > 0 && (
            <span className="jobs-meta-pill">
              {candidateSkills.length} verified resume skills
            </span>
          )}
        </div>
      </div>

      <h2 className="subhead">Suggested roles</h2>
      <ul className="roles-list">
        {roles.map((r, idx) => (
          <li className="role-item" key={r.role || idx}>
            <strong>{r.role}</strong>
            {r.reason && <span className="reason">{r.reason}</span>}
          </li>
        ))}
      </ul>

      <div className="jobs-toolbar">
        <div className="jobs-search-wrap">
          <Icon name="search" size={15} className="jobs-search-icon" />
          <input
            type="search"
            className="input jobs-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search role, company, skill, or location…"
            aria-label="Search recommended jobs"
          />
          {searchQuery && (
            <button
              type="button"
              className="jobs-search-clear"
              aria-label="Clear search"
              onClick={() => setSearchQuery("")}
            >
              <Icon name="close" size={14} />
            </button>
          )}
        </div>

        <form className="jobs-location-form" onSubmit={handleLocationSubmit}>
          <label htmlFor="jobs-location-input">Location</label>
          <input
            id="jobs-location-input"
            type="text"
            className="input jobs-input"
            value={locationInput}
            onChange={(e) => setLocationInput(e.target.value)}
            placeholder="e.g. India, Bengaluru, Remote"
          />
          <button type="submit" className="btn btn-ghost btn-sm">
            Update
          </button>
        </form>

        <div className="jobs-toolbar-group">
          <label className="jobs-toggle">
            <input
              type="checkbox"
              checked={onlyLocalOrRemote}
              onChange={(e) => setOnlyLocalOrRemote(e.target.checked)}
            />
            <span>Only {location || "local"} &amp; Remote</span>
          </label>

          <label htmlFor="jobs-sort-select">Sort by</label>
          <select
            id="jobs-sort-select"
            className="input jobs-select"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value)}
          >
            <option value="location">Location + Best Match</option>
            <option value="relevance">Best Match (AI + Skills)</option>
            <option value="skills">Highest Skill Fit</option>
          </select>

          <button
            type="button"
            className="btn btn-ghost btn-sm"
            title="Fetch fresh job listings now"
            onClick={() => {
              setStatus("loading");
              setRefreshTick((t) => t + 1);
            }}
          >
            <Icon name="refresh" size={14} /> Refresh
          </button>
        </div>
      </div>

      <h2 className="subhead">{visibleJobs.length} jobs found</h2>
      {visibleJobs.length === 0 ? (
        <div className="empty-state">
          <h3>No jobs match that filter</h3>
          <p className="muted">
            {searchQuery
              ? `No recommended jobs matched "${searchQuery}".`
              : "Try unchecking the location filter or updating your target location."}
          </p>
          {(searchQuery || onlyLocalOrRemote) && (
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => {
                setSearchQuery("");
                setOnlyLocalOrRemote(false);
              }}
            >
              Clear filters
            </button>
          )}
        </div>
      ) : (
        <div className="job-grid">
          {visibleJobs.map((job) => <JobCard key={job.id || job.url} job={job} />)}
        </div>
      )}
    </div>
  );
}
