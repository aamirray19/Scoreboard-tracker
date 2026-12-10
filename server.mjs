import { createServer } from 'node:http';
import { Readable } from 'node:stream';
import { readFileSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { assets } from './assets.mjs';
import { serve } from './service.mjs';

const host = '127.0.0.1';
const port = Number(process.env.TOUCHLINE_PORT || '4173');
const db = new DatabaseSync(process.env.TOUCHLINE_TEST_DB === ':memory:' ? ':memory:' : new URL('touchline.sqlite', import.meta.url));
db.exec(readFileSync(new URL('drizzle/0000_tournament.sql', import.meta.url), 'utf8').replace('CREATE TABLE', 'CREATE TABLE IF NOT EXISTS'));
const adapter = {
  prepare(sql) {
    const statement = db.prepare(sql);
    return {
      first: () => statement.get(),
      bind: (...values) => ({ run: () => ({ meta: { changes: Number(statement.run(...values).changes) } }) }),
    };
  },
};
const app = serve(assets, { local: true });

createServer(async (incoming, outgoing) => {
  if (incoming.headers.host !== host + ':' + port && incoming.headers.host !== 'localhost:' + port) {
    outgoing.writeHead(403).end('Open Touchline at its local address.');
    return;
  }
  try {
    const init = { method: incoming.method, headers: incoming.headers };
    if (!['GET', 'HEAD'].includes(incoming.method)) {
      init.body = Readable.toWeb(incoming);
      init.duplex = 'half';
    }
    const request = new Request('http://' + incoming.headers.host + incoming.url, init);
    const response = await app.fetch(request, { DB: adapter });
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  } catch (cause) {
    console.error(cause);
    outgoing.writeHead(500).end('Touchline could not handle this request.');
  }
}).listen(port, host, () => console.log('Touchline is running at http://' + host + ':' + port));
