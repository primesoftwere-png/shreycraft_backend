/**
 * Handles JSON parsing errors, payload size limits, and uncaught route exceptions.
 */
export function createErrorHandler(config) {
  return function errorHandler(err, _req, res, _next) {
    if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
      return res.status(400).json({ error: 'Invalid JSON payload.' });
    }
    if (err && err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Request payload is too large.' });
    }

    if (config.NODE_ENV !== 'test') {
      console.error('Unhandled server error:', err);
    }

    const status = Number.isInteger(err?.status) && err.status >= 400 && err.status < 600
      ? err.status
      : 500;
    const message =
      status < 500 && err?.message ? err.message : 'Internal server error.';
    return res.status(status).json({ error: message });
  };
}
