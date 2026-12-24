// The Netlify store against a real (in-memory) Postgres.
import test from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { NetlifyDB } from '@netlify/database-dev';
import { openPgStore } from '../server/pgstore.js';

test('accounts survive a restart', async () => {
  const db = new NetlifyDB(), url = await db.start();
  await db.applyMigrations('./netlify/database/migrations');
  const pool = new pg.Pool({ connectionString: url, max: 1 });
  let s = await openPgStore(pool);
  const a = s.addUser('Ann', 'hash'), b = s.addUser('Bob', 'hash');
  s.addSession('tok', a); s.setUser(a, { elo: 612, streak: 3 }); s.addBoard(a, 'Mine', 'fen'); s.learn(a, 'x'); s.addGame(a, { opp: 'Bob', oppElo: 500, kind: 'online', result: 'win', delta: 20 });
  s.joinTour('2026-01-01-1', a); s.tourScore('2026-01-01-1', a, 2, 1); s.delUser(b);
  await s.close();
  const old = s; s = await openPgStore(pool);
  assert.equal(s.session('tok'), a); assert.equal(s.user(a).elo, 612); assert.equal(s.userByName('ANN').streak, 3); assert.equal(s.user(b), undefined);
  assert.equal(s.boards(a)[0].name, 'Mine'); assert.deepEqual(s.learned(a), ['x']); assert.equal(s.games(a)[0].opp, 'Bob'); assert.equal(s.tourTable('2026-01-01-1')[0].score, 2);
  assert.equal((await pool.query('SELECT token FROM sessions')).rows[0].token.includes('tok'), false);
  // The old version saves something while the new one is already running.
  old.setUser(a, { elo: 700 }); await old.flush(); await s.refresh({ token: 'tok' }); assert.equal(s.user(a).elo, 700);
  s.delUser(a); await s.close(); assert.equal((await pool.query('SELECT 1 FROM sessions')).rows.length, 0);
  await pool.end(); await db.stop();
});
