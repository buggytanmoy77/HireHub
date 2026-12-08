import { Navigate, useLocation } from "react-router-dom";
import { useAuth } from "../context/authContext";

export default function ProtectedRoute({ children, allowedRoles }) {
  const { user, loading } = useAuth();
  const location = useLocation();

  if (loading) return <div className="shell page-pad muted">Loading…</div>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  if (Array.isArray(allowedRoles) && allowedRoles.length > 0) {
    const role = user.role || "CANDIDATE";
    if (!allowedRoles.includes(role)) {
      return (
        <Navigate
          to={role === "RECRUITER" ? "/recruiter" : "/jobs"}
          replace
        />
      );
    }
  }

  return children;
}
