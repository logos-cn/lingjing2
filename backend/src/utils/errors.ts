export class AppError extends Error {
  statusCode: number
  code: string

  constructor(message: string, statusCode = 400, code = 'APP_ERROR') {
    super(message)
    this.statusCode = statusCode
    this.code = code
  }
}

export function invariant(condition: unknown, message: string, statusCode = 400, code?: string): asserts condition {
  if (!condition) {
    throw new AppError(message, statusCode, code)
  }
}
