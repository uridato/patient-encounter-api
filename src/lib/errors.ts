/**
 * Application errors carry a machine-readable code and a message that is
 * SAFE TO SHOW to the API consumer. Anything not expressed as an HttpError
 * is treated as unexpected and surfaces as a generic 500 — internal details
 * (stack traces, driver errors, SQL) never reach a response body.
 */
export class HttpError extends Error {
  constructor(
    public readonly statusCode: number,
    public readonly code: string,
    public readonly publicMessage: string,
  ) {
    super(publicMessage);
    this.name = new.target.name;
  }
}

export class NotFoundError extends HttpError {
  constructor(resource = 'resource') {
    super(404, 'not_found', `The requested ${resource} was not found`);
  }
}

export class UnauthorizedError extends HttpError {
  constructor(message = 'Missing or invalid API key') {
    super(401, 'unauthorized', message);
  }
}

export class ForbiddenError extends HttpError {
  constructor(message = 'Not allowed to access this resource') {
    super(403, 'forbidden', message);
  }
}
