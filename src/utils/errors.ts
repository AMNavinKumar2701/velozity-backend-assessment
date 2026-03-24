
export class AppError extends Error {
  public readonly statusCode: number; 
  public readonly code: string;       
  public readonly details?: unknown;  
  public readonly isOperational: boolean;

  constructor(
    message: string,
    statusCode: number,
    code: string,
    details?: unknown,
    isOperational = true 
  ) {
    super(message);

    Object.setPrototypeOf(this, new.target.prototype);

    this.statusCode = statusCode;
    this.code = code;
    this.details = details;
    this.isOperational = isOperational;

    Error.captureStackTrace(this, this.constructor);
  }
}
export class BadRequestError extends AppError {
  constructor(message = 'Bad request', details?: unknown) {
    super(message, 400, 'BAD_REQUEST', details);
  }
}
export class UnauthorizedError extends AppError {
  constructor(message = 'Invalid or missing API key') {
    super(message, 401, 'UNAUTHORIZED');
  }
}
export class ForbiddenError extends AppError {
  constructor(message = 'Insufficient permissions') {
    super(message, 403, 'FORBIDDEN');
  }
}
export class NotFoundError extends AppError {
  constructor(message = 'Resource not found') {
    super(message, 404, 'NOT_FOUND');
  }
}
export class ConflictError extends AppError {
  constructor(message = 'Resource already exists', details?: unknown) {
    super(message, 409, 'CONFLICT', details);
  }
}
export class RateLimitError extends AppError {
  constructor(details: {
    tier: string;
    limit: number;
    count: number;
    resetInSeconds: number;
  }) {
    super(
      `Rate limit exceeded (${details.tier} tier)`,
      429,
      'RATE_LIMITED',
      details
    );
  }
}
export class InternalServerError extends AppError {
  constructor(message = 'An unexpected error occurred') {
    super(message, 500, 'INTERNAL_ERROR', undefined, false);
  }
}
