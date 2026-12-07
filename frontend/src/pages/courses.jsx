import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/authContext";
import Icon from "../components/icons";
import { getCoursesCatalog, getRecommendedCourses } from "../services/courses";
import "./courses.css";

const FORMAT_TABS = [
  { key: "", label: "All Formats", countKey: "all" },
  { key: "playlist", label: "Playlists", countKey: "playlist" },
  { key: "course", label: "Courses", countKey: "course" },
  { key: "documentation", label: "Docs", countKey: "documentation" },
  { key: "tutorial", label: "Tutorials", countKey: "tutorial" },
];

const TYPE_LABELS = {
  playlist: "Playlist",
  course: "Course",
  documentation: "Docs",
  tutorial: "Tutorial",
};

const TYPE_ORDER = {
  playlist: 0,
  course: 1,
  tutorial: 2,
  documentation: 3,
};

function getSkillMonogram(name = "") {
  const words = name.trim().split(/[\s/-]+/).filter(Boolean);
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return name.replace(/[^a-zA-Z0-9+]/g, "").slice(0, 2).toUpperCase();
}

function getTypeIconName(type) {
  if (type === "playlist") return "play";
  if (type === "course") return "book";
  if (type === "documentation") return "file";
  return "sparkle";
}

function SkillResourceCard({ entry, demandCount }) {
  const [expanded, setExpanded] = useState(false);

  const sortedResources = [...(entry.resources || [])].sort(
    (a, b) => (TYPE_ORDER[a.type] ?? 9) - (TYPE_ORDER[b.type] ?? 9)
  );
  const visibleResources = expanded ? sortedResources : sortedResources.slice(0, 2);
  const hiddenCount = Math.max(0, sortedResources.length - 2);
  const playlistCount = sortedResources.filter((r) => r.type === "playlist").length;

  return (
    <article className={`course-skill-card ${typeof demandCount === "number" ? "is-priority" : ""}`}>
      <header className="course-skill-head">
        <span className="skill-monogram" aria-hidden="true">
          {getSkillMonogram(entry.skill)}
        </span>
        <div className="course-skill-title-wrap">
          <h3>{entry.skill}</h3>
          <p className="course-skill-sub">
            {sortedResources.length} resource{sortedResources.length > 1 ? "s" : ""}
            {playlistCount > 0 ? ` · ${playlistCount} playlist${playlistCount > 1 ? "s" : ""}` : ""}
          </p>
        </div>
        {typeof demandCount === "number" && (
          <span className="demand-pill">
            {demandCount} job{demandCount > 1 ? "s" : ""}
          </span>
        )}
      </header>

      <ul className="resource-list">
        {visibleResources.map((res) => (
          <li key={res.url} className={`resource-row type-${res.type}`}>
            <a
              href={res.url}
              target="_blank"
              rel="noopener noreferrer"
              className="resource-row-link"
            >
              <span className="resource-row-icon" aria-hidden="true">
                <Icon name={getTypeIconName(res.type)} size={15} />
              </span>
              <span className="resource-row-body">
                <span className="resource-row-title">{res.title}</span>
                <span className="resource-row-meta">
                  <span className={`resource-type-tag is-${res.type}`}>
                    {TYPE_LABELS[res.type] || res.type}
                  </span>
                  <span>{res.provider}</span>
                  <span>·</span>
                  <span className="capitalize">{res.difficulty}</span>
                  {res.isFree && (
                    <>
                      <span>·</span>
                      <span className="resource-free-text">Free</span>
                    </>
                  )}
                </span>
              </span>
              <span className="resource-row-ext" aria-hidden="true">
                <Icon name="external" size={14} />
              </span>
            </a>
          </li>
        ))}
      </ul>

      {hiddenCount > 0 && (
        <div className="course-card-foot">
          <button
            type="button"
            className="course-expand-btn"
            onClick={() => setExpanded((v) => !v)}
          >
            {expanded
              ? "Show fewer"
              : `+ ${hiddenCount} more resource${hiddenCount > 1 ? "s" : ""}`}
          </button>
        </div>
      )}
    </article>
  );
}

export default function Courses() {
  const { user } = useAuth();
  const [recommended, setRecommended] = useState(null);
  const [catalog, setCatalog] = useState(null);
  const [loadingCatalog, setLoadingCatalog] = useState(true);
  const [query, setQuery] = useState("");
  const [type, setType] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [freeOnly, setFreeOnly] = useState(false);

  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    getRecommendedCourses()
      .then((res) => {
        if (!cancelled) setRecommended(res);
      })
      .catch(() => {
        if (!cancelled) setRecommended(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  useEffect(() => {
    let cancelled = false;
    getCoursesCatalog({ q: query, type, difficulty, free: freeOnly })
      .then((res) => {
        if (!cancelled) {
          setCatalog(res);
          setLoadingCatalog(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoadingCatalog(false);
      });
    return () => {
      cancelled = true;
    };
  }, [query, type, difficulty, freeOnly]);

  const recommendedPaths = recommended?.recommendedPaths || [];
  const typeCounts = catalog?.typeCounts || {};

  return (
    <div className="shell page-pad">
      <div className="page-head">
        <h1>Upskilling &amp; Curated Courses</h1>
        <p className="lede">
          Free YouTube playlists, structured courses, official documentation, and roadmaps mapped directly to your skill gaps.
        </p>

        {catalog && (
          <div className="courses-stats">
            <span className="courses-stat-pill">
              <strong>{catalog.catalogSkillsTotal ?? catalog.totalSkills}</strong> Skills Covered
            </span>
            <span className="courses-stat-pill">
              <strong>{typeCounts.playlist ?? 0}</strong> Video Playlists
            </span>
            <span className="courses-stat-pill is-free">
              <strong>{catalog.freeCount ?? catalog.totalResources}</strong> Free Resources
            </span>
          </div>
        )}
      </div>

      {!user && (
        <div className="courses-banner">
          <div>
            <h3>Want a personalized upskilling roadmap?</h3>
            <p>Sign in and upload your resume to highlight the exact skills missing from your target jobs.</p>
          </div>
          <Link to="/login" className="btn btn-primary btn-sm">Log in</Link>
        </div>
      )}

      {user && recommended && !recommended.hasResume && (
        <div className="courses-banner">
          <div>
            <h3>Upload your resume to unlock gap-mapped courses</h3>
            <p>We compare your verified skills against live job requirements to build your learning plan.</p>
          </div>
          <Link to="/resume" className="btn btn-primary btn-sm">Upload resume</Link>
        </div>
      )}

      {user && recommendedPaths.length > 0 && (
        <section>
          <h2 className="subhead">Recommended for your skill gaps</h2>
          <div className="courses-grid">
            {recommendedPaths.slice(0, 9).map((item) => (
              <SkillResourceCard
                key={item.slug}
                entry={item}
                demandCount={item.demandCount}
              />
            ))}
          </div>
        </section>
      )}

      <section>
        <h2 className="subhead">
          Curated Learning Library
          {catalog ? ` (${catalog.totalResources} shown)` : ""}
        </h2>

        <div className="courses-controls">
          <div className="courses-tabs" role="tablist" aria-label="Resource formats">
            {FORMAT_TABS.map((tab) => {
              const count = typeCounts[tab.countKey];
              return (
                <button
                  key={tab.key || "all"}
                  type="button"
                  role="tab"
                  aria-selected={type === tab.key}
                  className={`courses-tab ${type === tab.key ? "is-active" : ""}`}
                  onClick={() => setType(tab.key)}
                >
                  <span>{tab.label}</span>
                  {typeof count === "number" && (
                    <span className="courses-tab-count">({count})</span>
                  )}
                </button>
              );
            })}
          </div>

          <div className="courses-toolbar-row">
            <div className="courses-search-wrap">
              <span className="courses-search-icon" aria-hidden="true">
                <Icon name="search" size={16} />
              </span>
              <input
                type="search"
                className="input courses-search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search skill, playlist, or creator (e.g. Chai aur Code, Striver, Docker)…"
                aria-label="Search learning resources"
              />
            </div>

            <div className="courses-filters">
              <select
                className="input"
                value={difficulty}
                onChange={(e) => setDifficulty(e.target.value)}
                aria-label="Filter by difficulty"
              >
                <option value="">All levels</option>
                <option value="beginner">Beginner</option>
                <option value="intermediate">Intermediate</option>
                <option value="advanced">Advanced</option>
              </select>

              <label className={`courses-free-toggle ${freeOnly ? "is-on" : ""}`}>
                <input
                  type="checkbox"
                  checked={freeOnly}
                  onChange={(e) => setFreeOnly(e.target.checked)}
                />
                <span>Free only</span>
              </label>
            </div>
          </div>
        </div>

        {loadingCatalog ? (
          <p className="muted">Loading curated resources…</p>
        ) : !catalog || catalog.skills.length === 0 ? (
          <div className="empty-state">
            <h3>No resources matched your filter</h3>
            <p className="muted">Try clearing your search or choosing a different format or level.</p>
          </div>
        ) : (
          <div className="courses-grid">
            {catalog.skills.map((entry) => (
              <SkillResourceCard key={entry.slug} entry={entry} />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
