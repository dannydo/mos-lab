/**
 * Identifies benign HTTP client stream abort errors (e.g. from @fastify/compress
 * `pump(payload, stream, onEnd)` calling `this.log.error(err)` when a client
 * disconnects mid-response) so they do not pollute level-50 error monitoring.
 */
export function isBenignStreamAbortError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const candidate = err as { code?: unknown; message?: unknown; stack?: unknown };

  if (candidate.code === 'ERR_STREAM_PREMATURE_CLOSE') {
    return true;
  }

  return (
    candidate.message === 'premature close' &&
    typeof candidate.stack === 'string' &&
    candidate.stack.includes('end-of-stream')
  );
}

/**
 * Pino `hooks.logMethod` guard that drops level-50 logs emitted solely for
 * benign client stream premature closes while preserving all real errors.
 */
export function shouldSuppressFastifyErrorLog(inputArgs: unknown[], level: number): boolean {
  if (level !== 50 || !Array.isArray(inputArgs) || inputArgs.length === 0) {
    return false;
  }

  const first = inputArgs[0];
  if (isBenignStreamAbortError(first)) {
    return true;
  }

  if (first && typeof first === 'object') {
    const record = first as { err?: unknown };
    if (isBenignStreamAbortError(record.err)) {
      return true;
    }
  }

  return false;
}
