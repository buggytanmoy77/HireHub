import { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import { useAuth } from "../../context/authContext";
import ResumeDropzone from "../../components/resumeDropzone";
import Icon from "../../components/icons";
import { getMyResume, formatResumeName } from "../../services/resume";

const STEPS = [
  { title: "Upload your resume", text: "We read it — no long forms to fill." },
  { title: "Get matched roles, with reasons", text: "Not just a score — an explanation." },
  { title: "See your skill gaps", text: "Know what to learn before you apply." },
];

const PERKS = ["Free to use", "Results in under a minute", "Your data stays private"];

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
    <section className="hero">
      <div className="shell hero-grid">
        <div className="hero-copy">
          {user ? (
            <p className="eyebrow">Welcome back, {firstName}</p>
          ) : (
            <p className="eyebrow"><Icon name="sparkle" size={14} /> AI-powered job matching</p>
          )}

          <h1>
            Upload your resume.
            <br />
            Get jobs that <em>actually fit.</em>
          </h1>

          <p className="lede">
            Upload your resume once to get personalized recommendations and
            opportunities — matched to your real skills, with a clear
            explanation of why each role fits and what's missing.
          </p>

          <div className="hero-ctas">
            {user ? (
              <Link to="/jobs" className="btn btn-primary btn-lg">
                View my recommendations <Icon name="arrowRight" size={18} />
              </Link>
            ) : (
              <Link to="/resume" className="btn btn-primary btn-lg">
                <Icon name="upload" size={18} /> Upload Resume
              </Link>
            )}
            <a href="#trending" className="btn btn-ghost btn-lg">Browse trending jobs</a>
          </div>

          <ul className="perks">
            {PERKS.map((perk) => (
              <li key={perk}><Icon name="check" size={16} />{perk}</li>
            ))}
          </ul>
        </div>

        <div className="hero-card">
          {user ? (
            savedResume && !showReplace ? (
              <>
                <span className="badge" style={{ marginBottom: "10px" }}>Saved Resume Active</span>
                <h2 className="hero-card-title" style={{ wordBreak: "break-word" }}>
                  {formatResumeName(savedResume.fileName, user.name)}
                </h2>
                <p className="muted">
                  Uploaded {new Date(savedResume.updatedAt).toLocaleDateString()}. Your job matches use this resume automatically.
                </p>
                <div style={{ display: "grid", gap: "10px", marginTop: "14px" }}>
                  <Link to="/jobs" className="btn btn-primary btn-block">
                    Go to Recommended Jobs <Icon name="arrowRight" size={16} />
                  </Link>
                  <div style={{ display: "flex", gap: "8px" }}>
                    {savedResume.fileUrl && (
                      <a
                        href={savedResume.fileUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-ghost btn-sm"
                        style={{ flex: 1 }}
                      >
                        View PDF <Icon name="external" size={14} />
                      </a>
                    )}
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      style={{ flex: 1 }}
                      onClick={() => setShowReplace(true)}
                    >
                      Upload New Resume
                    </button>
                  </div>
                </div>
              </>
            ) : (
              <>
                <h2 className="hero-card-title">
                  {savedResume ? "Replace your resume" : "Get personalized recommendations"}
                </h2>
                <p className="muted">Drop in your latest resume and we'll match you to roles in under a minute.</p>
                <ResumeDropzone onUploaded={() => navigate("/jobs")} />
                {savedResume && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm btn-block"
                    style={{ marginTop: "10px" }}
                    onClick={() => setShowReplace(false)}
                  >
                    Keep current resume ({formatResumeName(savedResume.fileName, user.name)})
                  </button>
                )}
              </>
            )
          ) : (
            <>
              <h2 className="hero-card-title">How it works</h2>
              <ol className="steps">
                {STEPS.map((step, i) => (
                  <li key={step.title} className="step">
                    <span className="step-num">{i + 1}</span>
                    <div>
                      <strong>{step.title}</strong>
                      <span className="muted">{step.text}</span>
                    </div>
                  </li>
                ))}
              </ol>
              <Link to="/signup" className="btn btn-primary btn-block">Create a free account</Link>
            </>
          )}
        </div>
      </div>
    </section>
  );
}
