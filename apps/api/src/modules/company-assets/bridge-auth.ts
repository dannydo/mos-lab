import crypto from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';

/**
 * Verifies Bearer token for Zorin AG Pull-Based Fleet Bridge endpoints.
 * Uses constant-time comparison against `process.env.FLEET_BRIDGE_TOKEN`.
 */
export async function requireBridgeToken(request: FastifyRequest, reply: FastifyReply) {
  const configuredToken = (process.env.FLEET_BRIDGE_TOKEN || '').trim();
  if (!configuredToken) {
    return reply.status(503).send({
      error: 'Service Unavailable',
      message: 'FLEET_BRIDGE_TOKEN chưa được cấu hình trên máy chủ mOS API.',
    });
  }

  const authHeader = String(request.headers.authorization || '').trim();
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  const suppliedToken = match ? match[1].trim() : '';

  if (!suppliedToken) {
    return reply.status(401).send({
      error: 'Unauthorized',
      message: 'Thiếu Bearer token xác thực Zorin AG Bridge.',
    });
  }

  const a = Buffer.from(configuredToken, 'utf8');
  const b = Buffer.from(suppliedToken, 'utf8');
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
    return reply.status(401).send({
      error: 'Unauthorized',
      message: 'Token xác thực Zorin AG Bridge không hợp lệ.',
    });
  }
}
