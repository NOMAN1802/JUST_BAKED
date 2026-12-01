/** An error with an HTTP status that the global error handler turns into an ApiError body. */
export class AppError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly code?: string,
  ) {
    super(message);
    this.name = 'AppError';
  }

  static badRequest = (msg: string, code?: string) => new AppError(400, msg, code);
  static unauthorized = (msg = 'Please log in', code?: string) => new AppError(401, msg, code);
  static forbidden = (msg = 'You do not have permission to do this', code?: string) =>
    new AppError(403, msg, code);
  static notFound = (what: string) => new AppError(404, `${what} not found`, 'NOT_FOUND');
  static conflict = (msg: string, code?: string) => new AppError(409, msg, code);
}
