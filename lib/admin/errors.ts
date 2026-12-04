/** A message the API can show as-is, with the HTTP status to use. */
export class AdminError extends Error {
  constructor(
    message: string,
    public readonly status: 400 | 404 | 409,
  ) {
    super(message);
    this.name = "AdminError";
  }
}
