// rateLimit.js
// A minimal in-memory rate limiter, keyed by IP + feature. Good enough for
// a demo/trial gate. In production, swap this for a Redis-backed limiter
// (e.g. `rate-limiter-flexible`) so limits survive server restarts and
// work correctly across multiple server instances.

const buckets = new Map();

function checkLimit(key, max, windowMs) {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || now > b.resetAt) {
    b = { count: 0, resetAt: now + windowMs };
    buckets.set(key, b);
  }
  b.count += 1;
  return {
    allowed: b.count <= max,
    remaining: Math.max(0, max - b.count),
    resetAt: b.resetAt,
  };
}

module.exports = { checkLimit };
