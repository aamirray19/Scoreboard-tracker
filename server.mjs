import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { loadEnvFile } from 'node:process';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { assets } from './assets.mjs';
import { initializeDatabase, serve } from './service.mjs';
import { sqliteStore } from './storage.mjs';

const localEnv = fileURLToPath(new URL('.env.local', import.meta.url));
if (existsSync(localEnv)) loadEnvFile(localEnv);
const host = '127.0.0.1';
const port = Number(process.env.TOUCHLINE_PORT || '4173');
const db = new DatabaseSync(process.env.TOUCHLINE_TEST_DB === ':memory:' ? ':memory:' : new URL('touchline.sqlite', import.meta.url));
initializeDatabase(db);
const store = sqliteStore(db);

createServer(async (incoming, outgoing) => {
  if (incoming.headers.host !== host + ':' + port && incoming.headers.host !== 'localhost:' + port) {
    outgoing.writeHead(403).end('Open CPL at its local address.');
    return;
  }
  try {
    const init = { method: incoming.method, headers: incoming.headers };
    if (!['GET', 'HEAD'].includes(incoming.method)) {
      init.body = Readable.toWeb(incoming);
      init.duplex = 'half';
    }
    const request = new Request('http://' + incoming.headers.host + incoming.url, init);
    const response = await serve(request, store, assets);
    outgoing.writeHead(response.status, Object.fromEntries(response.headers));
    if (response.body) Readable.fromWeb(response.body).pipe(outgoing);
    else outgoing.end();
  } catch (cause) {
    console.error(cause);
    outgoing.writeHead(500).end('CPL could not handle this request.');
  }
}).listen(port, host, () => console.log('CPL is running at http://' + host + ':' + port));
