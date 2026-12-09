const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");
const helmet = require("helmet");

const {
  authLimiter,
  aiLimiter,
  apiLimiter,
} = require("./middlewares/rateLimit.middleware");

const authRoutes = require("./routes/auth.routes");
const profileRoutes = require("./routes/profile.routes");
const resumeRoutes = require('./routes/resume.routes');
const AIRoutes = require('./routes/ai.routes');
const jobRoutes = require("./routes/job.routes");
const courseRoutes = require("./routes/course.routes");
const applicationRoutes = require("./routes/application.routes");
const recruiterRoutes = require("./routes/recruiter.routes");
const app = express();
app.set("trust proxy", 1);

const allowedOrigins = (process.env.FRONTEND_URL || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

app.use(helmet());
app.use(
  cors({
    origin: allowedOrigins.length === 1 ? allowedOrigins[0] : allowedOrigins,
    credentials: true,
  })
);

app.use(express.json());
app.use(cookieParser());

app.get("/", (req, res) => {
  res.json({
    message: "HireHub backend is running",
  });
});

app.use("/api/auth", authLimiter, authRoutes);
app.use("/api/profile", apiLimiter, profileRoutes);
app.use('/api/resume', apiLimiter, resumeRoutes);
app.use('/api/ai', aiLimiter, AIRoutes);
app.use("/api/jobs", apiLimiter, jobRoutes);
app.use("/api/courses", apiLimiter, courseRoutes);
app.use("/api/applications", apiLimiter, applicationRoutes);
app.use("/api/recruiter", apiLimiter, recruiterRoutes);

module.exports = app;