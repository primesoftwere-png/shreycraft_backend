/**
 * Creates CORS middleware supporting credentialed requests from allowed frontend origins.
 */
export function createCorsMiddleware(allowedOrigins = []) {
  const allowAll = allowedOrigins.includes('*');
  const allowSet = new Set(allowedOrigins);

  return function corsMiddleware(req, res, next) {
    const origin = req.headers.origin;
    if (origin && (allowAll || allowSet.has(origin))) {
      // Echo specific origin even with '*' so credentialed fetch requests succeed in browsers
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Vary', 'Origin');
    } else if (!origin && allowAll) {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }

    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Max-Age', '86400');

    if (req.method === 'OPTIONS') {
      return res.sendStatus(204);
    }
    return next();
  };
}
