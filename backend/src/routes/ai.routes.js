const express = require("express");

const {
  analyzeUserResume,
} = require("../controllers/ai.controller");

const authMiddleware = require("../middlewares/auth.middleware");
const { requireCandidate } = require("../middlewares/role.middleware");

const router = express.Router();

router.post(
  "/analyze-resume",
  authMiddleware,
  requireCandidate,
  analyzeUserResume
);

module.exports = router;