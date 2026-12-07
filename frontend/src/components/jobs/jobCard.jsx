import { useState } from "react";
import Icon from "../icons";
import "./jobs.css";

// Jooble snippets contain HTML tags and entities; render them as plain text.
function toPlainText(html = "") {
  return new DOMParser().parseFromString(html, "text/html").body.textContent?.trim() ?? "";
}

function timeAgo(dateString) {
  const date = new Date(dateString);
  if (Number.isNaN(date.getTime())) return "";
  const days = Math.floor((Date.now() - date.getTime()) / 86_400_000);
  if (days <= 0) return "Today";
  if (days === 1) return "1 day ago";
  if (days < 30) return `${days} days ago`;
  return date.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export default function JobCard({ job }) {
  const [showResources, setShowResources] = useState(false);

  const description = toPlainText(job.description);
  const posted = job.updated ? timeAgo(job.updated) : "";
  const company = job.company || "Company undisclosed";
  const matchScore = typeof job.matchScore === "number" ? job.matchScore : null;
  const skillGap = job.skillGap || null;
  const matched = skillGap?.matchedSkills || [];
  const missing = skillGap?.missingSkills || [];
  const requiredCount = skillGap?.requiredSkills?.length || 0;
  const upskilling = job.upskilling || [];

  return (
    <article className="job-card">
      <header className="job-card-head">
        <span className="company-badge" aria-hidden="true">{company[0].toUpperCase()}</span>
        <div className="job-card-title">
          <h3>{toPlainText(job.title)}</h3>
          <p>{company}</p>
        </div>
        {matchScore !== null && (
          <span
            className={`match-pill ${matchScore >= 70 ? "is-high" : matchScore >= 45 ? "is-mid" : ""}`}
            title="Hybrid SBERT + skill overlap score"
          >
            {matchScore}% match
          </span>
        )}
      </header>

      <ul className="job-tags">
        {job.location && (
          <li
            className={
              job.locationMatch === "exact" || job.locationMatch === "country"
                ? "tag-location-match"
                : ""
            }
          >
            <Icon name="pin" size={14} />
            {job.location}
          </li>
        )}
        {job.salary && <li><Icon name="wallet" size={14} />{job.salary}</li>}
        {job.type && <li><Icon name="briefcase" size={14} />{job.type}</li>}
        {(job.sourceLabel || job.source) && (
          <li className="tag-source">{job.sourceLabel || job.source}</li>
        )}
      </ul>

      {description && <p className="job-card-desc">{description}</p>}

      {skillGap && requiredCount > 0 && (
        <div className="job-skill-gap">
          <div className="skill-gap-head">
            <span>
              Skills: <strong>{matched.length}/{requiredCount}</strong> matched
            </span>
            {typeof skillGap.skillMatchPercent === "number" && (
              <span>{skillGap.skillMatchPercent}% fit</span>
            )}
          </div>
          <div className="skill-bar" aria-hidden="true">
            <span
              className="skill-bar-fill"
              style={{ width: `${skillGap.skillMatchPercent ?? 0}%` }}
            />
          </div>
          <ul className="skill-chips">
            {matched.slice(0, 4).map((skill) => (
              <li key={`m-${skill}`} className="skill-chip is-matched">
                ✓ {skill}
              </li>
            ))}
            {missing.slice(0, 4).map((skill) => (
              <li key={`g-${skill}`} className="skill-chip is-missing">
                + {skill}
              </li>
            ))}
            {matched.length + missing.length > 8 && (
              <li className="skill-chip is-more">
                +{matched.length + missing.length - 8} more
              </li>
            )}
          </ul>

          {upskilling.length > 0 && (
            <div className="upskill-box">
              <button
                type="button"
                className="upskill-toggle"
                onClick={() => setShowResources((v) => !v)}
              >
                {showResources
                  ? "Hide learning resources"
                  : `Bridge ${upskilling.length} skill gap${upskilling.length > 1 ? "s" : ""}`}
              </button>

              {showResources && (
                <ul className="upskill-list">
                  {upskilling.map((item) => (
                    <li key={item.slug} className="upskill-item">
                      <strong>{item.skill}</strong>
                      <div className="upskill-links">
                        {item.resources.slice(0, 2).map((res) => (
                          <a
                            key={res.url}
                            href={res.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="upskill-link"
                          >
                            {res.type === "playlist" ? "▶ " : ""}
                            {res.title}{" "}
                            <span>
                              ({res.provider}
                              {res.isFree ? " · Free" : ""})
                            </span>
                          </a>
                        ))}
                      </div>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}

      {skillGap && requiredCount === 0 && job.hasFullDescription === false && (
        <p className="skill-gap-note">
          Snippet preview — open full posting for detailed requirements.
        </p>
      )}

      <footer className="job-card-foot">
        <span className="job-posted">
          {posted && <><Icon name="clock" size={14} />{posted}</>}
        </span>
        {job.url && (
          <a href={job.url} target="_blank" rel="noopener noreferrer" className="job-link">
            View job <Icon name="external" size={14} />
          </a>
        )}
      </footer>
    </article>
  );
}

export function JobCardSkeleton() {
  return (
    <div className="job-card is-skeleton" aria-hidden="true">
      <div className="job-card-head">
        <span className="company-badge sk" />
        <div className="job-card-title">
          <span className="sk sk-line" style={{ width: "70%" }} />
          <span className="sk sk-line" style={{ width: "40%" }} />
        </div>
      </div>
      <span className="sk sk-line" style={{ width: "55%" }} />
      <span className="sk sk-line" />
      <span className="sk sk-line" style={{ width: "85%" }} />
    </div>
  );
}
