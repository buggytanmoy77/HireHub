import { useState, useEffect, useCallback } from "react";
import { Link } from "react-router-dom";
import { useAuth } from "../context/authContext";
import Icon from "../components/icons";
import {
  getRecruiterJobs,
  postRecruiterJob,
  updateApplicantStatus,
} from "../services/recruiter";
import "./recruiter.css";

const REVIEW_STATUSES = [
  { value: "APPLIED", label: "Applied" },
  { value: "UNDER_REVIEW", label: "Under Review" },
  { value: "INTERVIEW", label: "Interview" },
  { value: "OFFER", label: "Offer" },
  { value: "REJECTED", label: "Rejected" },
];

export default function Recruiter() {
  const { user } = useAuth();
  const [jobs, setJobs] = useState([]);
  const [loading, setLoading] = useState(user?.role === "RECRUITER");
  const [form, setForm] = useState({
    title: "",
    company: "",
    location: "Bengaluru, India",
    salary: "",
    type: "Internship",
    description: "",
  });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadJobs = useCallback(() => {
    if (user?.role !== "RECRUITER") {
      return;
    }
    getRecruiterJobs()
      .then((res) => {
        setJobs(res.jobs || []);
        setLoading(false);
      })
      .catch((err) => {
        setError(err.response?.data?.message || "Failed to load postings");
        setLoading(false);
      });
  }, [user]);

  useEffect(() => {
    if (user?.role !== "RECRUITER") return;
    let cancelled = false;
    getRecruiterJobs()
      .then((res) => {
        if (!cancelled) {
          setJobs(res.jobs || []);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err.response?.data?.message || "Failed to load postings");
          setLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  async function handlePost(e) {
    e.preventDefault();
    setSubmitting(true);
    setError("");
    setSuccess("");
    try {
      await postRecruiterJob(form);
      setForm({
        title: "",
        company: "",
        location: "Bengaluru, India",
        salary: "",
        type: "Internship",
        description: "",
      });
      setSuccess("Opening posted! Matching students will see it with HireHub Direct apply.");
      loadJobs();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to create job posting");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleStatusUpdate(applicationId, status) {
    try {
      await updateApplicantStatus(applicationId, status);
      loadJobs();
    } catch (err) {
      setError(err.response?.data?.message || "Failed to update applicant status");
    }
  }

  if (user?.role !== "RECRUITER") {
    return (
      <div className="shell page-pad">
        <div className="empty-state">
          <h3>Recruiter Portal</h3>
          <p className="muted">
            Sign up with a Recruiter / Campus account to post HireHub Direct openings and review in-platform student applications.
          </p>
          <Link to="/signup?role=recruiter" className="btn btn-primary">Create Recruiter Account</Link>
        </div>
      </div>
    );
  }

  return (
    <div className="shell page-pad">
      <div className="page-head">
        <h1>Recruiter &amp; Campus Portal</h1>
        <p className="lede">
          Post HireHub Direct roles so candidates apply in-platform without redirects, then review resumes and update application stages live.
        </p>
      </div>

      <div className="recruiter-layout">
        <section className="recruiter-panel">
          <h2>Post a Direct Opening</h2>
          <form className="form" onSubmit={handlePost}>
            <label className="field">
              <span>Role title</span>
              <input
                className="input"
                value={form.title}
                onChange={(e) => setForm({ ...form, title: e.target.value })}
                placeholder="e.g. Backend Engineering Intern"
                required
              />
            </label>
            <label className="field">
              <span>Company / Lab</span>
              <input
                className="input"
                value={form.company}
                onChange={(e) => setForm({ ...form, company: e.target.value })}
                placeholder="e.g. Acme Tech India"
                required
              />
            </label>
            <label className="field">
              <span>Location</span>
              <input
                className="input"
                value={form.location}
                onChange={(e) => setForm({ ...form, location: e.target.value })}
                placeholder="e.g. Bengaluru, India"
              />
            </label>
            <label className="field">
              <span>Stipend / Salary (optional)</span>
              <input
                className="input"
                value={form.salary}
                onChange={(e) => setForm({ ...form, salary: e.target.value })}
                placeholder="e.g. ₹35,000 / month"
              />
            </label>
            <label className="field">
              <span>Job type</span>
              <select
                className="input"
                value={form.type}
                onChange={(e) => setForm({ ...form, type: e.target.value })}
              >
                <option value="Internship">Internship</option>
                <option value="Full-time">Full-time</option>
                <option value="Part-time">Part-time</option>
                <option value="Contract">Contract</option>
              </select>
            </label>
            <label className="field">
              <span>Description &amp; required skills</span>
              <textarea
                className="input"
                rows={5}
                value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })}
                placeholder="Describe responsibilities and stack (e.g. Node.js, PostgreSQL, React, Docker)…"
                required
              />
            </label>
            {error && <p className="error-text">{error}</p>}
            {success && <p className="muted" style={{ color: "var(--success)", fontWeight: 600 }}>{success}</p>}
            <button type="submit" className="btn btn-primary btn-block" disabled={submitting}>
              {submitting ? "Posting…" : "Publish Opening"}
            </button>
          </form>
        </section>

        <section>
          <h2 className="subhead" style={{ marginTop: 0 }}>
            Your Direct Postings ({jobs.length})
          </h2>

          {loading ? (
            <p className="muted">Loading postings…</p>
          ) : jobs.length === 0 ? (
            <div className="empty-state">
              <h3>No direct openings posted yet</h3>
              <p className="muted">Publish a role on the left to start receiving in-platform student applications.</p>
            </div>
          ) : (
            <div className="recruiter-jobs-list">
              {jobs.map((job) => (
                <article key={job.id} className="recruiter-job-card">
                  <div className="recruiter-job-head">
                    <div>
                      <h3>{job.title}</h3>
                      <p className="recruiter-job-sub">
                        {job.company} · {job.location} {job.type ? `· ${job.type}` : ""}
                      </p>
                    </div>
                    <span className="app-status-pill status-applied">
                      {job.applicantCount} applicant{job.applicantCount === 1 ? "" : "s"}
                    </span>
                  </div>

                  {job.extractedSkills?.length > 0 && (
                    <div className="recruiter-skills">
                      {job.extractedSkills.map((skill) => (
                        <span key={skill} className="recruiter-skill-pill">{skill}</span>
                      ))}
                    </div>
                  )}

                  <div className="applicant-list">
                    {job.applications.length === 0 ? (
                      <p className="muted" style={{ margin: 0, fontSize: "0.86rem" }}>
                        Waiting for candidate applications…
                      </p>
                    ) : (
                      job.applications.map((app) => (
                        <div key={app.id} className="applicant-row">
                          <div className="applicant-info">
                            <strong>{app.candidate?.name}</strong>
                            <span>{app.candidate?.email}</span>
                          </div>

                          <div className="applicant-controls">
                            {app.resumeUrl && (
                              <a
                                href={app.resumeUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="btn btn-ghost btn-sm"
                              >
                                Resume <Icon name="external" size={14} />
                              </a>
                            )}
                            <select
                              className="input app-status-select"
                              value={app.status}
                              onChange={(e) => handleStatusUpdate(app.id, e.target.value)}
                              aria-label={`Review status for ${app.candidate?.name}`}
                            >
                              {REVIEW_STATUSES.map((s) => (
                                <option key={s.value} value={s.value}>
                                  {s.label}
                                </option>
                              ))}
                            </select>
                          </div>

                          {app.coverNote && (
                            <p className="applicant-cover">"{app.coverNote}"</p>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
