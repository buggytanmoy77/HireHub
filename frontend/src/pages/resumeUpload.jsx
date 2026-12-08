import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import ResumeDropzone from "../components/resumeDropzone";
import Icon from "../components/icons";
import { useAuth } from "../context/authContext";
import { getMyResume, formatResumeName } from "../services/resume";

export default function ResumeUpload() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const [savedResume, setSavedResume] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    getMyResume()
      .then((resume) => {
        if (!cancelled) {
          setSavedResume(resume);
          setLoading(false);
        }
      })
      .catch(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="shell page-pad">
      <div className="page-head">
        <h1>{savedResume ? "Your Resume" : "Upload your resume"}</h1>
        <p className="lede">
          {savedResume
            ? "Your saved resume powers your job matches automatically every time you log in. Upload a new PDF only when you want to update it."
            : "We'll analyze your skills and experience, then match you to roles — with reasons."}
        </p>
      </div>

      {loading ? (
        <p className="muted">Checking for saved resume…</p>
      ) : (
        <div className={savedResume ? "resume-layout" : ""}>
          {savedResume && (
            <section className="panel saved-resume-card">
              <div className="saved-resume-head">
                <span className="dropzone-icon" aria-hidden="true">
                  <Icon name="file" size={22} />
                </span>
                <div className="saved-resume-info">
                  <span className="badge" style={{ marginBottom: "6px" }}>Active Resume</span>
                  <h2>{formatResumeName(savedResume.fileName, user?.name)}</h2>
                  <p className="muted" style={{ margin: 0, fontSize: "0.86rem" }}>
                    Last updated {new Date(savedResume.updatedAt).toLocaleDateString()}
                  </p>
                </div>
              </div>

              {savedResume.analysis?.summary && (
                <p className="saved-resume-summary">{savedResume.analysis.summary}</p>
              )}

              {savedResume.analysis?.skills?.length > 0 && (
                <div className="saved-resume-skills">
                  {savedResume.analysis.skills.slice(0, 10).map((skill) => (
                    <span key={skill} className="saved-skill-chip">{skill}</span>
                  ))}
                  {savedResume.analysis.skills.length > 10 && (
                    <span className="saved-skill-chip">
                      +{savedResume.analysis.skills.length - 10} more
                    </span>
                  )}
                </div>
              )}

              <div className="saved-resume-actions">
                <Link to="/jobs" className="btn btn-primary">
                  View Recommended Jobs <Icon name="arrowRight" size={16} />
                </Link>
                {savedResume.fileUrl && (
                  <a
                    href={savedResume.fileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="btn btn-ghost"
                  >
                    View PDF <Icon name="external" size={15} />
                  </a>
                )}
              </div>
            </section>
          )}

          <section className={`panel ${savedResume ? "" : "narrow"}`}>
            {savedResume && (
              <div style={{ marginBottom: "14px" }}>
                <h2 style={{ fontSize: "1.15rem", marginBottom: "4px" }}>Upload a new version (optional)</h2>
                <p className="muted" style={{ margin: 0, fontSize: "0.9rem" }}>
                  Uploading a new PDF replaces your active resume and refreshes your job matches.
                </p>
              </div>
            )}
            <ResumeDropzone onUploaded={() => navigate("/jobs")} />
          </section>
        </div>
      )}
    </div>
  );
}
