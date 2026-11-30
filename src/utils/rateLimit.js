/**
 * Creates a lightweight in-memory fixed-window rate limiter middleware.
 */
export function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  max = 60,
  keyGenerator = (req) => req.ip || 'unknown',
  message = 'Too many requests. Please try again shortly.',
  skipSuccessful = false,
} = {}) {
  const hits = new Map();

  function pruneExpired(now) {
    if (hits.size < 500) return;
    for (const [k, entry] of hits.entries()) {
      if (now >= entry.resetAt) hits.delete(k);
    }
  }

  function middleware(req, res, next) {
    const now = Date.now();
    pruneExpired(now);

    const key = String(keyGenerator(req) || 'unknown');
    let entry = hits.get(key);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      hits.set(key, entry);
    }

    if (entry.count >= max) {
      const retryAfterSec = Math.max(1, Math.ceil((entry.resetAt - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      res.setHeader('X-RateLimit-Limit', String(max));
      res.setHeader('X-RateLimit-Remaining', '0');
      return res.status(429).json({ error: message });
    }

    if (!skipSuccessful) {
      entry.count += 1;
      res.setHeader('X-RateLimit-Limit', String(max));
      res.setHeader('X-RateLimit-Remaining', String(Math.max(0, max - entry.count)));
    }

    return next();
  }

  middleware.recordFailure = (req) => {
    const now = Date.now();
    const key = String(keyGenerator(req) || 'unknown');
    let entry = hits.get(key);
    if (!entry || now >= entry.resetAt) {
      entry = { count: 1, resetAt: now + windowMs };
      hits.set(key, entry);
    } else {
      entry.count += 1;
    }
  };

  middleware.clear = (req) => {
    const key = String(keyGenerator(req) || 'unknown');
    hits.delete(key);
  };

  middleware.resetAll = () => {
    hits.clear();
  };

  return middleware;
}
