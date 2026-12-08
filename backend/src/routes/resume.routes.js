const express = require("express");

const {
  uploadResume,
} = require("../controllers/resume.controller");

const authMiddleware = require("../middlewares/auth.middleware");
const { requireCandidate } = require("../middlewares/role.middleware");
const upload = require("../middlewares/upload.middleware");

const router = express.Router();

router.post(
  "/",
  authMiddleware,
  requireCandidate,
  upload.single("resume"),
  uploadResume
);

module.exports = router;