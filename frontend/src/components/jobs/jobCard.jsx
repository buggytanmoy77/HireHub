import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../context/authContext";
import { trackOrApply, generateCoverPitch } from "../../services/applications";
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

const STATUS_LABELS = {
  SAVED: "Saved",
  APPLIED: "Applied",
  UNDER_REVIEW: "Under Review",
  INTERVIEW: "Interview",
  OFFER: "Offer",
  REJECTED: "Rejected",
};

export default function JobCard({ job }) {
  const { user } = useAuth();
  const navigate = useNavigate();

  const [showResources, setShowResources] = useState(false);
  const [showFullDesc, setShowFullDesc] = useState(false);
  const [tracked, setTracked] = useState(job.userApplication || null);
  const [saving, setSaving] = useState(false);
  const [showApplyBox, setShowApplyBox] = useState(false);
  const [coverNote, setCoverNote] = useState("");
  const [drafting, setDrafting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [actionError, setActionError] = useState("");

  const description = toPlainText(job.description);
  const isLongDescription = description.length > 320;
  const visibleDescription =
    showFullDesc || !isLongDescription
      ? description
      : `${description.slice(0, 320).replace(/\s+\S*$/, "")}…`;
  const posted = job.updated ? timeAgo(job.updated) : "";
  const company = job.company || "Company undisclosed";
  const matchScore = typeof job.matchScore === "number" ? job.matchScore : null;
  const skillGap = job.skillGap || null;
  const matched = skillGap?.matchedSkills || [];
  const missing = skillGap?.missingSkills || [];
  const requiredCount = skillGap?.requiredSkills?.length || 0;
  const upskilling = job.upskilling || [];
  const isDirectInternal = job.source === "internal";

  const status = tracked?.status || null;
  const isApplied = status && status !== "SAVED";

  function buildPayload(nextStatus, noteOverride) {
    return {
      jobListingId: job.dbId || undefined,
      jobTitle: toPlainText(job.title),
      company: job.company || null,
      location: job.location || null,
      jobUrl: job.url || null,
      source: job.source || "external",
      status: nextStatus,
      ...(noteOverride !== undefined ? { coverNote: noteOverride } : {}),
    };
  }

  async function handleSave() {
    if (!user) {
      navigate("/login");
      return;
    }
    setSaving(true);
    setActionError("");
    try {
      const res = await trackOrApply(buildPayload("SAVED"));
      setTracked(res.application);
    } catch (err) {
      setActionError(err.response?.data?.message || "Could not save job");
    } finally {
      setSaving(false);
    }
  }

  async function handleMarkApplied(e) {
    e?.preventDefault();
    if (!user) {
      navigate("/login");
      return;
    }
    setSaving(true);
    setActionError("");
    try {
      const res = await trackOrApply(buildPayload("APPLIED", coverNote));
      setTracked(res.application);
      setShowApplyBox(false);
    } catch (err) {
      setActionError(err.response?.data?.message || "Failed to submit application");
    } finally {
      setSaving(false);
    }
  }

  async function handleDraftPitch() {
    if (!user) {
      navigate("/login");
      return;
    }
    setDrafting(true);
    setActionError("");
    try {
      const res = await generateCoverPitch({
        jobTitle: toPlainText(job.title),
        company: job.company || "",
        description,
        matchedSkills: matched,
      });
      setCoverNote(res.pitch || "");
    } catch (err) {
      setActionError(err.response?.data?.message || "Could not generate draft");
    } finally {
      setDrafting(false);
    }
  }

  function handleCopyPitch() {
    if (!coverNote) return;
    navigator.clipboard?.writeText(coverNote);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <article className={`job-card ${isDirectInternal ? "is-direct" : ""}`}>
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
        {isDirectInternal && (
          <li className="tag-direct">HireHub Direct</li>
        )}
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
        {!isDirectInternal && (job.sourceLabel || job.source) && (
          <li className="tag-source">{job.sourceLabel || job.source}</li>
        )}
      </ul>

      {description && (
        <div className="job-card-desc-wrap">
          <p
            className={`job-card-desc${
              showFullDesc ? " job-card-desc--expanded" : ""
            }`}
          >
            {visibleDescription}
          </p>
          {isLongDescription && (
            <button
              type="button"
              className="upskill-toggle"
              onClick={() => setShowFullDesc((v) => !v)}
            >
              {showFullDesc ? "Show less" : "Read more"}
            </button>
          )}
        </div>
      )}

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

      {showApplyBox && (
        <form className="apply-drawer" onSubmit={handleMarkApplied}>
          <div className="apply-drawer-head">
            <strong>
              {isDirectInternal ? "Direct In-Platform Application" : "Prepare & Track Application"}
            </strong>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleDraftPitch}
              disabled={drafting}
            >
              <Icon name="sparkle" size={14} />
              {drafting ? "Drafting…" : "Draft with AI"}
            </button>
          </div>
          <textarea
            className="input apply-textarea"
            rows={4}
            value={coverNote}
            onChange={(e) => setCoverNote(e.target.value)}
            placeholder={
              isDirectInternal
                ? "Add an optional cover note (your uploaded resume will be attached automatically)…"
                : "Optional: draft a cover note to copy before applying on the external site…"
            }
          />
          {actionError && <p className="error-text">{actionError}</p>}
          <div className="apply-drawer-actions">
            {!isDirectInternal && coverNote && (
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={handleCopyPitch}
              >
                {copied ? "Copied!" : "Copy note"}
              </button>
            )}
            <button type="submit" className="btn btn-primary btn-sm" disabled={saving}>
              {saving
                ? "Submitting…"
                : isDirectInternal
                  ? "Submit Application"
                  : "Mark as Applied"}
            </button>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setShowApplyBox(false)}
            >
              Cancel
            </button>
          </div>
        </form>
      )}

      {!showApplyBox && actionError && <p className="error-text">{actionError}</p>}

      <footer className="job-card-foot">
        <span className="job-posted">
          {posted && <><Icon name="clock" size={14} />{posted}</>}
        </span>

        <div className="job-foot-actions">
          {status && (
            <span className={`app-status-pill status-${status.toLowerCase()}`}>
              {STATUS_LABELS[status] || status}
            </span>
          )}

          {!isApplied && (
            <button
              type="button"
              className="btn btn-ghost btn-sm job-action-btn"
              onClick={handleSave}
              disabled={saving || status === "SAVED"}
            >
              {status === "SAVED" ? "Saved" : "Save"}
            </button>
          )}

          {isDirectInternal ? (
            !isApplied && (
              <button
                type="button"
                className="btn btn-primary btn-sm job-action-btn"
                onClick={() => (user ? setShowApplyBox((v) => !v) : navigate("/login"))}
              >
                Apply Directly
              </button>
            )
          ) : (
            <>
              {!isApplied && (
                <button
                  type="button"
                  className="btn btn-ghost btn-sm job-action-btn"
                  onClick={() => (user ? setShowApplyBox((v) => !v) : navigate("/login"))}
                >
                  Track
                </button>
              )}
              {job.url && (
                <a href={job.url} target="_blank" rel="noopener noreferrer" className="job-link">
                  Apply <Icon name="external" size={14} />
                </a>
              )}
            </>
          )}
        </div>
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
