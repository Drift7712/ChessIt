// Two real servers: accounts move from the old one to the new one.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import WebSocket from 'ws';
import { openStore } from '../server/store.js';
import { createApp } from '../server/app.js';

const engines = { bot: async () => 'e7e5', analyse: async () => [], close() {} };
const identity = () => new Promise(r => { const s = http.createServer((q, a) => a.end(JSON.stringify({ autoconfirm: false, disable_signup: false }))); s.listen(0, () => r(s)); });
async function site(env) { const store = openStore(':memory:'), app = await createApp({ store, engines, env: { DRIFT_PASSWORD: 'owner-pass-1', DRIFT_EMAIL: 'boss@example.com', LOGIN_EMAILS: 'false', ...env }, root: null }); await new Promise(r => app.server.listen(0, r)); return { store, app, url: `http://localhost:${app.server.address().port}` }; }
const call = (url, ...list) => new Promise((ok, no) => { const w = new WebSocket(url.replace('http', 'ws') + '/ws'), out = []; const next = () => { if (out.length === list.length) { w.close(); ok(out.at(-1)); } else w.send(JSON.stringify({ id: 1, t: list[out.length][0], d: list[out.length][1] || {} })); }; w.on('open', next); w.on('message', m => { const r = JSON.parse(m); if (r.re) { out.push(r); next(); } }); w.on('error', no); });

test('old accounts can move to a new site', async () => {
  const id = await identity(), SITE_URL = `http://localhost:${id.address().port}`, old = await site({ SITE_URL }), s = old.store, users = {};
  for (const name of ['Ann', 'Late', 'Bad']) assert.ok((await call(old.url, ['register', { name, pass: 'old-pass-1', email: name.toLowerCase() + '@example.com' }])).ok); 
  for (const n of ['Ann', 'Bad', 'Drift']) { users[n] = s.userByName(n).id; s.setUser(users[n], { verified: 1 }); }
  const gif = Buffer.concat([Buffer.from('GIF89a'), Buffer.from([10, 0, 10, 0, 0, 0, 0, 0])]);
  s.setUser(users.Ann, { elo: 733, peak: 750, streak: 4, best: 9, wins: 12, losses: 3, cups: 2, mod: 1, pieces: 'jade' }); s.setUser(users.Drift, { elo: 999, cups: 5 }); s.setUser(users.Bad, { banned: 1 });
  s.addBoard(users.Ann, 'Mine', '4k3/8/8/8/8/8/8/4K3 w - - 0 1'); s.learn(users.Ann, 'kings-gambit-accepted-muzio-gambit'); s.learn(users.Ann, 'made-up'); await s.setPic(users.Ann, 'image/gif', gif);
  s.addGame(users.Ann, { opp: 'Bob', oppElo: 600, kind: 'online', result: 'win', delta: 20, line: JSON.stringify({ you: 'w', elo: 713, u: 'e2e4 e7e5' }) });
  const now = await site({ SITE_URL, OLD_SITE: old.url }), n = now.store, log = (name, pass) => call(now.url, ['login', { name, pass }]);

  assert.match((await log('Ann', 'wrong-pass-1')).err, /Wrong/); assert.equal(n.userByName('Ann'), undefined);
  assert.match((await call(now.url, ['register', { name: 'ann', pass: 'thief-pass-1', email: 'thief@example.com' }])).err, /old site/); assert.ok((await call(now.url, ['register', { name: 'Newbie', pass: 'new-pass-12', email: 'new@example.com' }])).ok); assert.equal(s.userByName('Newbie'), undefined);
  const r = (await log('ann', 'old-pass-1')).ok; assert.equal(r.moved, true); assert.equal(r.me.name, 'Ann'); for (const [k, v] of Object.entries({ elo: 733, peak: 750, streak: 4, best: 9, wins: 12, losses: 3, cups: 2, mod: true, pieces: 'jade', email: 'ann@example.com' })) assert.equal(r.me[k], v, k);
  const a = n.userByName('Ann'); assert.deepEqual(n.learned(a.id), s.learned(users.Ann).filter(x => x !== 'made-up')); assert.equal(n.boards(a.id)[0].name, 'Mine'); assert.equal(Buffer.from((await n.pic(a.pic)).data).compare(gif), 0);
  const g = n.games(a.id)[0]; assert.equal(g.at, s.games(users.Ann)[0].at); const o = (await call(now.url, ['login', { name: 'Ann', pass: 'old-pass-1' }], ['oldGame', { at: g.at }])).ok; assert.deepEqual(o.moves, ['e4', 'e5']); assert.equal(o.line.length, 3);
  n.setUser(a.id, { elo: 800 }); assert.equal((await log('Ann', 'old-pass-1')).ok.me.elo, 800); // only copied once
  assert.match((await log('Bad', 'old-pass-1')).err, /banned/); assert.match((await log('Late', 'old-pass-1')).err, /confirm your email/);
  const d = (await log('Drift', 'owner-pass-1')).ok; assert.equal(d.me.owner, true); assert.equal(d.me.elo, 999); assert.equal(d.me.cups, 5); assert.equal(d.moved, true);
  await old.app.stop(); old.app.server.close(); assert.match((await log('Zoe', 'some-pass-1')).err, /does not answer/); assert.ok((await log('Ann', 'old-pass-1')).ok);
  await now.app.stop(); now.app.server.close(); id.close();
});
