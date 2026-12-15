import { timingSafeEqual } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';

const DEV_FALLBACK_WORKER_TOKEN = 'dev-social-worker-token';

export function resolveExpectedWorkerToken(): string | null {
  const configured = process.env.SOCIAL_CRAWLER_WORKER_TOKEN?.trim();
  if (configured) return configured;
  if (process.env.NODE_ENV !== 'production') {
    return DEV_FALLBACK_WORKER_TOKEN;
  }
  return null;
}

export function isValidWorkerToken(providedToken: string | undefined, expectedToken: string | null): boolean {
  if (!expectedToken || !providedToken) return false;
  const a = Buffer.from(providedToken.trim(), 'utf8');
  const b = Buffer.from(expectedToken, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

/**
 * Signed worker authentication for the Zorin AG crawler daemon.
 * Fails closed when SOCIAL_CRAWLER_WORKER_TOKEN is missing in production.
 */
export async function requireSocialCrawlerWorkerAuth(request: FastifyRequest, reply: FastifyReply) {
  const expected = resolveExpectedWorkerToken();
  if (!expected) {
    return reply.status(503).send({
      error: 'Service Unavailable',
      message: 'SOCIAL_CRAWLER_WORKER_TOKEN chưa được cấu hình trên máy chủ.',
    });
  }

  const rawHeader = request.headers['x-social-worker-token'];
  const provided = Array.isArray(rawHeader) ? rawHeader[0] : rawHeader;
  if (!isValidWorkerToken(provided, expected)) {
    return reply.status(401).send({
      error: 'Unauthorized',
      message: 'Worker token không hợp lệ hoặc bị thiếu.',
    });
  }
}
