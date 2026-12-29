export class AppError extends Error {
  constructor(message, statusCode = 500, { code = 'INTERNAL_ERROR', errors = undefined } = {}) {
    super(message);
    this.name = this.constructor.name;
    this.statusCode = statusCode;
    this.code = code;
    this.errors = errors;
    this.isOperational = true;
    Error.captureStackTrace(this, this.constructor);
  }
}

export class ValidationError extends AppError {
  constructor(message = 'Validation failed', errors = []) {
    super(message, 422, { code: 'VALIDATION_ERROR', errors });
  }
}

export class BadRequestError extends AppError {
  constructor(message = 'Bad request', errors = undefined) {
    super(message, 400, { code: 'BAD_REQUEST', errors });
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Authentication required') {
    super(message, 401, { code: 'UNAUTHORIZED' });
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'You do not have permission to perform this action') {
    super(message, 403, { code: 'FORBIDDEN' });
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 404, { code: 'NOT_FOUND' });
  }
}

export class ConflictError extends AppError {
  constructor(message = 'Resource conflict', errors = undefined) {
    super(message, 409, { code: 'CONFLICT', errors });
  }
}

export class TooManyRequestsError extends AppError {
  constructor(message = 'Too many requests, please try again later') {
    super(message, 429, { code: 'TOO_MANY_REQUESTS' });
  }
}
