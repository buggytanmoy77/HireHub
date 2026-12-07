import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import Icon from "../components/icons";
import {
  getApplications,
  updateApplication,
  deleteApplication,
} from "../services/applications";
import "./applications.css";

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
  const [saving, setSaving] = useState(false);
  const [savedFlag, setSavedFlag] = useState(false);
  const [error, setError] = useState("");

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

  return (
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
            <span className="app-managed-note">Updated by recruiter</span>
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

          {app.jobUrl && (
            <a
              href={app.jobUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-ghost btn-sm"
            >
              Posting <Icon name="external" size={14} />
            </a>
          )}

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
