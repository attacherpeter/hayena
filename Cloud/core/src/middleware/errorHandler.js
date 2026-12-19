const AppError = require('../utils/AppError');

module.exports = (err, req, res, next) => {
  let error = err;

  if (err.name === 'CastError') error = new AppError('Invalid resource identifier', 400);
  else if (err.code === 11000) error = new AppError('A record with this value already exists', 409);
  else if (err.name === 'ValidationError') error = new AppError(err.message, 400);
  else if (err.name === 'ZodError') {
    const details = err.issues.map(issue => ({
      field: issue.path.join('.'),
      message: issue.message
    }));
    return res.status(400).json({ success: false, message: 'Request validation failed', details });
  } else if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    error = new AppError('Malformed JSON request body', 400);
  } else if (err.code === 'LIMIT_FILE_SIZE') error = new AppError('Each image must be 5 MB or smaller', 400);
  else if (err.code === 'LIMIT_FILE_COUNT' || err.code === 'LIMIT_UNEXPECTED_FILE') error = new AppError('Maximum five images are allowed', 400);
  else if (err.message && /Only JPEG and PNG/.test(err.message)) error = new AppError(err.message, 400);

  const status = error.statusCode || 500;
  res.status(status).json({
    success: false,
    message: status === 500 && process.env.NODE_ENV === 'production' ? 'Internal server error' : error.message,
    ...(error.details ? { details: error.details } : {}),
    ...(process.env.NODE_ENV !== 'production' && status === 500 ? { stack: error.stack } : {})
  });
};
