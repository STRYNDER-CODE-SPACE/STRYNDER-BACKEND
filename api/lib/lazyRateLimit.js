import rateLimit from "express-rate-limit";

// Workers forbid timers at startup, and express-rate-limit starts one when a limiter is created.
// Creating the limiter on the first request avoids that.
export const lazyRateLimit = (options) => {
  let limiter;
  return (req, res, next) => {
    limiter ??= rateLimit(options);
    return limiter(req, res, next);
  };
};