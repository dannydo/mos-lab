import type { TestContext } from 'node:test';
import Fastify from 'fastify';
import type { JwtUserPayload } from '../middlewares/auth.js';

export function createRouteTestApp(t: TestContext, role: JwtUserPayload['role'] = 'super_admin', crm: object = {}) {
  const app = Fastify();
  t.after(async () => {
    await app.close();
  });
  app.decorate('prisma', { crm } as typeof app.prisma);
  app.addHook('onRequest', async (request) => {
    request.user = { id: 42, username: 'fixture', displayName: 'Fixture', role };
    Object.assign(request, { jwtVerify: async () => request.user });
  });
  return app;
}
