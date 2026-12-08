import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/authContext";
import ResumeDropzone from "../../components/resumeDropzone";
import Icon from "../../components/icons";
import heroRunner from "../../assets/hero-runner.jpg";
import { getMyResume, formatResumeName } from "../../services/resume";

const PROCESS_STEPS = [
  {
    num: "01",
    title: "Upload your resume once",
    text: "Drop a PDF and skip repetitive profile forms. Your skills and experience are extracted automatically.",
  },
  {
    num: "02",
    title: "Ranked by explainable fit",
    text: "Every opening shows why it matches your background—combining semantic similarity with verified skill overlap.",
  },
  {
    num: "03",
    title: "Bridge gaps before applying",
    text: "Spot missing requirements early and jump straight to curated free courses, playlists, and docs.",
  },
];

export default function ResumeHero() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const firstName = user?.name?.split(" ")[0];
  const [savedResume, setSavedResume] = useState(null);
  const [showReplace, setShowReplace] = useState(false);

  useEffect(() => {
    if (!user || user.role === "RECRUITER") return;
    let cancelled = false;
    getMyResume()
      .then((resume) => {
        if (!cancelled) setSavedResume(resume);
      })
      .catch(() => {
        if (!cancelled) setSavedResume(null);
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  return (
    <>
      <section className="hero">
        <div className="shell hero-grid">
          <div className="hero-stage">
            <div className="hero-visual">
              <img
                src={heroRunner}
                alt="Young professional running forward with a briefcase toward career opportunities"
                className="hero-runner-img"
              />
            </div>

            <div className="hero-caption-bar">
              <span>Semantic + Skill Ranking</span>
              <span>India &amp; Remote</span>
              <span>Free for Candidates</span>
            </div>
          </div>

          <div className="hero-copy">
            <p className="eyebrow">
              {user ? `Welcome back, ${firstName}` : "HireHub · Career Intelligence"}
            </p>

            <h1>
              Step toward roles
              <br />
              that <em>actually fit.</em>
            </h1>

            <p className="lede">
              Upload your resume once. See opportunities ranked against your real
              skills, understand what is missing, and move toward the right offer
              with clarity.
            </p>

            <div className="hero-ctas">
              {user ? (
                <Link to="/jobs" className="btn btn-primary btn-lg">
                  View my matches <Icon name="arrowRight" size={17} />
                </Link>
              ) : (
                <Link to="/resume" className="btn btn-primary btn-lg">
                  Upload Resume <Icon name="arrowRight" size={17} />
                </Link>
              )}
              <a href="#trending" className="btn btn-ghost btn-lg">
                Browse openings
              </a>
            </div>

            {user && (
              <div className="hero-inset-card hero-inset-card--right">
                {savedResume && !showReplace ? (
                  <>
                    <span className="badge" style={{ marginBottom: "10px" }}>
                      Active Resume
                    </span>
                    <h2 className="hero-card-title" style={{ wordBreak: "break-word" }}>
                      {formatResumeName(savedResume.fileName, user.name)}
                    </h2>
                    <p className="muted" style={{ marginBottom: "16px", fontSize: "0.88rem" }}>
                      Updated {new Date(savedResume.updatedAt).toLocaleDateString()}. Used
                      automatically for your matches.
                    </p>
                    <div style={{ display: "flex", flexWrap: "wrap", gap: "8px" }}>
                      <Link to="/jobs" className="btn btn-primary btn-sm" style={{ flex: "1 1 160px" }}>
                        Open Matches <Icon name="arrowRight" size={15} />
                      </Link>
                      {savedResume.fileUrl && (
                        <a
                          href={savedResume.fileUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="btn btn-ghost btn-sm"
                        >
                          View PDF <Icon name="external" size={14} />
                        </a>
                      )}
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => setShowReplace(true)}
                      >
                        Replace
                      </button>
                    </div>
                  </>
                ) : (
                  <>
                    <h2 className="hero-card-title">
                      {savedResume ? "Replace your resume" : "Start with your resume"}
                    </h2>
                    <p className="muted">
                      Drop in a PDF to unlock personalized matches and skill-gap diagnostics.
                    </p>
                    <ResumeDropzone onUploaded={() => navigate("/jobs")} />
                    {savedResume && (
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm btn-block"
                        style={{ marginTop: "10px" }}
                        onClick={() => setShowReplace(false)}
                      >
                        Keep current ({formatResumeName(savedResume.fileName, user.name)})
                      </button>
                    )}
                  </>
                )}
              </div>
            )}
          </div>
        </div>
      </section>

      <section className="process-band" aria-label="How HireHub works">
        <div className="shell process-grid">
          {PROCESS_STEPS.map((step) => (
            <div key={step.num} className="process-item">
              <span className="process-num">{step.num}</span>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
