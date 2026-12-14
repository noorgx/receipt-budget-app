/** Business outcomes the HTTP layer turns into RFC 9457 problems. */
export class AppError extends Error {
  constructor(
    readonly status: number,
    readonly type: string,
    readonly title: string,
    detail?: string,
  ) {
    super(detail ?? title);
  }
}

export const quotaExceeded = (limit: number) =>
  new AppError(402, 'quota-exceeded', 'Monthly scan limit reached', `Your plan includes ${limit} scans a month. Upgrade for more.`);
export const notFound = () => new AppError(404, 'not-found', 'Not found');
export const unsupportedMedia = () => new AppError(415, 'unsupported-media', 'Send a JPEG, PNG or WebP image');
export const tooLarge = (max: number) => new AppError(413, 'too-large', 'Image too large', `At most ${Math.round(max / 1024 / 1024)} MB.`);
