function errorHandler(err, req, res, _next) {
  if (err && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({
      error: 'Uploaded file exceeds maximum permitted size limit',
    });
  }

  const statusCode = err.statusCode || err.status || 500;
  const message =
    statusCode >= 500 && process.env.NODE_ENV === 'production'
      ? 'Internal server error'
      : err.message || 'Unexpected error';

  // Never log request body or auth headers to avoid leaking PII
  console.error(`[API Error] ${req.method} ${req.originalUrl} -> ${statusCode}: ${err.message}`);

  return res.status(statusCode).json({
    error: message,
  });
}

module.exports = errorHandler;
