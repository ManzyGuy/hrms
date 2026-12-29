import { ZodError } from 'zod';
import env from '../config/env.js';
import logger from '../utils/logger.js';
import { AppError } from '../utils/errors.js';

export function errorHandler(err, req, res, _next) {
  if (err instanceof AppError) {
    const payload = {
      success: false,
      message: err.message,
    };
    if (err.errors && err.errors.length > 0) {
      payload.errors = err.errors;
    }
    return res.status(err.statusCode).json(payload);
  }

  if (err instanceof ZodError) {
    return res.status(422).json({
      success: false,
      message: 'Validation failed',
      errors: err.issues.map((issue) => ({
        field: issue.path.join('.') || 'body',
        message: issue.message,
      })),
    });
  }

  if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    return res.status(400).json({
      success: false,
      message: 'Malformed JSON request body',
    });
  }

  logger.error('Unhandled error', {
    method: req.method,
    path: req.originalUrl,
    errorName: err?.name,
    errorMessage: err?.message,
    ...(env.NODE_ENV !== 'production' ? { stack: err?.stack } : {}),
  });

  return res.status(500).json({
    success: false,
    message: 'Internal server error',
  });
}
