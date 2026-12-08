const express = require("express");

const {
  getCoursesCatalog,
  getRecommendedCourses,
} = require("../controllers/course.controller");
const authMiddleware = require("../middlewares/auth.middleware");
const { requireCandidate } = require("../middlewares/role.middleware");

const router = express.Router();

router.get("/", getCoursesCatalog);
router.get("/recommended", authMiddleware, requireCandidate, getRecommendedCourses);

module.exports = router;
