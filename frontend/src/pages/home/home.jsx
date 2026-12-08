import { Navigate } from "react-router-dom";
import { useAuth } from "../../context/authContext";
import ResumeHero from "./resumeHero";
import TrendingJobs from "./trendingJobs";
import "./home.css";

// Home doubles as the candidate dashboard; recruiters go straight to the Recruiter Portal.
export default function Home() {
  const { user, loading } = useAuth();

  if (!loading && user?.role === "RECRUITER") {
    return <Navigate to="/recruiter" replace />;
  }

  return (
    <>
      <ResumeHero />
      <TrendingJobs />
    </>
  );
}
