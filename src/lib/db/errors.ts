export class AppError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 400, code = 'BAD_REQUEST') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = 'Valid trip session required. Please join this trip first.') {
    super(message, 401, 'UNAUTHORIZED');
  }
}

export class ConflictError extends AppError {
  constructor(message = 'This record was updated by another member. Refreshing latest data.') {
    super(message, 409, 'VERSION_CONFLICT');
  }
}

export class ForbiddenError extends AppError {
  constructor(message = 'Only a Trip Admin can perform this action.') {
    super(message, 403, 'FORBIDDEN');
  }
}

export class NotFoundError extends AppError {
  constructor(message = 'Requested resource was not found.') {
    super(message, 404, 'NOT_FOUND');
  }
}

export class RateLimitError extends AppError {
  constructor(message = 'Too many requests. Please wait a moment and try again.') {
    super(message, 429, 'RATE_LIMITED');
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(
    message = 'Service is not properly configured. Please check server environment settings.',
    code = 'SERVICE_UNAVAILABLE'
  ) {
    super(message, 503, code);
  }
}
