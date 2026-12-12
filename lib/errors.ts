const STATUS = {
  BAD_REQUEST: 400,
  ADDRESS_NOT_FOUND: 422,
  OUT_OF_AREA: 422,
  DATA_UNAVAILABLE: 503,
} as const;

export type BriefingErrorCode = keyof typeof STATUS;

/**
 * A failure the API reports as `{ error: { code, message } }`.
 * `message` is shown to residents, so keep it plain and never include the address.
 */
export class BriefingError extends Error {
  readonly status: number;

  constructor(
    readonly code: BriefingErrorCode,
    message: string,
  ) {
    super(message);
    this.name = "BriefingError";
    this.status = STATUS[code];
  }
}
