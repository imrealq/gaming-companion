export type WikiCoreErrorCode = 'invalid_query' | 'no_data' | 'incompatible_data';

export class WikiCoreError extends Error {
  readonly code: WikiCoreErrorCode;

  constructor(code: WikiCoreErrorCode, message: string) {
    super(message);
    this.name = 'WikiCoreError';
    this.code = code;
  }
}

export function noData(): WikiCoreError {
  return new WikiCoreError('no_data', 'No wiki data found. Run `pnpm sync` first.');
}

export function incompatibleData(reason: string): WikiCoreError {
  return new WikiCoreError(
    'incompatible_data',
    `Wiki data is incompatible (${reason}). Run \`pnpm sync --rebuild\`.`,
  );
}

export function invalidQuery(reason: string): WikiCoreError {
  return new WikiCoreError('invalid_query', reason);
}
