const prisma = require("../config/db");

const requireRole = (expectedRole, errorMessage) => async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { role: true },
    });

    const actualRole = user?.role || "CANDIDATE";
    if (!user || actualRole !== expectedRole) {
      return res.status(403).json({
        message: errorMessage,
      });
    }

    req.user.role = actualRole;
    return next();
  } catch (error) {
    console.error("Role check error:", error);
    return res.status(500).json({
      message: "Failed to verify user role",
    });
  }
};

const requireRecruiter = requireRole("RECRUITER", "Recruiter access required");
const requireCandidate = requireRole(
  "CANDIDATE",
  "Student / Candidate account required"
);

module.exports = {
  requireRole,
  requireRecruiter,
  requireCandidate,
};
