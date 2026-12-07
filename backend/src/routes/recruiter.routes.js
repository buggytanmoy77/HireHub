const express = require("express");

const authMiddleware = require("../middlewares/auth.middleware");
const { requireRecruiter } = require("../middlewares/role.middleware");
const {
  postRecruiterJob,
  getRecruiterJobs,
  patchApplicantStatus,
} = require("../controllers/recruiter.controller");

const router = express.Router();

router.use(authMiddleware, requireRecruiter);

router.get("/jobs", getRecruiterJobs);
router.post("/jobs", postRecruiterJob);
router.patch("/applications/:id/status", patchApplicantStatus);

module.exports = router;
