const {
  createInternalJob,
  listRecruiterJobs,
  updateApplicantStatus,
} = require("../services/recruiter.service");

const postRecruiterJob = async (req, res) => {
  try {
    const job = await createInternalJob(req.user.id, req.body);
    return res.status(201).json({
      message: "Job posted directly on HireHub",
      job,
    });
  } catch (error) {
    console.error("Post recruiter job error:", error);
    return res.status(error.statusCode || 500).json({
      message: error.message || "Failed to post job",
    });
  }
};

const getRecruiterJobs = async (req, res) => {
  try {
    const jobs = await listRecruiterJobs(req.user.id);
    return res.status(200).json({
      message: "Recruiter jobs fetched successfully",
      jobs,
    });
  } catch (error) {
    console.error("Get recruiter jobs error:", error);
    return res.status(error.statusCode || 500).json({
      message: error.message || "Failed to fetch recruiter jobs",
    });
  }
};

const patchApplicantStatus = async (req, res) => {
  try {
    const application = await updateApplicantStatus(
      req.user.id,
      req.params.id,
      req.body
    );
    return res.status(200).json({
      message: "Applicant status updated",
      application,
    });
  } catch (error) {
    console.error("Update applicant status error:", error);
    return res.status(error.statusCode || 500).json({
      message: error.message || "Failed to update applicant status",
    });
  }
};

module.exports = {
  postRecruiterJob,
  getRecruiterJobs,
  patchApplicantStatus,
};
