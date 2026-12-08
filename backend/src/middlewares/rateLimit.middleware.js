const rateLimit = require("express-rate-limit");

const makeLimiter = ({ windowMs, max, message }) =>
  rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    message: { message },
  });

const authLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  max: 25,
  message: "Too many authentication attempts. Please try again in 15 minutes.",
});

const aiLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  max: 30,
  message: "AI request rate limit reached. Please wait a few minutes before retrying.",
});

const apiLimiter = makeLimiter({
  windowMs: 15 * 60 * 1000,
  max: 150,
  message: "Too many requests. Please slow down and try again shortly.",
});

module.exports = {
  authLimiter,
  aiLimiter,
  apiLimiter,
};
