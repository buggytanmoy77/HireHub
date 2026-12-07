const express = require("express");

const {
  getCoursesCatalog,
  getRecommendedCourses,
} = require("../controllers/course.controller");
const authMiddleware = require("../middlewares/auth.middleware");

const router = express.Router();

router.get("/", getCoursesCatalog);
router.get("/recommended", authMiddleware, getRecommendedCourses);

module.exports = router;
