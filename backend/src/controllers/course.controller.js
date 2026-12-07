const {
  listCuratedCatalog,
  getPersonalizedCoursesForUser,
} = require("../services/course.service");

const getCoursesCatalog = async (req, res) => {
  try {
    const { q, type, difficulty, skills, free } = req.query;
    const catalog = await listCuratedCatalog({
      query: q,
      type,
      difficulty,
      skills,
      free,
    });

    return res.status(200).json({
      message: "Learning resources fetched successfully",
      ...catalog,
    });
  } catch (error) {
    console.error("Get courses catalog error:", error);
    return res.status(500).json({
      message: "Failed to fetch learning resources",
    });
  }
};

const getRecommendedCourses = async (req, res) => {
  try {
    const result = await getPersonalizedCoursesForUser(req.user.id);
    return res.status(200).json({
      message: "Recommended learning paths fetched successfully",
      ...result,
    });
  } catch (error) {
    console.error("Get recommended courses error:", error);
    return res.status(500).json({
      message: "Failed to fetch recommended learning paths",
    });
  }
};

module.exports = {
  getCoursesCatalog,
  getRecommendedCourses,
};
