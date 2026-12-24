// Runs ChessIt on your own computer or in Docker, with accounts in a SQLite file.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openStore } from './store.js';
import { createEngines } from './engines.js';
import { createApp } from './app.js';

const env = process.env, home = fileURLToPath(new URL('../', import.meta.url));
const db = env.DB_FILE || path.join(home, 'data/chessit.db');
fs.mkdirSync(path.dirname(db), { recursive: true });
const app = await createApp({ store: openStore(db), engines: createEngines(home), env, root: path.join(home, 'public/') });
for (const s of ['SIGINT', 'SIGTERM']) process.on(s, async () => { await app.stop(); process.exit(); });
const port = +env.PORT || 3000;
app.server.listen(port, () => console.log(`ChessIt is running: http://localhost:${port}`));
