const {
  listApplicationsForUser,
  upsertTrackedApplication,
  updateApplication,
  deleteApplication,
  generateCoverPitch,
} = require("../services/application.service");

const getMyApplications = async (req, res) => {
  try {
    const data = await listApplicationsForUser(req.user.id, {
      status: req.query.status,
    });
    return res.status(200).json({
      message: "Applications fetched successfully",
      ...data,
    });
  } catch (error) {
    console.error("Get applications error:", error);
    return res.status(error.statusCode || 500).json({
      message: error.message || "Failed to fetch applications",
    });
  }
};

const trackOrApplyApplication = async (req, res) => {
  try {
    const result = await upsertTrackedApplication(req.user.id, req.body);
    return res.status(result.created ? 201 : 200).json({
      message:
        result.application.status === "SAVED"
          ? "Job saved to your tracker"
          : "Application recorded successfully",
      ...result,
    });
  } catch (error) {
    console.error("Track/apply error:", error);
    return res.status(error.statusCode || 500).json({
      message: error.message || "Failed to save application",
    });
  }
};

const patchMyApplication = async (req, res) => {
  try {
    const application = await updateApplication(
      req.user.id,
      req.params.id,
      req.body
    );
    return res.status(200).json({
      message: "Application updated successfully",
      application,
    });
  } catch (error) {
    console.error("Update application error:", error);
    return res.status(error.statusCode || 500).json({
      message: error.message || "Failed to update application",
    });
  }
};

const removeMyApplication = async (req, res) => {
  try {
    const result = await deleteApplication(req.user.id, req.params.id);
    return res.status(200).json({
      message: "Application removed",
      ...result,
    });
  } catch (error) {
    console.error("Delete application error:", error);
    return res.status(error.statusCode || 500).json({
      message: error.message || "Failed to remove application",
    });
  }
};

const draftCoverPitch = async (req, res) => {
  try {
    const result = await generateCoverPitch({
      userId: req.user.id,
      ...req.body,
    });
    return res.status(200).json(result);
  } catch (error) {
    console.error("Draft pitch error:", error);
    return res.status(error.statusCode || 500).json({
      message: error.message || "Failed to generate cover note",
    });
  }
};

module.exports = {
  getMyApplications,
  trackOrApplyApplication,
  patchMyApplication,
  removeMyApplication,
  draftCoverPitch,
};
