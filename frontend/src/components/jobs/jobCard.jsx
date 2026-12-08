import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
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

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [showResources, setShowResources] = useState(true);
  const [tracked, setTracked] = useState(job.userApplication || null);
  const [saving, setSaving] = useState(false);
  const [coverNote, setCoverNote] = useState("");
  const [drafting, setDrafting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [actionError, setActionError] = useState("");

  const title = toPlainText(job.title);
  const description = toPlainText(job.description);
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

  const metaParts = [
    job.location,
    job.salary,
    job.type,
    !isDirectInternal ? (job.sourceLabel || job.source) : null,
  ].filter(Boolean);

  useEffect(() => {
    if (!drawerOpen) return;
    function onKeyDown(e) {
      if (e.key === "Escape") setDrawerOpen(false);
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [drawerOpen]);

  function buildPayload(nextStatus, noteOverride) {
    return {
      jobListingId: job.dbId || undefined,
      jobTitle: title,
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
        jobTitle: title,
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
    <>
      <article className={`job-card ${isDirectInternal ? "is-direct" : ""}`}>
        <header className="job-card-head">
          <span className="company-badge" aria-hidden="true">{company[0].toUpperCase()}</span>
          <div className="job-card-title">
            <h3>
              <button
                type="button"
                className="job-title-trigger"
                onClick={() => setDrawerOpen(true)}
              >
                {title}
              </button>
            </h3>
            <p className="job-company-row">
              <span>{company}</span>
              {isDirectInternal && <span className="tag-direct-inline">Direct</span>}
            </p>
          </div>
          {matchScore !== null && (
            <span
              className={`match-pill ${matchScore >= 70 ? "is-high" : matchScore >= 45 ? "is-mid" : ""}`}
              title="Hybrid SBERT + skill overlap score"
            >
              {matchScore}%
            </span>
          )}
        </header>

        {metaParts.length > 0 && (
          <p className="job-meta-line">
            {metaParts.map((part, idx) => (
              <span key={`${part}-${idx}`} className={idx === 0 && (job.locationMatch === "exact" || job.locationMatch === "country") ? "is-loc-match" : ""}>
                {idx > 0 && <span className="meta-dot" aria-hidden="true">·</span>}
                {part}
              </span>
            ))}
          </p>
        )}

        {description && <p className="job-card-desc">{description}</p>}

        {skillGap && requiredCount > 0 && (
          <div className="job-skill-summary">
            <div className="skill-gap-head">
              <span>
                <strong>{matched.length}/{requiredCount}</strong> skills matched
                {missing.length > 0 ? ` · ${missing.length} gap${missing.length > 1 ? "s" : ""}` : " · Full match"}
              </span>
              {typeof skillGap.skillMatchPercent === "number" && (
                <span>{skillGap.skillMatchPercent}%</span>
              )}
            </div>
            <div className="skill-bar" aria-hidden="true">
              <span
                className="skill-bar-fill"
                style={{ width: `${skillGap.skillMatchPercent ?? 0}%` }}
              />
            </div>
          </div>
        )}

        {skillGap && requiredCount === 0 && job.hasFullDescription === false && (
          <p className="skill-gap-note">
            Snippet preview — inspect role or open full posting for detailed skills.
          </p>
        )}

        {actionError && <p className="error-text">{actionError}</p>}

        <footer className="job-card-foot">
          <span className="job-posted">
            {posted && <><Icon name="clock" size={13} />{posted}</>}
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

            <button
              type="button"
              className="btn btn-primary btn-sm job-action-btn"
              onClick={() => setDrawerOpen(true)}
            >
              {isDirectInternal ? (isApplied ? "Details" : "Apply") : "Inspect"}
              <Icon name="arrowRight" size={13} />
            </button>
          </div>
        </footer>
      </article>

      {drawerOpen &&
        createPortal(
          <div className="job-drawer-backdrop" onClick={() => setDrawerOpen(false)}>
            <aside
              className="job-drawer"
              role="dialog"
              aria-modal="true"
              aria-label={title}
              onClick={(e) => e.stopPropagation()}
            >
              <header className="job-drawer-head">
                <div className="job-drawer-head-info">
                  <div className="job-drawer-kicker">
                    <span>{company}</span>
                    {isDirectInternal && <span className="tag-direct-inline">HireHub Direct</span>}
                    {matchScore !== null && (
                      <span className={`match-pill ${matchScore >= 70 ? "is-high" : matchScore >= 45 ? "is-mid" : ""}`}>
                        {matchScore}% match
                      </span>
                    )}
                  </div>
                  <h2>{title}</h2>
                  {metaParts.length > 0 && (
                    <p className="job-meta-line" style={{ marginTop: "6px" }}>
                      {metaParts.join(" · ")}
                      {posted ? ` · ${posted}` : ""}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  className="job-drawer-close"
                  aria-label="Close job details"
                  onClick={() => setDrawerOpen(false)}
                >
                  <Icon name="close" size={18} />
                </button>
              </header>

              <div className="job-drawer-body">
                {description && (
                  <section className="drawer-section">
                    <h3 className="drawer-label">Role overview</h3>
                    <p className="drawer-desc">{description}</p>
                  </section>
                )}

                {skillGap && requiredCount > 0 && (
                  <section className="drawer-section">
                    <div className="skill-gap-head" style={{ marginBottom: "8px" }}>
                      <h3 className="drawer-label" style={{ margin: 0 }}>
                        Skill alignment ({matched.length}/{requiredCount})
                      </h3>
                      {typeof skillGap.skillMatchPercent === "number" && (
                        <span>{skillGap.skillMatchPercent}% skill fit</span>
                      )}
                    </div>
                    <div className="skill-bar" aria-hidden="true" style={{ marginBottom: "12px" }}>
                      <span
                        className="skill-bar-fill"
                        style={{ width: `${skillGap.skillMatchPercent ?? 0}%` }}
                      />
                    </div>
                    <ul className="skill-chips">
                      {matched.map((skill) => (
                        <li key={`m-${skill}`} className="skill-chip is-matched">
                          ✓ {skill}
                        </li>
                      ))}
                      {missing.map((skill) => (
                        <li key={`g-${skill}`} className="skill-chip is-missing">
                          + {skill}
                        </li>
                      ))}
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
                  </section>
                )}

                <section className="drawer-section">
                  <div className="apply-drawer-head" style={{ marginBottom: "10px" }}>
                    <h3 className="drawer-label" style={{ margin: 0 }}>
                      {isDirectInternal ? "Direct In-Platform Application" : "Prepare & Track Application"}
                    </h3>
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={handleDraftPitch}
                      disabled={drafting}
                    >
                      <Icon name="sparkle" size={14} />
                      {drafting ? "Drafting…" : "Draft cover note"}
                    </button>
                  </div>

                  {isApplied ? (
                    <div className="drawer-applied-banner">
                      <span className={`app-status-pill status-${status.toLowerCase()}`}>
                        {STATUS_LABELS[status] || status}
                      </span>
                      <span>You have already tracked/submitted this application.</span>
                    </div>
                  ) : (
                    <form className="apply-drawer" onSubmit={handleMarkApplied}>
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
                          onClick={handleSave}
                          disabled={saving || status === "SAVED"}
                        >
                          {status === "SAVED" ? "Saved" : "Save for later"}
                        </button>
                      </div>
                    </form>
                  )}
                </section>
              </div>

              {!isDirectInternal && job.url && (
                <footer className="job-drawer-foot">
                  <span className="muted" style={{ fontSize: "0.84rem" }}>
                    External listing · {job.sourceLabel || job.source || "Employer site"}
                  </span>
                  <a
                    href={job.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-primary btn-sm"
                  >
                    Open full posting <Icon name="external" size={14} />
                  </a>
                </footer>
              )}
            </aside>
          </div>,
          document.body
        )}
    </>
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
