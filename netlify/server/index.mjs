// Runs ChessIt on Netlify Server. Netlify serves the website itself from public/;
// this handles the live connection at /ws and the profile pictures at /pic.
import path from 'node:path';
import { onShutdown } from '@netlify/server';
import { getDatabase } from '@netlify/database';
import { createApp } from '../../server/app.js';
import { createEngines } from '../../server/engines.js';
import { openPgStore } from '../../server/pgstore.js';

const home = path.resolve(import.meta.dirname, '../..');
const store = await openPgStore(getDatabase().pool);
const app = await createApp({ store, engines: createEngines(home, 2), env: process.env, root: null });
onShutdown(() => app.stop());

export default app.server;
export const config = { path: ['/ws', '/health', '/pic', '/pic/*'], includedFiles: ['../../server/**', '../../public/js/**', '../../vendor/stockfish/**'] };
