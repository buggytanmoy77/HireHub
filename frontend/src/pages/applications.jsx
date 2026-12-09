import { useState, useEffect, useCallback } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import Icon from "../components/icons";
import {
  getApplications,
  trackOrApply,
  updateApplication,
  deleteApplication,
  generateCoverPitch,
} from "../services/applications";
import "../components/jobs/jobs.css";
import "./applications.css";

function toPlainText(html = "") {
  if (!html) return "";
  return new DOMParser().parseFromString(html, "text/html").body.textContent?.trim() ?? "";
}

const STAGE_TABS = [
  { key: "ALL", label: "All" },
  { key: "SAVED", label: "Saved" },
  { key: "APPLIED", label: "Applied" },
  { key: "UNDER_REVIEW", label: "Under Review" },
  { key: "INTERVIEW", label: "Interview" },
  { key: "OFFER", label: "Offer" },
  { key: "REJECTED", label: "Rejected" },
];

const STATUS_LABELS = {
  SAVED: "Saved",
  APPLIED: "Applied",
  UNDER_REVIEW: "Under Review",
  INTERVIEW: "Interview",
  OFFER: "Offer",
  REJECTED: "Rejected",
};

function ApplicationCard({ app, onUpdated, onRemoved }) {
  const [notes, setNotes] = useState(app.notes || "");
  const [coverNote, setCoverNote] = useState(app.coverNote || "");
  const [saving, setSaving] = useState(false);
  const [drafting, setDrafting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [error, setError] = useState("");
  const [drawerError, setDrawerError] = useState("");

  const isSaved = app.status === "SAVED";
  const plainDescription = toPlainText(app.jobDescription || "");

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

  async function handleStatusChange(nextStatus) {
    setSaving(true);
    setError("");
    try {
      const res = await updateApplication(app.id, { status: nextStatus });
      onUpdated(res.application);
    } catch (err) {
      setError(err.response?.data?.message || "Could not update status");
    } finally {
      setSaving(false);
    }
  }

  async function handleApplySubmit(e) {
    e?.preventDefault();
    setSaving(true);
    setDrawerError("");
    try {
      const res = app.isDirectInternal
        ? await trackOrApply({
            jobListingId: app.jobListingId,
            jobTitle: app.jobTitle,
            company: app.company,
            location: app.location,
            jobUrl: app.jobUrl,
            source: app.source,
            status: "APPLIED",
            coverNote,
          })
        : await updateApplication(app.id, {
            status: "APPLIED",
            coverNote,
          });
      onUpdated(res.application);
    } catch (err) {
      setDrawerError(err.response?.data?.message || "Failed to submit application");
    } finally {
      setSaving(false);
    }
  }

  async function handleDraftPitch() {
    setDrafting(true);
    setDrawerError("");
    try {
      const res = await generateCoverPitch({
        jobTitle: app.jobTitle,
        company: app.company || "",
        description: plainDescription,
        matchedSkills: app.jobSkills || [],
      });
      setCoverNote(res.pitch || "");
    } catch (err) {
      setDrawerError(err.response?.data?.message || "Could not generate draft");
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

  async function handleSaveNotes(e) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await updateApplication(app.id, { notes });
      onUpdated(res.application);
      setSavedFlag(true);
      setTimeout(() => setSavedFlag(false), 1800);
    } catch (err) {
      setError(err.response?.data?.message || "Could not save notes");
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    setSaving(true);
    try {
      await deleteApplication(app.id);
      onRemoved(app.id);
    } catch (err) {
      setError(err.response?.data?.message || "Could not remove application");
      setSaving(false);
    }
  }

  const drawerMeta = [
    app.location,
    app.jobSalary,
    app.jobType,
    !app.isDirectInternal ? app.source : null,
  ].filter(Boolean);

  return (
    <>
      <article className={`app-card ${app.isDirectInternal ? "is-direct" : ""}`}>
        <div className="app-card-top">
          <div className="app-card-info">
            <h3>{app.jobTitle}</h3>
            <div className="app-card-meta">
              <span>{app.company || "Company undisclosed"}</span>
              {app.location && <span>· {app.location}</span>}
              <span className={`app-source-badge ${app.isDirectInternal ? "is-direct" : ""}`}>
                {app.isDirectInternal ? "HireHub Direct" : app.source || "External"}
              </span>
              {app.appliedAt && (
                <span>· Applied {new Date(app.appliedAt).toLocaleDateString()}</span>
              )}
            </div>
          </div>

          <div className="app-card-controls">
            <span className={`app-status-pill status-${app.status.toLowerCase()}`}>
              {STATUS_LABELS[app.status] || app.status}
            </span>

            {app.isDirectInternal ? (
              !isSaved && <span className="app-managed-note">Updated by recruiter</span>
            ) : (
              <select
                className="input app-status-select"
                value={app.status}
                disabled={saving}
                onChange={(e) => handleStatusChange(e.target.value)}
                aria-label={`Status for ${app.jobTitle}`}
              >
                {STAGE_TABS.filter((t) => t.key !== "ALL").map((stage) => (
                  <option key={stage.key} value={stage.key}>
                    {stage.label}
                  </option>
                ))}
              </select>
            )}

            {!app.isDirectInternal && app.jobUrl && (
              <a
                href={app.jobUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-ghost btn-sm"
              >
                Open posting <Icon name="external" size={14} />
              </a>
            )}

            <button
              type="button"
              className={`btn btn-sm ${isSaved ? "btn-primary" : "btn-ghost"}`}
              onClick={() => {
                setCoverNote(app.coverNote || "");
                setDrawerError("");
                setDrawerOpen(true);
              }}
              disabled={saving}
            >
              {isSaved ? (app.isDirectInternal ? "Apply" : "Inspect & Apply") : "Details"}
            </button>

            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={handleDelete}
              disabled={saving}
            >
              Remove
            </button>
          </div>
        </div>

        {error && <p className="error-text">{error}</p>}

        <div className="app-notes-box">
          {app.coverNote && (
            <div className="app-cover-preview">
              <strong>Cover note:</strong> {app.coverNote}
            </div>
          )}

          <form className="app-notes-row" onSubmit={handleSaveNotes}>
            <input
              type="text"
              className="input app-notes-input"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Add personal notes (recruiter contact, interview date, prep topics)…"
            />
            <button type="submit" className="btn btn-ghost btn-sm" disabled={saving}>
              {savedFlag ? "Saved!" : "Save note"}
            </button>
          </form>
        </div>
      </article>

      {drawerOpen &&
        createPortal(
          <div className="job-drawer-backdrop" onClick={() => setDrawerOpen(false)}>
            <aside
              className="job-drawer"
              role="dialog"
              aria-modal="true"
              aria-label={app.jobTitle}
              onClick={(e) => e.stopPropagation()}
            >
              <header className="job-drawer-head">
                <div className="job-drawer-head-info">
                  <div className="job-drawer-kicker">
                    <span>{app.company || "Company undisclosed"}</span>
                    {app.isDirectInternal && (
                      <span className="tag-direct-inline">HireHub Direct</span>
                    )}
                    <span className={`app-status-pill status-${app.status.toLowerCase()}`}>
                      {STATUS_LABELS[app.status] || app.status}
                    </span>
                  </div>
                  <h2>{app.jobTitle}</h2>
                  {drawerMeta.length > 0 && (
                    <p className="job-meta-line" style={{ marginTop: "6px" }}>
                      {drawerMeta.join(" · ")}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  className="job-drawer-close"
                  aria-label="Close application details"
                  onClick={() => setDrawerOpen(false)}
                >
                  <Icon name="close" size={18} />
                </button>
              </header>

              <div className="job-drawer-body">
                {plainDescription && (
                  <section className="drawer-section">
                    <h3 className="drawer-label">Role overview</h3>
                    <p className="drawer-desc">{plainDescription}</p>
                  </section>
                )}

                {Array.isArray(app.jobSkills) && app.jobSkills.length > 0 && (
                  <section className="drawer-section">
                    <h3 className="drawer-label">Listed skills</h3>
                    <ul className="skill-chips">
                      {app.jobSkills.map((skill) => (
                        <li key={skill} className="skill-chip">
                          {skill}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}

                <section className="drawer-section">
                  <div className="apply-drawer-head" style={{ marginBottom: "10px" }}>
                    <h3 className="drawer-label" style={{ margin: 0 }}>
                      {app.isDirectInternal
                        ? "Direct In-Platform Application"
                        : "Prepare & Track Application"}
                    </h3>
                    {isSaved && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={handleDraftPitch}
                        disabled={drafting}
                      >
                        <Icon name="sparkle" size={14} />
                        {drafting ? "Drafting…" : "Draft cover note"}
                      </button>
                    )}
                  </div>

                  {!isSaved ? (
                    <div style={{ display: "grid", gap: "12px" }}>
                      <div className="drawer-applied-banner">
                        <span className={`app-status-pill status-${app.status.toLowerCase()}`}>
                          {STATUS_LABELS[app.status] || app.status}
                        </span>
                        <span>
                          {app.appliedAt
                            ? `Applied on ${new Date(app.appliedAt).toLocaleDateString()}.`
                            : "Application tracked."}
                        </span>
                      </div>
                      {app.coverNote && (
                        <div className="app-cover-preview">
                          <strong>Cover note:</strong> {app.coverNote}
                        </div>
                      )}
                      {app.resumeUrl && (
                        <div>
                          <a
                            href={app.resumeUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="btn btn-ghost btn-sm"
                          >
                            View submitted resume <Icon name="external" size={14} />
                          </a>
                        </div>
                      )}
                    </div>
                  ) : (
                    <form className="apply-drawer" onSubmit={handleApplySubmit}>
                      <textarea
                        className="input apply-textarea"
                        rows={4}
                        value={coverNote}
                        onChange={(e) => setCoverNote(e.target.value)}
                        placeholder={
                          app.isDirectInternal
                            ? "Add an optional cover note (your uploaded resume will be attached automatically)…"
                            : "Optional: draft a cover note to copy before applying on the external site…"
                        }
                      />
                      {drawerError && <p className="error-text">{drawerError}</p>}
                      <div className="apply-drawer-actions">
                        {!app.isDirectInternal && coverNote && (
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
                            : app.isDirectInternal
                              ? "Submit Application"
                              : "Mark as Applied"}
                        </button>
                      </div>
                    </form>
                  )}
                </section>
              </div>

              {!app.isDirectInternal && app.jobUrl && (
                <footer className="job-drawer-foot">
                  <span className="muted" style={{ fontSize: "0.84rem" }}>
                    External listing · {app.source || "Employer site"}
                  </span>
                  <a
                    href={app.jobUrl}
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

export default function Applications() {
  const [applications, setApplications] = useState([]);
  const [counts, setCounts] = useState({});
  const [activeTab, setActiveTab] = useState("ALL");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const fetchApps = useCallback(() => {
    getApplications()
      .then((res) => {
        setApplications(res.applications || []);
        setCounts(res.counts || {});
        setLoading(false);
      })
      .catch((err) => {
        setError(err.response?.data?.message || "Failed to load applications");
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    fetchApps();
  }, [fetchApps]);

  function handleUpdated(updated) {
    setApplications((prev) =>
      prev.map((item) => (item.id === updated.id ? updated : item))
    );
    fetchApps();
  }

  function handleRemoved(deletedId) {
    setApplications((prev) => prev.filter((item) => item.id !== deletedId));
    fetchApps();
  }

  const visible =
    activeTab === "ALL"
      ? applications
      : applications.filter((a) => a.status === activeTab);

  return (
    <div className="shell page-pad">
      <div className="page-head">
        <h1>Application Tracker</h1>
        <p className="lede">
          Monitor your saved roles, external applications, and live HireHub Direct review stages in one place.
        </p>
      </div>

      <div className="app-tabs" role="tablist" aria-label="Application stages">
        {STAGE_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            role="tab"
            aria-selected={activeTab === tab.key}
            className={`app-tab ${activeTab === tab.key ? "is-active" : ""}`}
            onClick={() => setActiveTab(tab.key)}
          >
            <span>{tab.label}</span>
            <span className="app-tab-count">({counts[tab.key] ?? 0})</span>
          </button>
        ))}
      </div>

      {loading ? (
        <p className="muted">Loading your applications…</p>
      ) : error ? (
        <div className="empty-state">
          <h3>Couldn't load applications</h3>
          <p className="muted">{error}</p>
        </div>
      ) : visible.length === 0 ? (
        <div className="empty-state">
          <h3>
            {activeTab === "ALL"
              ? "No tracked applications yet"
              : `No applications in "${STATUS_LABELS[activeTab]}"`}
          </h3>
          <p className="muted">
            Save or apply to roles from your recommended jobs feed to track them here.
          </p>
          <Link to="/jobs" className="btn btn-primary">Browse recommended jobs</Link>
        </div>
      ) : (
        <div className="app-list">
          {visible.map((app) => (
            <ApplicationCard
              key={app.id}
              app={app}
              onUpdated={handleUpdated}
              onRemoved={handleRemoved}
            />
          ))}
        </div>
      )}
    </div>
  );
}
