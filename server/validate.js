/** An error whose message is safe to show to the client. */
export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
    this.expose = true;
  }
}

export const isObject = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
