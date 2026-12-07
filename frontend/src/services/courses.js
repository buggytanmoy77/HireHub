import api from "./api";

export async function getCoursesCatalog({ q, type, difficulty, skills, free } = {}) {
  const params = {};
  if (q && q.trim()) params.q = q.trim();
  if (type) params.type = type;
  if (difficulty) params.difficulty = difficulty;
  if (skills) params.skills = skills;
  if (free) params.free = "true";

  const res = await api.get("/courses", { params });
  return res.data;
}

export async function getRecommendedCourses() {
  const res = await api.get("/courses/recommended");
  return res.data;
}
