export class AppError extends Error {
  status: number;
  code: string;

  constructor(message: string, status = 400, code = 'BAD_REQUEST') {
    super(message);
    this.status = status;
    this.code = code;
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
