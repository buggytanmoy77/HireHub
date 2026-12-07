const express = require("express");
const cors = require("cors");
const cookieParser = require("cookie-parser");

const authRoutes = require("./routes/auth.routes");
const profileRoutes = require("./routes/profile.routes");
const resumeRoutes = require('./routes/resume.routes');
const AIRoutes = require('./routes/ai.routes');
const jobRoutes = require("./routes/job.routes");
const courseRoutes = require("./routes/course.routes");
const applicationRoutes = require("./routes/application.routes");
const recruiterRoutes = require("./routes/recruiter.routes");
const app = express();

app.use(
  cors({
    origin: "http://localhost:5173",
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

app.use("/api/auth", authRoutes);
app.use("/api/profile", profileRoutes);
app.use('/api/resume', resumeRoutes);
app.use('/api/ai', AIRoutes);
app.use("/api/jobs", jobRoutes);
app.use("/api/courses", courseRoutes);
app.use("/api/applications", applicationRoutes);
app.use("/api/recruiter", recruiterRoutes);

module.exports = app;