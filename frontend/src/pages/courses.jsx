import { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/authContext";
import Icon from "../components/icons";
import { getCoursesCatalog, getRecommendedCourses } from "../services/courses";
import "./courses.css";

function SkillResourceCard({ entry, demandCount }) {
  return (
    <article className="course-skill-card">
      <header className="course-skill-head">
        <h3>{entry.skill}</h3>
        {typeof demandCount === "number" && (
          <span className="demand-pill">
            Needed in {demandCount} job{demandCount > 1 ? "s" : ""}
          </span>
        )}
      </header>

      <ul className="resource-list">
        {entry.resources.map((res) => (
          <li key={res.url} className="resource-item">
            <a
              href={res.url}
              target="_blank"
              rel="noopener noreferrer"
              className="resource-link"
            >
              <span>{res.title}</span>
              <Icon name="external" size={14} />
            </a>
            <div className="resource-meta">
              <span>{res.provider}</span>
              <span className="resource-badge">{res.type}</span>
              <span className="resource-badge">{res.difficulty}</span>
              {res.isFree && <span className="resource-badge is-free">Free</span>}
            </div>
          </li>
        ))}
      </ul>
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
    getCoursesCatalog({ q: query, type, difficulty })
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
  }, [query, type, difficulty]);

  const recommendedPaths = recommended?.recommendedPaths || [];

  return (
    <div className="shell page-pad">
      <div className="page-head">
        <h1>Upskilling &amp; Curated Courses</h1>
        <p className="lede">
          Open-access courses, official documentation, and hands-on tutorials mapped to your skill gaps.
        </p>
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
          Curated Learning Repository
          {catalog ? ` (${catalog.totalResources} resources across ${catalog.totalSkills} skills)` : ""}
        </h2>

        <div className="courses-toolbar">
          <input
            type="search"
            className="input courses-search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search skill, provider, or topic (e.g. Docker, React, SQL)…"
            aria-label="Search learning resources"
          />
          <div className="courses-filters">
            <select
              className="input"
              value={type}
              onChange={(e) => setType(e.target.value)}
              aria-label="Filter by resource type"
            >
              <option value="">All formats</option>
              <option value="course">Courses</option>
              <option value="documentation">Documentation</option>
              <option value="tutorial">Tutorials</option>
            </select>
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
          </div>
        </div>

        {loadingCatalog ? (
          <p className="muted">Loading curated resources…</p>
        ) : !catalog || catalog.skills.length === 0 ? (
          <div className="empty-state">
            <h3>No resources matched your filter</h3>
            <p className="muted">Try clearing your search or choosing a different format/level.</p>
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
