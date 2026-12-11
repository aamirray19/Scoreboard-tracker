import { adminConfig } from '../admin-auth.mjs';
import { connectPostgres } from '../postgres.mjs';
import { serve } from '../service.mjs';

const knownRoutes = {
  list: '/api/tournaments',
  session: '/api/admin/session',
};

let store;
export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === '/api/cpl') {
      const type = url.searchParams.get('cplEndpoint');
      const id = url.searchParams.get('cplId');
      if (type === 'tournament' && /^[a-z0-9][a-z0-9-]{0,63}$/.test(id ?? '')) url.pathname = '/api/tournaments/' + id;
      else if (Object.hasOwn(knownRoutes, type)) url.pathname = knownRoutes[type];
    }
    const connection = process.env.DATABASE_URL || process.env.POSTGRES_URL;
    if (!connection) return Response.json({ error: 'Tournament storage is unavailable.' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
    store ??= connectPostgres(connection).store;
    return serve(new Request(url, {
      method: request.method,
      headers: request.headers,
      ...(request.body && { body: request.body, duplex: 'half' }),
    }), store, {}, {
      ...adminConfig(),
      clientIp: request.headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim(),
    });
  },
};
