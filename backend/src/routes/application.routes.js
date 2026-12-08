const express = require("express");

const authMiddleware = require("../middlewares/auth.middleware");
const { requireCandidate } = require("../middlewares/role.middleware");
const {
  getMyApplications,
  trackOrApplyApplication,
  patchMyApplication,
  removeMyApplication,
  draftCoverPitch,
} = require("../controllers/application.controller");

const router = express.Router();

router.use(authMiddleware, requireCandidate);

router.get("/", getMyApplications);
router.post("/", trackOrApplyApplication);
router.post("/pitch", draftCoverPitch);
router.patch("/:id", patchMyApplication);
router.delete("/:id", removeMyApplication);

module.exports = router;
