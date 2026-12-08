const express = require("express");

const {
  getMyResume,
  uploadResume,
} = require("../controllers/resume.controller");

const authMiddleware = require("../middlewares/auth.middleware");
const { requireCandidate } = require("../middlewares/role.middleware");
const upload = require("../middlewares/upload.middleware");

const router = express.Router();

router.get("/", authMiddleware, requireCandidate, getMyResume);

router.post(
  "/",
  authMiddleware,
  requireCandidate,
  upload.single("resume"),
  uploadResume
);

module.exports = router;