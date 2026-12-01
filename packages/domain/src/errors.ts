export type DomainErrorCode =
  | 'INVALID_INPUT'
  | 'UNIT_DIMENSION_MISMATCH'
  | 'MISSING_CONVERSION_FACTOR'
  | 'INSUFFICIENT_STOCK'
  | 'SHARES_NOT_100'
  | 'ZERO_OUTPUT'
  | 'RECIPE_CYCLE';

/** A business-rule violation. The API maps it to a 4xx response with `code` and `details`. */
export class DomainError extends Error {
  constructor(
    public readonly code: DomainErrorCode,
    message: string,
    public readonly details?: Record<string, unknown>,
  ) {
    super(message);
    this.name = 'DomainError';
  }
}
