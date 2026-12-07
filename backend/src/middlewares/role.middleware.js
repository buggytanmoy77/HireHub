const prisma = require("../config/db");

const requireRecruiter = async (req, res, next) => {
  try {
    const user = await prisma.user.findUnique({
      where: { id: req.user.id },
      select: { role: true },
    });

    if (!user || user.role !== "RECRUITER") {
      return res.status(403).json({
        message: "Recruiter access required",
      });
    }

    req.user.role = user.role;
    return next();
  } catch (error) {
    console.error("Role check error:", error);
    return res.status(500).json({
      message: "Failed to verify user role",
    });
  }
};

module.exports = {
  requireRecruiter,
};
