import { Net } from './net.js';
import { Board, pieceName } from './board.js';
import { BOARDS, boardById, boardVars, texture } from './boards.js';
import { PIECES, pieceImage, isAnimated } from './pieces.js';
import { BOTS, LEVELS, GPT, STARS } from './bots.js';
import { START, checkFen, Position, uci } from './chess.js';
import { COACHES, coachById } from './coaches.js';
import { OPENINGS } from './openings.js';
import { explain } from './explain.js';
import { Talk } from './talk.js';
import { Voice } from './voice.js';
import { Recorder, canRecord } from './recorder.js';
import { PHRASES, TOPICS, DAYS, PARTS } from './phrases.js';
import { verdict } from './verdict.js';
import { KINDS, evaluate, rate, accuracy } from './review.js';

const $ = (q, r = document) => r.querySelector(q);
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const mem = { get(k, d) { try { return JSON.parse(localStorage.getItem('chessit.' + k)) ?? d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('chessit.' + k, JSON.stringify(v)); } catch { /* private mode */ } } };
const view = $('#view'), nav = $('#nav'), dlg = $('#dlg');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

const ONLINE = window.CHESSIT_ONLINE === true;
const soon = text => `<section class="panel soon"><h2>Coming soon…</h2><p class="dim">${text}</p></section>`;
const S = { me: null, tab: 'play', game: null, cheats: null, sound: mem.get('sound', true), motion: mem.get('motion', !calm), pics: mem.get('pics', true), signs: mem.get('signs', true), time: mem.get('time', '5+0'), queue: null, room: null, last: null, how: ONLINE ? mem.get('how', 'online') : 'bots', bot: null, draft: mem.get('draft', START) };
let emails = false; // does the server ask for a confirmed email?
let live = [], timer = 0, seq = 0; // boards on screen, and the current screen's interval
const server = window.CHESSIT_SERVER || location.origin;
const net = window.CHESSIT_NET || new Net(server.replace(/^http/, 'ws') + '/ws');

let tt = 0;
const toast = m => { const t = $('#toast'); t.textContent = m; t.classList.add('on'); clearTimeout(tt); tt = setTimeout(() => t.classList.remove('on'), 3200); };
const call = (t, d) => net.call(t, d);
const act = (t, d) => call(t, d).catch(e => { toast(e.message); throw e; });
const quiet = p => p.catch(() => {});

let ac, wood;
function knock(at, tone, vol) { // short filtered noise: a wooden piece on a board
  wood ||= (() => { const b = ac.createBuffer(1, 2400, ac.sampleRate), d = b.getChannelData(0); for (let i = 0; i < 2400; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / 260); return b; })();
  const n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); n.buffer = wood; f.type = 'bandpass'; f.frequency.value = tone; f.Q.value = 1.3; g.gain.value = vol; n.connect(f).connect(g).connect(ac.destination); n.start(ac.currentTime + at);
}
function beep(kind) {
  if (!S.sound) return;
  try {
    ac ||= new (window.AudioContext || window.webkitAudioContext)();
    for (const k of { move: [[0, 900, 1.2]], take: [[0, 1500, 1.3], [.06, 800, 1.4]], start: [[0, 800, 1], [.13, 1000, 1.2]], win: [[0, 900, 1.2], [.12, 1200, 1.2], [.24, 1600, 1.4]], loss: [[0, 700, 1.2], [.18, 450, 1.4]] }[kind]) knock(...k);
  } catch { /* no sound */ }
}

const ICON = {
  play: '<path d="M7 21h12v-2c0-6 1-15-9-16L9 1 8 4C5 6 5 8 3 11c0 2 1 3 3 3l4-2c0 3-3 4-3 9z"/>', cups: '<path d="M6 2h12v2h4c0 5-2 7-5 8-1 2-2 3-4 3v3h4v3H7v-3h4v-3c-2 0-3-1-4-3-3-1-5-3-5-8h4zm0 4H4c0 2 1 3 2 4zm12 0v4c1-1 2-2 2-4z"/>',
  puzzle: '<path d="M10 3a2.5 2.5 0 0 1 5 0c0 .8-.5 1.3-.5 2H19v5c.7 0 1.2-.5 2-.5a2.5 2.5 0 0 1 0 5c-.8 0-1.3-.5-2-.5v6h-5.5c0-.8.5-1.2.5-2a2.5 2.5 0 0 0-5 0c0 .8.5 1.2.5 2H4v-5.5c.8 0 1.2.5 2 .5a2.5 2.5 0 0 0 0-5c-.8 0-1.2.5-2 .5V5h6.5c0-.7-.5-1.2-.5-2z"/>', clubs: '<path d="M12 1 3 4.5v6C3 16.5 6.8 21.3 12 23c5.2-1.7 9-6.5 9-12.5v-6zm0 5 1.7 3.5 3.8.5-2.8 2.7.7 3.8-3.4-1.8-3.4 1.8.7-3.8L6.5 10l3.8-.5z"/>', watch: '<path d="M12 5C6.5 5 2.5 9 1 12c1.5 3 5.5 7 11 7s9.5-4 11-7c-1.5-3-5.5-7-11-7zm0 11.5a4.5 4.5 0 1 1 0-9 4.5 4.5 0 0 1 0 9zm0-2.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4z"/>',
  record: '<path d="M3 5h12a2 2 0 0 1 2 2v2.5l5-3v11l-5-3V17a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zm6 3.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7z"/>',
  learn: '<path d="M12 3 1 8l11 5 9-4.1V16h2V8zM5 12.2V17c2 2.4 4.4 3.5 7 3.5s5-1.1 7-3.5v-4.8l-7 3.200z"/>',
  editor: '<path d="M2 2h9v9H2zm11 11h9v9h-9zM20 2l2 2-7 7h-2V9zM2 13h9v9H2zm2 2v5h5v-5z"/>', styles: '<path d="M12 2a10 10 0 1 0 0 20c2 0 2-2 1-3s0-3 2-3h3c2 0 4-2 4-5 0-5-4-9-10-9zM6 13a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm3-5a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm6 0a2 2 0 1 1 0-4 2 2 0 0 1 0 4zm3 5a2 2 0 1 1 0-4 2 2 0 0 1 0 4z"/>',
  profile: '<path d="M12 12a5 5 0 1 0 0-10 5 5 0 0 0 0 10zm-9 10c0-5 4-8 9-8s9 3 9 8z"/>',
};
// A player's picture, or their first letter.
const picUrl = id => `${window.CHESSIT_SERVER || ''}/pic/${encodeURIComponent(id)}`;
const face = p => (p.pic && S.pics ? `<img class="face" alt="" src="${picUrl(p.pic)}">` : `<i class="face">${esc(p.name[0].toUpperCase())}</i>`);
// Photos are cut to a small square here, which also removes hidden data such as
// the place where the photo was taken. GIFs stay as they are.
async function readPicture(file) {
  if (file.type === 'image/gif') { if (file.size > 5 * 1024 * 1024) throw new Error('That GIF is bigger than 5 MB. Pick a smaller one.'); return file; }
  // Read as a data: address, because the site's security rules do not allow blob: pictures.
  const img = new Image();
  try { img.src = await new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(file); }); await img.decode(); } catch { throw new Error('This file is not a picture we can read. Use a photo, PNG or GIF.'); }
  const c = document.createElement('canvas'), k = Math.min(img.naturalWidth, img.naturalHeight); c.width = c.height = 256;
  c.getContext('2d').drawImage(img, (img.naturalWidth - k) / 2, (img.naturalHeight - k) / 2, k, k, 0, 0, 256, 256);
  return new Promise(r => c.toBlob(r, 'image/png'));
}
async function sendPicture(file) {
  const body = await readPicture(file);
  const r = await fetch(`${window.CHESSIT_SERVER || ''}/pic`, { method: 'POST', headers: { authorization: 'Bearer ' + mem.get('token') }, body }).catch(() => { throw new Error('No connection. Try again.'); });
  const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.err || 'The picture could not be saved. Try again.');
}
const title = p => (p.hideTag ? '' : p.own || p.owner ? '<em class="ttl own">OWNER</em>' : p.mod ? '<em class="ttl">MOD</em>' : '') + (p.tag && !p.hideTag ? `<em class="ttl lab">${esc(p.tag)}</em>` : '') + (p.club ? `<em class="ttl clb">${esc(p.club)}</em>` : '');
const botId = v => (/^\d+$/.test(v) ? +v : v);
const botBy = id => (id === 'gpt' ? GPT : null) || STARS.find(b => b.id === id) || coachById(id) || BOTS[id - 1];
const portrait = b => `<span class="por"><img alt="" src='${pieceImage(b.set, b.piece, false)}'></span>`;
const LOGO = '<span class="logo">Chess<em>It</em></span>';
const CUP = `<svg class="cup" viewBox="0 0 24 24" aria-hidden="true">${ICON.cups}</svg>`;
const MORE = { puzzle: 'Puzzle', watch: 'Watch', clubs: 'Clubs', record: 'Record' }; // in the side bar on a computer, as buttons under Play on a phone
const TABS = { play: 'Play', learn: 'Learn', cups: 'Cups', editor: 'Editor', styles: 'Styles', profile: 'Profile' };
const TIMES = { '3+2': '3 min + 2 s', '5+0': '5 min', '10+0': '10 min', none: 'No clock' };
const seg = (name, opts, cur) => `<div class="seg" data-seg="${name}">${Object.entries(opts).map(([v, l]) => `<button type="button" data-v="${v}" aria-pressed="${v === cur}">${l}</button>`).join('')}</div>`;
const onSeg = (root, name, f) => $(`[data-seg=${name}]`, root).addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; for (const x of b.parentNode.children) x.setAttribute('aria-pressed', x === b); f(b.dataset.v); });

function clear() { goLive(); redraw = () => {}; live.forEach(b => b.destroy()); live = []; clearInterval(timer); seq++; }
function mkBoard(el, on) { const b = new Board(el, on); b.style(S.me?.board || 'classic', S.me?.pieces || 'classic', S.motion); live.push(b); return b; }
function go(tab) {
  if (S.tab === 'watching' && tab !== 'watching') { W = null; if (S.me) quiet(call('unwatch')); }
  if (wanted && S.me) { if (tab === 'play') tab = wanted; wanted = null; }
  const path = ['coaches', 'teacher', 'chat'].includes(tab) || (!S.me && wanted) ? '/teachers' : '/'; if (!window.CHESSIT_NET && location.protocol.startsWith('http') && location.pathname !== path && (path !== '/' || location.pathname.startsWith('/teachers'))) history.replaceState(null, '', path);
  clear(); S.tab = tab; nav.hidden = !S.me;
  nav.innerHTML = `<div class="brand"><img src="${window.CHESSIT_ICON || 'icons/icon-192.png'}" alt="" width="44" height="44">${LOGO}</div>` + Object.entries({ play: TABS.play, ...MORE, ...TABS }).map(([k, l]) => `<button data-t="${k}" ${MORE[k] ? 'class="wide"' : ''} ${k === tab || (k === 'play' && tab === 'game') || (k === 'watch' && tab === 'watching') || (k === 'profile' && tab === 'replay') || (k === 'learn' && (['posts', 'teacher', 'chat'].includes(tab) || tab === 'coaches' || tab === 'lesson')) ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[k]}</svg>${l}</button>`).join('');
  (S.me ? { clubs: clubTab, teacher: teacherPage, chat: chatPage, posts: postTab, coaches: coachTab, lesson: lessonTab, replay, puzzle, watch: watchTab, watching, play, learn, cups, editor, styles, profile, game: gameScreen }[tab] : auth)();
  window.scrollTo(0, 0);
}
nav.addEventListener('click', e => { const b = e.target.closest('button'); if (!b) return; if (b.dataset.t === 'record') { record(); return; } go(b.dataset.t === 'play' && S.game && !S.game.over ? 'game' : b.dataset.t === 'learn' && T ? 'lesson' : b.dataset.t); });
function ask(html, wire) { dlg.innerHTML = html; dlg.showModal(); wire?.(dlg); }
dlg.addEventListener('click', e => { if (e.target === dlg || e.target.closest('[data-x]')) dlg.close(); });

// ---------- start screen ----------
function auth(mode) {
  if (S.wait) { verifyScreen(); return; }
  const id = seq; call('hello').then(r => { emails = r.emails; if (id === seq) authForm(mode); }, () => { if (id === seq) authForm(mode); });
}
function authForm(mode = mem.get('known', false) ? 'login' : 'register') {
  view.innerHTML = `<div class="auth"><div class="mid"><div id="demo"></div></div>
  <div class="stack"><div class="hello"><img src="${window.CHESSIT_ICON || 'icons/icon-512.png'}" alt="" width="92" height="92"><h1>${LOGO}</h1></div>
  <form class="panel" id="f">${seg('mode', { register: 'Sign up', login: 'Log in' }, mode)}
  <label>Username<input name="name" id="a-name" autocomplete="username" autocapitalize="none" spellcheck="false" maxlength="16" required></label>
  <label id="a-ml">Email<input name="email" id="a-email" type="email" autocomplete="email" maxlength="100"></label>
  <label>Password<input name="pass" id="a-pass" type="password" maxlength="100" required></label>
  <p class="dim" id="a-tip"></p><p class="err" role="alert"></p><button class="btn go full"></button></form></div></div>`;
  const f = $('#f'), b = mkBoard($('#demo')); b.el.tabIndex = -1; b.el.style.touchAction = 'auto'; b.set({ fen: START });
  const lab = () => { const l = mode === 'login'; $('#a-tip').textContent = l ? 'Welcome back.' : 'Other players see your username, so do not use your real name. The password needs at least 8 characters.' + (emails ? ' We send a link to your email. Younger than 13? Ask a parent and use their email.' : ''); $('#a-ml').hidden = l || !emails; f.email.required = !l && emails; $('.go', f).textContent = l ? 'Log in' : 'Create account'; f.pass.autocomplete = l ? 'current-password' : 'new-password'; $('.err', f).textContent = ''; };
  lab(); onSeg(f, 'mode', v => { mode = v; lab(); });
  f.addEventListener('submit', async e => {
    e.preventDefault(); const btn = $('.go', f); btn.disabled = true; $('.err', f).textContent = '';
    try { signedIn(await call(mode, { name: f.name.value.trim(), pass: f.pass.value, devices: mem.get('devs', []), email: f.email.value.trim() }), mode === 'register'); } catch (x) { $('.err', f).textContent = x.message; } btn.disabled = false;
  });
}
// Asks Netlify Identity to send the link. Its own password is random and thrown away.
async function sendLink(email) {
  const id = await import('./identity.js');
  try { await id.signup(email, [...crypto.getRandomValues(new Uint8Array(24))].map(x => x.toString(16)).join('')); } catch (e) {
    if (e.status === 429 || /rate|limit|second|minute/i.test(e.message)) throw new Error('An email was just sent. Look in your inbox and spam, or try again in 15 minutes.');
    if (!/already|exist|registered/i.test(e.message)) throw new Error('The email could not be sent. Check the address and try again.');
    await id.requestPasswordRecovery(email).catch(x => { throw new Error(x.status === 429 ? 'An email was just sent. Look in your inbox and spam, or try again in 15 minutes.' : 'The email could not be sent. Try again later.'); }); // known address: another kind of link, same proof
  }
}
// Logging in: the link in the email has to be opened, here or on another device.
function loginScreen() {
  const w = S.wait; clearInterval(timer);
  view.innerHTML = `<div class="stack" style="max-width:440px;margin:4vh auto"><div class="hello"><img src="${window.CHESSIT_ICON || 'icons/icon-512.png'}" alt="" width="92" height="92"><h1>${LOGO}</h1></div><section class="panel"><h2>Is it really you, ${esc(w.name)}?</h2><p>We sent a link to <b>${esc(w.email)}</b>. Open it to log in. This page goes on by itself.</p><p>Do you open it on another device? Then type this code there:</p><p class="code">${esc(w.code)}</p><p class="dim">The email comes from Netlify and asks about your password. Just click the link, you do not have to change anything. Nothing there? Look in your spam folder.</p><p class="err" role="alert">${esc(w.note || '')}</p><button class="btn full" id="l-r">Send the email again</button><button class="btn full" id="l-o">Back</button></section></div>`;
  $('#l-o').onclick = () => { mem.set('login', null); signOut(); };
  $('#l-r').onclick = async e => { e.target.disabled = true; try { const r = await call('resendLogin', { lid: w.lid }); $('.err').textContent = r.note || 'Sent! Look in your inbox.'; } catch (x) { $('.err').textContent = x.message; } setTimeout(() => { if (e.target.isConnected) e.target.disabled = false; }, 5000); };
  timer = setInterval(askLogin, 5000);
}
async function askLogin() {
  const w = mem.get('login'); if (!w) { if (mem.get('token') && !S.me) { S.wait = null; net.on({ t: 'up' }); return true; } return !!S.me; }
  try {
    const r = await call('loginState', { lid: w.lid }); if (r.waiting) { if (!S.wait) { S.me = null; S.wait = r.verify; clear(); S.tab = 'auth'; nav.hidden = true; loginScreen(); } return true; }
    mem.set('login', null); mem.set('devs', [r.device, ...mem.get('devs', [])].slice(0, 6)); signedIn(r); return true;
  } catch (e) {
    await new Promise(ok => setTimeout(ok, 900)); if (S.me) return true; mem.set('login', null); if (mem.get('token')) { S.wait = null; net.on({ t: 'up' }); return true; } // another tab was faster
    if (S.wait?.login) signOut(e.message); return false;
  }
}
function verifyScreen(auto) {
  const w = S.wait; nav.hidden = true; if (w.login) { loginScreen(); return; }
  view.innerHTML = `<div class="stack" style="max-width:440px;margin:4vh auto"><div class="hello"><img src="${window.CHESSIT_ICON || 'icons/icon-512.png'}" alt="" width="92" height="92"><h1>${LOGO}</h1></div><section class="panel">${w.email && !w.edit ? `<h2>Check your email</h2><p>Hi ${esc(w.name)}! Open the link we send to <b>${esc(w.email)}</b> and this page opens by itself.</p><p class="dim">The email comes from Netlify. No email? Look in your spam folder.</p><p class="err" role="alert"></p><button class="btn go full" id="v-s">Send the email</button><button class="btn full" id="v-e">Use another email</button>` : `<h2>Add your email</h2><p>Hi ${esc(w.name)}! You need a confirmed email to play. Other players never see it.</p><form class="stack" id="v-f"><label>Email<input id="v-m" type="email" autocomplete="email" maxlength="100" required></label><p class="dim">Younger than 13? Ask a parent and use their email.</p><p class="err" role="alert"></p><button class="btn go full">Send me the link</button></form>`}<button class="btn full" id="v-o">Log out</button></section></div>`;
  const send = async () => { const b = $('#v-s'); b.disabled = true; $('.err').textContent = ''; try { await sendLink(w.email); if (b.isConnected) b.textContent = 'Email sent'; } catch (e) { if (b.isConnected) { b.disabled = false; $('.err').textContent = e.message; } } };
  $('#v-o').onclick = () => signOut();
  if ($('#v-s')) { $('#v-s').onclick = send; $('#v-e').onclick = () => { w.edit = true; verifyScreen(); }; if (auto) send(); }
  if ($('#v-f')) $('#v-f').onsubmit = async e => { e.preventDefault(); try { S.wait = (await call('setEmail', { email: $('#v-m').value })).verify; verifyScreen(true); } catch (x) { $('.err').textContent = x.message; } };
}
// The player came back through the link in the email.
let link = /[#&](confirmation|recovery)_token=/.test(location.hash) && !window.CHESSIT_NET;
async function openLink() {
  link = false;
  try {
    const id = await import('./identity.js'); await id.handleAuthCallback();
    const jwt = decodeURIComponent(document.cookie.match(/(?:^|; )nf_jwt=([^;]*)/)?.[1] || '');
    let r = await call('confirmEmail', { jwt, lid: mem.get('login')?.lid });
    while (r.need === 'code') { // opened on another device than the one that logs in
      const code = await new Promise(ok => ask(`<form class="stack" id="cf"><h2>Hi ${esc(r.name)}!</h2><p>Somebody logs in to your account. Is it you? Type the code from the screen where you log in.</p><input id="cf-c" inputmode="numeric" maxlength="4" class="code" aria-label="Code" autocomplete="off" required><p class="dim">Not you? Then close this and change your password.</p><div class="row"><button class="btn go grow">It is me</button><button type="button" class="btn grow" data-x>Close</button></div></form>`, d => { $('#cf').onsubmit = e => { e.preventDefault(); ok($('#cf-c').value); d.close(); }; d.addEventListener('close', () => ok(null), { once: true }); }));
      if (!code) { r = { stopped: true }; break; } try { r = await call('confirmEmail', { jwt, code }); } catch (e) { if (!/code/.test(e.message)) throw e; toast(e.message); }
    }
    quiet(id.logout()); if (r.stopped) return; mem.set('known', true);
    toast(r.login ? `Thank you, ${r.name}! Your login goes on.` : `Email confirmed, ${r.name}!`);
  } catch (e) { history.replaceState(null, '', location.pathname); toast(/ChessIt|link/.test(e.message) ? e.message : 'This link does not work any more. Ask for a new email.'); }
}
function signedIn(r, fresh) {
  if (r.verify?.login) { S.me = null; S.wait = r.verify; mem.set('login', { lid: r.verify.lid }); mem.set('known', true); clear(); S.tab = 'auth'; nav.hidden = true; loginScreen(); return; }
  if (r.verify) { S.me = null; S.wait = r.verify; mem.set('token', r.token); mem.set('known', true); clear(); S.tab = 'auth'; verifyScreen(fresh); return; }
  S.wait = null; S.me = r.me; S.cheats = r.cheats || null; mem.set('token', r.token); mem.set('known', true); go('play'); if (r.moved) toast('Welcome back! Your old account is copied.'); }
function signOut(msg) { mem.set('token', null); T?.talk?.close(); T?.voice?.close(); T = null; Object.assign(S, { me: null, wait: null, pre: null, cheats: null, game: null, queue: null, room: null }); if (dlg.open) dlg.close(); go('auth'); if (msg) toast(msg); }

const head = title => `<div class="me"><h1>${title}</h1><div class="stat elo"><b class="num">${S.me.elo}</b><span>ELO</span></div><div class="stat"><b class="num">${S.me.streak}</b><span>win streak</span></div><div class="stat"><b class="num">${S.me.cups}</b><span>${S.me.cups === 1 ? 'cup' : 'cups'}</span></div></div>`;

// ---------- play ----------
function play() {
  S.bot ||= BOTS.reduce((a, b) => (Math.abs(b.elo - S.me.elo) < Math.abs(a.elo - S.me.elo) ? b : a)).id;
  view.innerHTML = `<div class="game home"><div class="col idle"><div class="mid"><div id="bd"></div></div></div><div class="side">${head('Play')}${seg('how', { online: 'Online', bots: 'Bots', friend: 'Friend' }, S.how)}<div class="row more"><button class="btn grow" data-m="puzzle"><svg viewBox="0 0 24 24" aria-hidden="true">${ICON.puzzle}</svg>Puzzle of the day</button><button class="btn grow" data-m="watch"><svg viewBox="0 0 24 24" aria-hidden="true">${ICON.watch}</svg>Watch games</button><button class="btn grow" data-m="clubs"><svg viewBox="0 0 24 24" aria-hidden="true">${ICON.clubs}</svg>Clubs</button><button class="btn grow" data-m="record"><svg viewBox="0 0 24 24" aria-hidden="true">${ICON.record}</svg>Record</button></div><div id="top"></div><div id="hw"></div></div></div>`;
  const b = mkBoard($('#bd')); b.el.tabIndex = -1; b.set({ fen: START });
  const draw = () => {
    if (!ONLINE && S.how !== 'bots') { $('#hw').innerHTML = soon(S.how === 'online' ? `Soon you can play against people from all over the world. Until then, try to beat all ${BOTS.length} bots.` : `Soon you can play a friend with a secret code. Until then, try to beat all ${BOTS.length} bots.`); return; }
    $('#hw').innerHTML = S.how === 'online' ? '<section class="panel" id="on"></section>' : S.how === 'friend' ? '<section class="panel" id="pv"></section>' : '<section class="panel" id="bt"></section>';
    drawOnline(); drawPrivate(); drawBots();
  };
  onSeg(view, 'how', v => { S.how = v; mem.set('how', v); draw(); }); draw();
  view.querySelectorAll('[data-m]').forEach(x => { x.onclick = () => (x.dataset.m === 'record' ? record() : go(x.dataset.m)); });
  if (ONLINE) { // two strong players at the board? Show it here.
    const id = seq, look = () => call('watchList', {}).then(r => { if (id === seq) { $('#top').innerHTML = r.top.length ? `<section class="panel hot"><h2>Top game live</h2>${gameRows(r.top.slice(0, 3))}</section>` : ''; } }, () => {});
    $('#top').onclick = watchClick; look(); timer = setInterval(look, 8000);
  }
}
function drawBots() {
  const p = $('#bt'); if (!p) return;
  const o = S.botOpt ||= { time: 'none', color: 'w' };
  p.innerHTML = `<div id="b1" class="chosen"></div>${seg('bt', { none: 'No clock', '5+0': '5 min', '10+0': '10 min' }, o.time)}${seg('bc', SIDES, o.color)}<div id="b2"></div><button class="btn go full" id="ok">Play</button><button class="bot gpt" data-b="gpt" aria-pressed="${S.bot === 'gpt'}">${portrait(GPT)}<span><b>ChatGPT</b><small>Play the real AI</small></span></button>${botGrid(S.bot)}`;
  const card = () => { const b = botBy(S.bot); $('#b1').innerHTML = `${portrait(b)}<div><h2>${esc(b.name)}</h2><b class="elo num">${b.elo} ELO</b><p class="dim">${esc(b.say)}</p></div>`; };
  const more = () => { $('#b2').innerHTML = S.bot === 'gpt' ? `${seg('gt', { 0: 'Plays by the rules', 1: 'May cheat' }, o.trick ? '1' : '0')}` : ''; if (S.bot === 'gpt') onSeg($('#b2'), 'gt', v => { o.trick = v === '1'; }); }; more();
  card(); onSeg(p, 'bt', v => { o.time = v; }); onSeg(p, 'bc', v => { o.color = v; });
  p.onclick = e => { const x = e.target.closest('.bot'); if (!x) return; S.bot = botId(x.dataset.b); more(); p.querySelectorAll('.bot').forEach(y => y.setAttribute('aria-pressed', y === x)); card(); if (innerWidth < 900) $('#b1').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); };
  $('#ok').onclick = () => { const d = { id: S.bot, ...o }; quiet(act('bot', d).then(() => { S.last = d; S.queue = S.room = null; })); };
}
const botGrid = cur => `<div class="bots"><h3>Famous names (fan bots)</h3><div class="five three">${STARS.map(b => `<button class="bot" data-b="${b.id}" aria-pressed="${b.id === cur}" aria-label="${esc(b.name)}, ${b.elo} ELO">${portrait(b)}<span>${esc(b.name)}<br><b class="num">${b.elo}</b></span></button>`).join('')}</div>${LEVELS.map(l => `<h3>${l}</h3><div class="five">${BOTS.filter(b => b.level === l).map(b => `<button class="bot" data-b="${b.id}" aria-pressed="${b.id === cur}" aria-label="${esc(b.name)}, ${b.elo} ELO">${portrait(b)}<span class="num">${b.elo}</span></button>`).join('')}</div>`).join('')}</div>`;
function drawOnline() {
  const p = $('#on'); if (!p) return;
  p.innerHTML = S.queue ? `<h2>Looking for a player…</h2><p>${TIMES[S.queue]} game. The longer you wait, the wider we search. You can look around the app in the meantime.</p><button class="btn full" id="stop">Stop searching</button>`
    : `<h2>Play online</h2>${seg('time', { '3+2': '3+2', '5+0': '5 min', '10+0': '10 min' }, S.time)}<button class="btn go full" id="find">Find an opponent</button><p class="dim">We look for someone close to your ELO.</p>`;
  if (S.queue) $('#stop').onclick = () => { S.queue = null; quiet(call('leaveQueue')); drawOnline(); };
  else { onSeg(p, 'time', v => { S.time = v; mem.set('time', v); }); $('#find').onclick = () => quiet(act('queue', { time: S.time }).then(() => { S.queue = S.time; S.room = null; drawOnline(); drawPrivate(); })); }
}
function drawPrivate() {
  const p = $('#pv'); if (!p) return;
  if (S.room) {
    p.innerHTML = `<h2>Your match code</h2><p class="code">${S.room}</p><p class="dim">Send this to a friend. The game starts when they join.</p><div class="row"><button class="btn sky grow" id="cp">Copy code</button><button class="btn grow" id="un">Cancel</button></div>`;
    $('#cp').onclick = () => navigator.clipboard?.writeText(S.room).then(() => toast('Code copied'), () => toast('Hold the code to copy it'));
    $('#un').onclick = () => { S.room = null; quiet(call('unhost')); drawPrivate(); };
    return;
  }
  p.innerHTML = '<h2>Private match</h2><form class="row" id="jf"><input class="grow" id="j-code" style="flex:1 1 150px;width:auto;text-transform:uppercase" placeholder="Code from a friend" aria-label="Match code" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" required><button class="btn sky">Join</button></form><button class="btn full" id="mk">Make a code</button><p class="dim">Want a crazy board? Build it in the Editor first.</p>';
  $('#jf').onsubmit = e => { e.preventDefault(); quiet(act('join', { code: $('#j-code').value })); };
  $('#mk').onclick = () => hostDialog();
}
const SIDES = { w: 'White', r: 'Random', b: 'Black' };
function hostDialog(fen) {
  let time = '10+0', color = 'r';
  ask(`<div class="stack"><h2>${fen ? 'Private match on your board' : 'New private match'}</h2>${seg('ht', TIMES, time)}<p class="dim">You play as</p>${seg('hc', SIDES, color)}<p class="dim">${fen ? 'Games on your own boards do not change ELO or streak.' : 'This game counts for ELO and streak.'}</p><button class="btn go full" id="ok">Make a code</button></div>`, d => {
    onSeg(d, 'ht', v => { time = v; }); onSeg(d, 'hc', v => { color = v; });
    $('#ok').onclick = () => quiet(act('host', { fen, time, color }).then(r => { S.room = r.code; S.queue = null; S.how = 'friend'; d.close(); go('play'); }));
  });
}
function botDialog(b, fen, color = 'w', lesson = null) {
  let time = 'none';
  ask(`<div class="stack"><div class="chosen">${portrait(b)}<div><h2>${esc(b.name)}</h2><b class="elo num">${b.elo} ELO</b><p class="dim">${esc(b.say)}</p></div></div>${seg('bt', { none: 'No clock', '5+0': '5 min', '10+0': '10 min' }, time)}${lesson ? `<p>The bot plays the moves of the ${esc(short(lesson))} for sure. Your ELO is safe.</p>${seg('bc', { [other(lesson.side)]: 'The bot attacks with it', [lesson.side]: 'I play it' }, color)}` : seg('bc', SIDES, color)}<button class="btn go full" id="ok">Play</button>${lesson ? `<h2>Another bot?</h2>${botGrid(b.id)}` : ''}</div>`, d => {
    if (lesson) $('.bots', d).onclick = e => { const x = e.target.closest('.bot'); if (x) { d.close(); botDialog(botBy(botId(x.dataset.b)), fen, color, lesson); } };
    onSeg(d, 'bt', v => { time = v; }); onSeg(d, 'bc', v => { color = v; });
    $('#ok').onclick = () => { const o = { id: b.id, fen, time, color, ...(lesson ? { lesson: lesson.id, fen: undefined } : {}) }; quiet(act('bot', o).then(() => { S.last = o; S.queue = S.room = null; d.close(); })); };
  });
}

// ---------- looking back ----------
// V holds every position of the game on screen. V.i is the one being looked at,
// or null for the newest.
let V = null, redraw = () => {};
function track(m) {
  if (V?.id !== m.id) V = { id: m.id, line: [], i: null };
  V.moves = m.moves;
  const n = m.moves.length; V.line.length = Math.min(V.line.length, n); V.line[n] = { fen: m.fen, last: m.last };
  if (V.i !== null && (V.i >= n || m.over)) goLive();
  let gap = false; for (let i = 0; i < n; i++) if (!V.line[i]) gap = true;
  if (gap && !m.over) { const v = V; call('line', { id: m.id }).then(r => { if (V === v) { r.line.forEach((x, i) => { if (i <= v.line.length) v.line[i] ||= x; }); redraw(); } }, () => {}); }
}
function goLive() { if (V) { clearInterval(V.run); V.run = 0; V.i = null; } }
// ---------- rating moves ----------
// V.rate[i] = { kind, loss, best } of move i. During a game only your own moves
// get a sign. The moves of the other player wait until the game is over, because
// a sign there would tell you what to do.
const badge = i => { const r = S.signs && V?.rate?.[i]; if (!r || !V.line[i]?.last) return null; const k = KINDS[r.kind]; return { sq: V.line[i].last[1], sign: k[0], colour: k[2] }; };
const sign = i => { const r = S.signs && V?.rate?.[i]; return r ? `<em class="sg" style="background:${KINDS[r.kind][2]}">${KINDS[r.kind][0]}</em>` : ''; };
async function rateMove(v, i) { v.rate ||= []; try { const r = await rate(v.line, i, v.rate[i - 1]?.loss || 0); if (V === v && v.line[i]) v.rate[i] = r; } catch { v.failed = true; } }
function rateLive(m) { // called after every change of a game
  if (!S.signs || m.over) return; const v = V, n = m.moves.length;
  if (v.rate) v.rate.length = Math.min(v.rate.length, n + 1);
  if (m.turn === m.you) { evaluate(m.fen).catch(() => {}); return; } // get ready while the player thinks
  if (n && v.line[n - 1]) rateMove(v, n).then(() => { if (V === v) redraw(); });
}
async function rateAll() { // after the game: every move of both players
  const v = V; if (!S.signs || !v || v.done || v.line.length < 3) return; v.done = 'busy'; v.rate ||= [];
  for (let i = 1; i < v.line.length; i++) { await rateMove(v, i); if (V !== v) return; if (v.failed) break; v.at = i; redraw(); }
  v.done = 'ready'; redraw();
}
function drawReview(names, you, over, result, at = V?.i ?? (V ? V.line.length - 1 : 0)) { // names = { w, b }
  const el = $('#rv'); if (!el) return; const r = S.signs && V?.rate?.[at], moves = over ? V.moves : null; let h = '';
  if (r && V.moves?.[at - 1]) {
    const mv = V.line[at - 1] && r.best && ['inaccuracy', 'mistake', 'miss', 'blunder'].includes(r.kind) && over ? ` Best was ${sanOf(V.line[at - 1].fen, r.best)}.` : '';
    h += `<p class="say">${sign(at)}<span><b>${esc(V.moves[at - 1])}</b> ${KINDS[r.kind][3].replace(/([^!])$/, '$1.')}${mv}</span></p>`;
  }
  if (over && S.signs && V?.done) {
    if (V.failed) h += '<p class="dim">This board cannot be reviewed.</p>';
    else if (V.done === 'busy') h += `<p class="dim">Looking at your moves… ${V.at || 0} of ${V.line.length - 1}</p>`;
    else {
      const first = V.line[0].fen.split(' ')[1], of = c => V.rate.filter((x, i) => x && i && (i % 2 === 1) === (c === first)), pc = c => { const a = accuracy(of(c).filter(x => x.kind !== 'book').map(x => x.loss)); return a === null ? '–' : Math.round(a) + '%'; };
      const n = (c, k) => of(c).filter(x => x.kind === k).length, A = you || 'w', B = other(A);
      const list = c => V.rate.map((x, i) => (x && i ? { ...x, i, san: V.moves[i - 1], best: x.best && V.line[i - 1] ? sanOf(V.line[i - 1].fen, x.best) : null } : null)).filter(x => x && (x.i % 2 === 1) === (c === first));
      if (you && result) h += `<div class="says">${portrait(COACHES[(V.line.length + V.moves.length) % COACHES.length])}<p>${verdict(list(A), list(B), result).map(esc).join(' ')}</p></div>`;
      h += `<div class="acc"><b></b><b>${esc(names[A])}</b><b>${esc(names[B])}</b><span>Accuracy</span><b class="big">${pc(A)}</b><b class="big">${pc(B)}</b>${Object.entries(KINDS).filter(([k]) => n(A, k) + n(B, k)).map(([k, x]) => `<span><em class="sg" style="background:${x[2]}">${x[0]}</em>${x[1]}</span><i>${n(A, k)}</i><i>${n(B, k)}</i>`).join('')}</div>`;
    }
  }
  el.innerHTML = h ? `<section class="panel">${h}</section>` : '';
}
const sanOf = (fen, m) => { const p = new Position(fen), all = p.legal(), k = all.find(x => uci(x) === m); return k === undefined ? m : p.san(k, all); };
const past = () => (V && V.i !== null ? V.line[V.i] : null);
function look(i) { const n = V.line.length - 1; i = Math.max(0, Math.min(n, i)); if (!V.line[i]) return; if (i !== (V.i ?? n)) beep('move'); V.i = i === n ? null : i; redraw(); }
function stepTo(what) {
  if (!V || V.line.length < 2) return; const n = V.line.length - 1, at = V.i ?? n, running = V.run; clearInterval(V.run); V.run = 0;
  if (what !== 'play') { look({ first: 0, back: at - 1, next: at + 1, last: n }[what] ?? what); redraw(); return; }
  if (running) { redraw(); return; }
  if (at === n) look(0); const v = V; // play the match like a film, from here or from the start
  V.run = setInterval(() => { if (V !== v) { clearInterval(v.run); return; } look((V.i ?? V.line.length - 1) + 1); if (V.i === null) { goLive(); redraw(); } }, 900); redraw();
}
const stepBar = () => { const n = V ? V.line.length - 1 : 0, at = V?.i ?? n; return `<div class="film" role="group" aria-label="Look back">${[['first', '«', 'First position', at < 1], ['back', '‹', 'One move back', at < 1], ['play', V?.run ? 'Pause' : 'Replay', V?.run ? 'Pause' : 'Replay the match', n < 1], ['next', '›', 'One move on', at >= n], ['last', '»', 'Newest position', at >= n]].map(([k, t, l, off]) => `<button class="btn" data-st="${k}" aria-label="${l}" ${off ? 'disabled' : ''}>${t}</button>`).join('')}</div>`; };
// The list of moves with the shown one marked. Tapping a move jumps to it.
function drawMoves(moves, empty) {
  const el = $('#mv'), at = V?.i ?? moves.length;
  el.innerHTML = moves.length ? moves.map((m, i) => `${i % 2 ? '' : `<i class="num">${i / 2 + 1}.</i>`}<span class="${i === at - 1 ? 'now' : ''}" data-st="${i + 1}">${esc(m)}${sign(i + 1)}</span>`).join('') : `<p class="dim">${empty}</p>`;
  const now = $('.now', el); el.scrollTop = now ? now.offsetTop - el.offsetTop - el.clientHeight / 2 : 0;
  $('#st').innerHTML = moves.length ? stepBar() : '';
}
const checkAt = fen => { const p = new Position(fen); if (!p.inCheck()) return null; const k = p.king(p.turn); return 'abcdefgh'[k & 7] + ((k >> 4) + 1); };
view.addEventListener('click', e => { const b = e.target.closest('[data-st]'); if (b) stepTo(/^\d+$/.test(b.dataset.st) ? +b.dataset.st : b.dataset.st); });
document.addEventListener('keydown', e => { if (e.defaultPrevented || dlg.open || !['game', 'watching', 'replay'].includes(S.tab) || /INPUT|TEXTAREA/.test(e.target.tagName)) return; const w = { ArrowLeft: 'back', ArrowRight: 'next', ArrowUp: 'first', ArrowDown: 'last' }[e.key]; if (w) { e.preventDefault(); stepTo(w); } });

// ---------- game ----------
let G = null; // { board, arrows, marks, pick }
const fmt = ms => { ms = Math.max(0, ms); const s = Math.ceil(ms / 1000); return ms < 10000 ? (ms / 1000).toFixed(1) : `${s / 60 | 0}:${String(s % 60).padStart(2, '0')}`; };
const other = c => (c === 'w' ? 'b' : 'w');
// Pieces this side has captured, and how far ahead it is.
function taken(g, c) {
  if (g.custom) return '';
  const n = ch => g.fen.split(' ')[0].split(ch).length - 1, V = { q: 9, r: 5, b: 3, n: 3, p: 1 }, full = { q: 1, r: 2, b: 2, n: 2, p: 8 };
  let out = '', up = 0;
  for (const k of 'qrbnp') { const W = k.toUpperCase(), foe = c === 'w' ? k : W, own = c === 'w' ? W : k; up += V[k] * (n(own) - n(foe)); out += `<img alt="" src='${pieceImage('classic', foe)}'>`.repeat(Math.max(0, full[k] - n(foe))); }
  return out + (up > 0 ? `<b>+${up}</b>` : '');
}
function gameScreen() {
  if (!S.game) { go('play'); return; }
  view.innerHTML = '<div class="game"><div class="col"><div class="who" id="op"></div><div class="mid"><div id="bd"></div></div><div class="who" id="my"></div></div><div class="side"><div id="res"></div><div id="rv"></div><div id="cs"></div><div id="tip"></div><div id="st"></div><div class="mv" id="mv"></div><div class="row" id="ac"></div><div id="ct"></div></div></div>';
  G = { arrows: null, marks: null, pick: null, open: mem.get('menu', true) };
  G.board = mkBoard($('#bd'), { penDone: () => drawGame(), pre: (a, b, p) => { S.pre = a ? { id: S.game.id, sq: [a, b], m: a + b + p } : null; drawGame(); }, move: (a, b, p) => { G.arrows = G.marks = null; act('move', { game: S.game.id, m: a + b + p }).catch(() => G?.board.reset()); }, pick: pickSquare });
  const id = seq; timer = setInterval(() => clocks(), 100);
  redraw = drawGame; drawGame(); if (id === seq) drawCheats();
}
function drawGame() {
  const g = S.game, o = other(g.you), mine = g.turn === g.you && !g.over;
  const who = (el, c) => { const p = g.players[c]; $(el).innerHTML = `${p.bot ? portrait(botBy(p.bot)) : face(p)}<div class="n"><b>${title(p)}${esc(p.name)} <span class="num">${p.elo} ELO</span></b><small>${p.away && !g.over ? 'Disconnected' : taken(g, c)}</small></div>${g.clock ? `<span class="clk" data-c="${c}"></span>` : g.over ? '' : `<span class="dim">${g.turn === c ? (c === g.you ? 'Your move' : p.bot ? 'Thinking…' : 'Their move') : ''}</span>`}`; };
  who('#op', o); who('#my', g.you);
  const x = g.x || {};
  const old = past();
  if (old) G.board.set({ fen: old.fen, flip: g.you === 'b', side: null, last: old.last, check: checkAt(old.fen), badge: badge(V.i) });
  // During a game the sign of your own last move stays until you move again.
  const n = g.moves.length, own = g.over || g.turn !== g.you ? n : n - 1, hit = own < n && V?.line[own]?.last?.[1] === g.last?.[1];
  if (!old) G.board.set({ badge: hit ? null : badge(own), fen: g.fen, flip: g.you === 'b', side: g.you, active: mine, pre: !mine && !g.over && !G.pick, premove: S.pre?.sq, legal: g.legal, last: g.last, check: g.check, free: mine && x.free, shield: x.shield, frozen: x.frozen, arrows: G.arrows || (g.plan?.next ? [g.plan.next] : null), marks: G.marks, pick: !!G.pick, picked: G.pick?.got });
  drawMoves(g.moves, `${g.custom ? 'Custom board. This game does not change ELO.' : g.casual ? 'Practice game. It does not change ELO.' : 'White moves first.'}${matchMedia('(pointer: coarse)').matches ? '' : ' Hold the right mouse button and drag to draw an arrow.'}`);
  if (old && !g.over) $('#st').insertAdjacentHTML('beforeend', `<button class="btn sky full" data-st="last" style="margin-top:8px">${mine ? 'It is your move! Back to the game' : 'Back to the game'}</button>`);
  drawEnd(); drawCoach(); drawReview({ w: g.players.w.name, b: g.players.b.name }, g.you, !!g.over, g.over?.result, V?.i ?? own); clocks();
  $('#ac').innerHTML = g.over ? '' : `<button class="btn sm grow" id="rs">Resign</button>${g.players[o].bot ? '' : `<button class="btn sm grow ${g.offer === o ? 'sky' : ''}" id="dw" ${g.offer === g.you ? 'disabled' : ''}>${g.offer === o ? 'Accept draw' : g.offer ? 'Draw offered' : 'Offer draw'}</button>`}${g.tid ? '<button class="btn sm grow" id="lt2">Leave tournament</button>' : ''}`;
  if (!g.over && matchMedia('(pointer: coarse)').matches) { // phones have no right mouse button
    $('#ac').insertAdjacentHTML('beforeend', `<button class="btn sm grow" id="pen" aria-pressed="${!!G.board.pen}">${G.board.pen ? 'Now drag over the board' : 'Draw an arrow'}</button>`);
    $('#pen').onclick = () => { G.board.pen = !G.board.pen; drawGame(); };
  }
  if ($('#lt2')) $('#lt2').onclick = () => leaveTour(g.tid);
  if (g.viewers && !g.over) $('#ac').insertAdjacentHTML('beforeend', `<p class="dim" style="flex-basis:100%">${g.viewers} ${g.viewers === 1 ? 'person is' : 'people are'} watching</p>`);
  if (!g.over) { $('#rs').onclick = () => ask('<div class="stack"><h2>Give up this game?</h2><p>It counts as a loss.</p><div class="row"><button class="btn go grow" id="y">Resign</button><button class="btn grow" data-x>Keep playing</button></div></div>', () => { $('#y').onclick = () => { dlg.close(); quiet(act('resign', { game: g.id })); }; }); if ($('#dw')) $('#dw').onclick = () => quiet(act('draw', { game: g.id })); }
}
function drawCoach() {
  const g = S.game, el = $('#cs'); if (!el) return;
  if (g.plan && !g.over) { // practising a gambit
    const n = g.plan.next; el.innerHTML = `<section class="panel"><b>${esc(g.plan.name)}</b><p role="status">${g.plan.done ? 'The gambit is on the board. Now play on!' : !g.plan.on ? 'You left the gambit, so the bot plays on by itself.' : n ? `Your move in this gambit: <b>${esc(sanOf(g.fen, n))}</b>` : 'The bot plays its move…'}</p></section>`; return;
  }
  if (g.kind !== 'coach') { el.innerHTML = ''; return; }
  const c = coachById(g.players[other(g.you)].bot), mine = g.turn === g.you && !g.over;
  el.innerHTML = `<section class="panel"><div class="says">${portrait(c)}<p role="status">${esc(S.say || c.say)}</p></div>${g.over ? '' : `<div class="row"><button class="btn sm grow" id="hn" ${mine ? '' : 'disabled'}>Give me a hint</button><button class="btn sm grow" id="tk" ${g.moves.length > (g.you === 'w' ? 0 : 1) ? '' : 'disabled'}>Take move back</button></div>`}</section>`;
  if (!g.over) { $('#hn').onclick = () => { $('#hn').disabled = true; quiet(act('hint', { game: g.id })); }; $('#tk').onclick = () => quiet(act('takeback', { game: g.id })); }
}
function leaveTour(id) {
  const playing = S.game?.tid === id && !S.game.over;
  ask(`<div class="stack"><h2>Leave the tournament?</h2><p>${playing ? 'The game you are playing now counts as a loss. ' : ''}You keep your points, but you get no new games. You can join again while the tournament runs.</p><div class="row"><button class="btn go grow" id="y">Leave</button><button class="btn grow" data-x>Stay</button></div></div>`, () => { $('#y').onclick = () => { dlg.close(); quiet(act('leaveTour', { id }).then(() => { toast('You left the tournament'); if (S.game?.over) S.game = null; go('cups'); })); }; });
}
function drawEnd() {
  const g = S.game, r = g.over, el = $('#res'); if (!r) { el.innerHTML = ''; return; }
  const t = { win: 'You won!', loss: 'You lost', draw: 'Draw', none: 'Game called off' }[r.result];
  el.innerHTML = `<div class="res" role="status"><h2>${t}</h2><p>${esc(r.why[0].toUpperCase() + r.why.slice(1))}.</p>${r.counted ? `<p class="num"><b>${r.elo} ELO</b> <b class="${r.delta < 0 ? 'dn' : 'up'}">${r.delta < 0 ? '−' : '+'}${Math.abs(r.delta)}</b> · win streak ${r.streak}</p>` : '<p>Your ELO and streak did not change.</p>'}${r.tour ? '<p>Your next tournament game starts by itself.</p>' : ''}<div class="row">${S.last ? '<button class="btn go grow" id="ag">Play again</button>' : ''}${r.tour ? '<button class="btn grow" id="lt">Leave tournament</button>' : ''}<button class="btn grow" id="hm">${r.tour ? 'See the ranking' : g.kind === 'coach' ? 'Back to Learn' : 'Back to Play'}</button></div></div>`;
  $('#hm').onclick = () => { S.game = null; go(r.tour ? 'cups' : g.kind === 'coach' ? 'learn' : 'play'); };
  if ($('#lt')) $('#lt').onclick = () => leaveTour(g.tid);
  if ($('#ag')) $('#ag').onclick = () => quiet(act(S.last.coach ? 'coach' : 'bot', S.last));
}
function clocks(g = S.game) {
  if (!g?.clock) return;
  for (const el of document.querySelectorAll('.clk')) { const c = el.dataset.c, run = g.clock.run === c, ms = g.clock[c] - (run ? Date.now() - g.got : 0); el.textContent = fmt(ms); el.className = `clk ${run ? 'run' : ''} ${ms < 15000 ? 'low' : ''}`; }
}

// chessit.../teachers opens the page of the teachers, also after logging in.
let wanted = /^\/teachers\/?$/.test(location.pathname) ? 'coaches' : null; if (wanted) history.replaceState(null, '', '/teachers' + location.search + location.hash);
// ---------- recording the screen ----------
let R = null; const clockOf = ms => `${Math.floor(ms / 60e3)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
function recBar() {
  let el = $('#rec'); if (!R?.state) { el?.remove(); return; }
  if (!el) { document.body.insertAdjacentHTML('beforeend', '<div id="rec" role="status"><i></i><b class="num"></b><button class="btn sm" id="r-p"></button><button class="btn sm go" id="r-s">Stop</button></div>'); el = $('#rec'); $('#r-p').onclick = () => R.pause(); $('#r-s').onclick = () => R.stop(); }
  el.classList.toggle('off', R.state === 'paused'); $('b', el).textContent = clockOf(R.time()); $('#r-p').textContent = R.state === 'paused' ? 'Go on' : 'Pause';
}
// Where the board is on this page right now, as parts of 1.
const boardArea = () => { const b = document.querySelector('#bd'); if (!b) return null; const q = b.getBoundingClientRect(), x = Math.max(0, q.left), y = Math.max(0, q.top); return { x: x / innerWidth, y: y / innerHeight, w: (Math.min(innerWidth, q.right) - x) / innerWidth, h: (Math.min(innerHeight, q.bottom) - y) / innerHeight }; };
function record() {
  if (R?.state) { toast('You are recording already.'); return; }
  if (!canRecord()) { ask('<div class="stack"><h2>Record your screen</h2><p>This browser cannot record the screen. Most phones have their own button for it: swipe open the quick settings and tap Screen recording.</p><button class="btn full" data-x>Close</button></div>'); return; }
  let what = $('#bd') ? 'board' : 'page', len = '0', mic = '0';
  const W = { board: ['Only the board', 'Just the chess board, nothing around it.'], page: ['This page', 'Everything you see of ChessIt.'], part: ['A part I choose', 'Draw a box around the part you want.'], screen: ['A window or the whole screen', 'Everything on it is recorded, also messages that pop up.'] };
  ask(`<form class="stack" id="r-f"><h2>Record your screen</h2><h3>How much?</h3><div class="stack" id="r-w">${Object.entries(W).map(([k, [n, i]]) => `<button type="button" class="ch" data-w="${k}" aria-pressed="${k === what}" ${k === 'board' && !$('#bd') ? 'disabled' : ''}>${n}<span>${i}</span></button>`).join('')}</div><h3>How long?</h3>${seg('rl', { 0: 'Until I stop', 60: '1 min', 300: '5 min' }, len)}<h3>Your voice</h3>${seg('rm', { 0: 'Without', 1: 'With microphone' }, mic)}<p class="err" role="alert"></p><button class="btn go full">Start</button><p class="dim">The video is saved in your downloads and goes nowhere else. Do other people show up in it? Ask them first.</p><button type="button" class="btn full" data-x>Cancel</button></form>`, d => {
    $('#r-w').onclick = e => { const b = e.target.closest('[data-w]'); if (!b) return; what = b.dataset.w; d.querySelectorAll('#r-w .ch').forEach(x => x.setAttribute('aria-pressed', x === b)); };
    onSeg(d, 'rl', v => { len = v; }); onSeg(d, 'rm', v => { mic = v; });
    $('#r-f').onsubmit = async e => {
      e.preventDefault(); $('#r-f .go').disabled = true; const x = R = new Recorder({ change: recBar, done: saveVideo }), go2 = area => { if (d.open) d.close(); setTimeout(() => { x.start(area, len * 1000); toast('Recording'); }, 350); };
      try {
        await x.open(what, mic === '1');
        if (what === 'screen' || (what === 'page' && x.mine)) go2(null);
        else if (what === 'board' && x.mine) go2(boardArea);
        else choosePart(x, what, go2);
      } catch (er) { x.drop(); if ($('#r-f')) { $('#r-f .go').disabled = false; $('#r-f .err').textContent = er.name === 'NotAllowedError' ? 'Nothing is recorded, because the browser got no permission.' : 'Recording does not work here. Try Chrome or Edge on a computer.'; } }
    };
  });
}
function choosePart(x, what, start) { // draw a box on a still picture of the screen
  const W = x.video.videoWidth, H = x.video.videoHeight; let a = null, from = null, ok = false; if (dlg.open) dlg.close();
  ask(`<div class="stack"><h2>${what === 'board' ? 'Draw a box around the board' : 'Draw a box'}</h2><p class="dim">Drag over the picture. Only that part is recorded.</p><div class="cut"><canvas></canvas><i hidden></i></div><div class="row"><button class="btn go grow" id="y" disabled>Record this part</button><button class="btn grow" id="n">Record everything</button></div><button class="btn full" data-x>Cancel</button></div>`, d => {
    const c = $('.cut canvas', d), box = $('.cut i', d); c.width = Math.min(W, 1600); c.height = Math.round(c.width * H / W); c.getContext('2d').drawImage(x.video, 0, 0, c.width, c.height);
    const at = e => { const q = c.getBoundingClientRect(); return [Math.max(0, Math.min(1, (e.clientX - q.left) / q.width)), Math.max(0, Math.min(1, (e.clientY - q.top) / q.height))]; };
    c.onpointerdown = e => { from = at(e); c.setPointerCapture(e.pointerId); e.preventDefault(); };
    c.onpointermove = e => { if (!from) return; const [u, v] = at(e); a = { x: Math.min(u, from[0]), y: Math.min(v, from[1]), w: Math.abs(u - from[0]), h: Math.abs(v - from[1]) }; box.hidden = false; box.style.cssText = `left:${a.x * 100}%;top:${a.y * 100}%;width:${a.w * 100}%;height:${a.h * 100}%`; $('#y').disabled = a.w < .03 || a.h < .03; };
    c.onpointerup = () => { from = null; };
    $('#y').onclick = () => { ok = true; const k = { ...a }; start(() => k); }; $('#n').onclick = () => { ok = true; start(null); };
    const shut = () => { if (d.open) return; d.removeEventListener('close', shut); if (!ok) x.drop(); }; d.addEventListener('close', shut); // the event of the dialog before this one can still come
  });
}
function saveVideo(blob, name) {
  if (blob.size < 2000) { toast('The recording was too short.'); return; }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60e3);
  toast(`Saved in your downloads: ${name} (${(blob.size / 1048576).toFixed(1)} MB)`);
}
addEventListener('beforeunload', e => { if (R?.state) e.preventDefault(); }); // a reload would lose the video
// ---------- the cheat menu (the list comes from the server, only for the owner and moderators) ----------
const tagForm = () => `<form class="stack" id="tf"><h2>Tag someone</h2><label>Name of the player<input id="tf-n" maxlength="16" autocomplete="off" autocapitalize="none" spellcheck="false" required></label><label>Tag, up to 10 signs<input id="tf-t" maxlength="10" placeholder="★KING★" autocomplete="off"></label><p class="dim">Leave the tag empty to take it away.</p>${seg('tc', { 0: 'Without cheats', 1: 'With cheats' }, '0')}<p class="err" role="alert"></p><div class="row"><button class="btn go grow">Give the tag</button><button type="button" class="btn grow" data-x>Cancel</button></div></form>`;
function wireTag(send, done) {
  let cheats = false; onSeg($('#tf'), 'tc', v => { cheats = v === '1'; }); $('#tf-n').focus();
  $('#tf').onsubmit = async e => { e.preventDefault(); try { const x = await send({ name: $('#tf-n').value, tag: $('#tf-t').value, cheats }); if (dlg.open) dlg.close(); toast(x.text); done?.(x); } catch (er) { if ($('#tf .err')) $('#tf .err').textContent = er.message; } };
}
// Moderators: three buttons, each needs a second tap.
function drawMod(el) {
  el.innerHTML = `<section class="panel"><h2>${title({ mod: 1 })}Moderator</h2><div class="row">${[['nopic', 'Remove picture'], ['kick', 'Kick'], ['ban', 'Ban']].map(([k, n]) => `<button class="btn sm grow" data-md="${k}">${n}</button>`).join('')}</div><p class="dim">Only for players who misbehave. The game is called off and nobody gets points.</p></section>`;
  el.firstChild.onclick = e => {
    const b = e.target.closest('[data-md]'); if (!b) return; const n = b.textContent;
    if (!b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap again'; b.classList.add('go'); setTimeout(() => { if (b.isConnected) { delete b.dataset.sure; b.textContent = n; b.classList.remove('go'); } }, 3000); return; }
    quiet(act('moderate', { game: S.game.id, act: b.dataset.md }).then(r => toast(r.text)));
  };
}
// The super small button in the corner, if Drift asked for it in the menu.
function drawTiny() {
  $('#tiny')?.remove(); if (!S.me?.tiny || S.tab !== 'game' || !S.game || S.game.over) return;
  const on = S.me.cheats !== false; view.insertAdjacentHTML('beforeend', `<button id="tiny">${on ? 'disable' : 'enable'}</button>`);
  $('#tiny').onclick = e => { e.target.disabled = true; if (G) { G.pick = null; pickTip(); } quiet(act('cheats', { on: !on })); };
}
const WANT = { own: 'one of your pieces', enemy: 'an enemy piece', empty: 'an empty square', any: 'a piece' };
function drawCheats() {
  const el = $('#ct'); if (!el) return; drawTiny();
  if (S.me.mod && !S.me.owner && S.game && !S.game.over && !S.game.x && !S.game.players[other(S.game.you)].bot) { drawMod(el); return; }
  if (!S.cheats || !S.game?.x || S.game.over) { el.innerHTML = ''; return; }
  const x = S.game.x, on = { tiny: x.tiny, keepboth: x.keep === 'both', keepopp: x.keep === 'opp', keepme: x.keep === 'me', auto: x.auto, stop: x.noClock, free: x.free };
  const top = $('.list', el)?.scrollTop || 0;
  el.innerHTML = `<div class="cheats"><div class="row"><h2 style="margin-right:auto">Cheats</h2><span class="dim">${x.extra ? `${x.extra} extra move${x.extra > 1 ? 's' : ''}` : ''}</span><button class="btn sm" id="tg">${G.open ? 'Hide' : 'Show'}</button></div>${G.open ? `<input id="cq" placeholder="Search ${S.cheats.length} cheats" aria-label="Search cheats" value="${esc(G.q || '')}"><div class="list"></div>` : ''}</div>`;
  $('#tg').onclick = () => { G.open = !G.open; mem.set('menu', G.open); drawCheats(); };
  if (!G.open) return;
  const list = () => {
    const q = (G.q || '').toLowerCase(), hit = S.cheats.filter(c => !q || (c.name + c.info + c.group).toLowerCase().includes(q));
    $('.list', el).innerHTML = [...new Set(hit.map(c => c.group))].map(k => `<div><h3>${k}</h3><div class="cg">${hit.filter(c => c.group === k).map(c => `<button class="ch ${on[c.id] ? 'on' : ''}" data-i="${c.id}">${esc(c.name)}${c.info ? `<span>${esc(c.info)}</span>` : ''}</button>`).join('')}</div></div>`).join('') || '<p class="dim">No cheat with that name.</p>';
  };
  list(); $('.list', el).scrollTop = top;
  $('#cq').oninput = e => { G.q = e.target.value; list(); };
  $('.list', el).onclick = e => {
    const b = e.target.closest('.ch'); if (!b) return; const c = S.cheats.find(k => k.id === b.dataset.i);
    if (c.sure && !b.classList.contains('sure')) { b.classList.add('sure'); b.firstChild.data = 'Tap again to do it'; setTimeout(() => { if (b.isConnected) { b.classList.remove('sure'); b.firstChild.data = c.name; } }, 3000); return; }
    if (c.form === 'tag') { ask(tagForm(), () => wireTag(d => call('cheat', { game: S.game.id, id: c.id, name: d.name, more: d }))); return; }
    if (c.ask) { // a cheat that needs a name
      ask(`<form class="stack" id="nf"><h2>${esc(c.ask)}</h2><input id="n-n" placeholder="Name of the player" aria-label="Name of the player" maxlength="16" autocomplete="off" autocapitalize="none" spellcheck="false" required><p class="err" role="alert"></p><div class="row"><button class="btn go grow">${esc(c.name)}</button><button type="button" class="btn grow" data-x>Cancel</button></div></form>`, () => {
        $('#n-n').focus(); $('#nf').onsubmit = async e => { e.preventDefault(); try { const r = await call('cheat', { game: S.game.id, id: c.id, name: $('#n-n').value }); dlg.close(); toast(r.text); } catch (x) { if ($('#nf .err')) $('#nf .err').textContent = x.message; } };
      }); return;
    }
    if (c.need) { goLive(); G.pick = { c, want: [].concat(c.need), got: [] }; pickTip(); $('#bd').scrollIntoView({ block: 'center', behavior: 'smooth' }); } else useCheat(c, []);
  };
}
function pickTip() {
  const el = $('#tip'); if (!el) return;
  el.innerHTML = G.pick ? `<div class="tip"><span>${esc(G.pick.c.name)}: tap ${WANT[G.pick.want[G.pick.got.length]]}</span><button class="btn sm" id="nx" style="color:var(--ink)">Cancel</button></div>` : '';
  if (G.pick) $('#nx').onclick = () => { G.pick = null; pickTip(); };
  drawGame();
}
function pickSquare(sq) {
  const p = G.pick; if (!p) return; p.got.push(sq);
  if (p.got.length < p.want.length) { pickTip(); return; }
  G.pick = null; pickTip(); useCheat(p.c, p.got);
}
async function useCheat(c, sq) {
  goLive();
  try { const r = await call('cheat', { game: S.game.id, id: c.id, sq }); if (r.arrows || r.marks) { G.arrows = r.arrows; G.marks = r.marks; if (S.tab === 'game') drawGame(); } toast(r.text || `${c.name}: done`); } catch (e) { toast(e.message); }
}

// ---------- watching ----------
const watchClick = e => { const b = e.target.closest('[data-w]'); if (b) quiet(act('watch', { id: +b.dataset.w })); };
const gameRows = l => `<div class="less lives">${l.map(g => { const P = p => `<span class="nm">${p.bot ? portrait(botBy(p.bot)) : face(p)}<b>${title(p)}${esc(p.name)}</b><small class="num">${p.elo}</small></span>`; return `<button data-w="${g.id}">${P(g.w)}${P(g.b)}<em>${g.kind === 'tour' ? 'Tournament' : TIMES[g.time]}<br>move ${g.moves}${g.viewers ? ` · ${g.viewers} watching` : ''}</em></button>`; }).join('')}</div>`;
function watchTab() {
  if (!ONLINE) { view.innerHTML = head('Watch') + soon('Soon you can watch other people play.'); return; }
  const id = seq; let q = '';
  view.innerHTML = `${head('Watch')}<input id="w-q" type="search" placeholder="Search a player by name" aria-label="Search a player" maxlength="16" autocapitalize="none" autocomplete="off" spellcheck="false"><div id="w-l" class="stack" style="margin-top:18px"></div>`;
  const load = () => { const s = q; return call('watchList', { q }).then(r => {
    if (id !== seq || s !== q) return;
    $('#w-l').innerHTML = `${r.found ? `<h2>Games of “${esc(q)}”</h2>${r.found.length ? gameRows(r.found) : `<p>${esc(r.note)}</p>`}` : ''}<h2>Top games</h2>${r.top.length ? gameRows(r.top) : '<p class="dim">When two players of 2000 ELO or more play each other, their game shows up here.</p>'}<h2>Live now</h2>${r.live.length ? gameRows(r.live) : '<p class="dim">Nobody is playing an open online game right now.</p>'}<p class="dim">Private games are not shown.</p>`;
  }, () => {}); };
  let wait = 0; $('#w-q').oninput = e => { q = e.target.value.trim(); clearTimeout(wait); wait = setTimeout(load, 250); };
  $('#w-l').onclick = watchClick; load(); timer = setInterval(load, 5000);
}
let W = null; // the game being watched: { g, board, flip }
function watching() {
  if (!W) { go('watch'); return; }
  view.innerHTML = '<div class="game"><div class="col"><div class="who" id="op"></div><div class="mid"><div id="bd"></div></div><div class="who" id="my"></div></div><div class="side"><section class="panel" id="wt"></section><div id="rv"></div><div id="st"></div><div class="mv" id="mv"></div><div class="row"><button class="btn grow" id="w-f">Turn the board</button><button class="btn grow" id="w-x">Stop watching</button></div></div></div>';
  W.board = mkBoard($('#bd')); W.board.el.style.touchAction = 'auto';
  $('#w-f').onclick = () => { W.flip = !W.flip; drawWatch(); }; $('#w-x').onclick = () => go('watch');
  timer = setInterval(() => clocks(W?.g), 100); redraw = drawWatch; drawWatch();
}
function drawWatch() {
  const { g, flip, board } = W, low = flip ? 'b' : 'w';
  const who = (el, c) => { const p = g.players[c]; $(el).innerHTML = `${p.bot ? portrait(botBy(p.bot)) : face(p)}<div class="n"><b>${title(p)}${esc(p.name)} <span class="num">${p.elo} ELO</span></b><small>${p.away && !g.over ? 'Disconnected' : taken(g, c)}</small></div>${g.clock ? `<span class="clk" data-c="${c}"></span>` : ''}`; };
  who('#op', other(low)); who('#my', low);
  const old = past(), bd = badge(V.i ?? g.moves.length); board.set(old ? { badge: bd, fen: old.fen, flip, side: null, last: old.last, check: checkAt(old.fen) } : { badge: bd, fen: g.fen, flip, side: low, last: g.last, check: g.check });
  const r = g.over; $('#wt').innerHTML = r ? `<h2>${r.result === 'none' ? 'Game called off' : r.result === 'draw' ? 'Draw' : `${esc(g.players[r.result].name)} won`}</h2><p>${esc(r.why[0].toUpperCase() + r.why.slice(1))}.</p>` : `<h2>You are watching</h2><p class="dim">${g.viewers === 1 ? 'You are the only one watching.' : `${g.viewers} people are watching.`}</p>`;
  drawMoves(g.moves, 'No moves yet.'); drawReview({ w: g.players.w.name, b: g.players.b.name }, null, !!g.over); clocks(g);
}

// ---------- replaying one of your last games ----------
let O = null; // the old game
async function openOld(at) { try { O = await act('oldGame', { at }); } catch { return; } O.flip = O.you === 'b'; V = { id: 'old' + at, line: O.line, i: null, moves: O.moves }; go('replay'); V.i = 0; redraw(); rateAll(); }
function replay() {
  if (!O) { go('profile'); return; }
  const me = { name: S.me.name, mod: S.me.mod, own: S.me.owner, hideTag: S.me.hideTag, tag: S.me.tag, club: S.me.club, elo: O.elo, pic: S.me.pic }, bot = [GPT, ...STARS, ...BOTS, ...COACHES].find(b => b.name === O.opp), foe = { name: O.opp, elo: O.oppElo };
  view.innerHTML = `<div class="game"><div class="col"><div class="who" id="op"></div><div class="mid"><div id="bd"></div></div><div class="who" id="my"></div></div><div class="side"><section class="panel"><h2>${{ win: 'You won', loss: 'You lost', draw: 'Draw' }[O.result]}</h2><p class="dim">${new Date(O.at).toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' })}, ${Math.ceil(O.moves.length / 2)} moves</p></section><div id="rv"></div><div id="st"></div><div class="mv" id="mv"></div><div class="row"><button class="btn grow" id="w-f">Turn the board</button><button class="btn grow" id="w-x">Back to profile</button></div></div></div>`;
  const b = mkBoard($('#bd')); b.el.style.touchAction = 'auto';
  const who = (el, p, c, port) => { $(el).innerHTML = `${port ? portrait(port) : face(p)}<div class="n"><b>${title(p)}${esc(p.name)} <span class="num">${p.elo} ELO</span></b><small>${taken({ fen: (past() || V.line.at(-1)).fen, custom: O.kind === 'custom' }, c)}</small></div>`; };
  redraw = () => {
    const x = past() || V.line.at(-1), mine = O.you, top = (O.flip ? 'w' : 'b');
    who(top === mine ? '#op' : '#my', me, mine); who(top === mine ? '#my' : '#op', foe, other(mine), bot);
    drawReview({ [O.you]: S.me.name, [other(O.you)]: O.opp }, O.you, true, O.result);
    b.set({ badge: badge(V.i ?? V.line.length - 1), fen: x.fen, flip: O.flip, side: null, last: x.last, check: checkAt(x.fen) }); drawMoves(O.moves, '');
  };
  $('#w-f').onclick = () => { O.flip = !O.flip; redraw(); }; $('#w-x').onclick = () => go('profile');
  redraw();
}

// ---------- puzzle of the day ----------
async function puzzle() {
  const id = seq; view.innerHTML = '<p class="boot">Setting up the puzzle…</p>';
  let p; try { p = await call('puzzle'); } catch (e) { if (id === seq) view.innerHTML = `<p class="boot">${esc(e.message)}</p>`; return; } if (id !== seq) return;
  const side = p.fen.split(' ')[1], pos = new Position(p.fen), mine = [], goal = p.goal === 'win' ? 'Find the only winning move.' : `Checkmate in ${p.goal.slice(4)}.`;
  let done = false, busy = false, miss = 0, last = p.last, say = `${side === 'w' ? 'White' : 'Black'} to move. ${goal}`, arrow = null, mark = null;
  view.innerHTML = `<div class="game"><div class="col"><div class="mid"><div id="bd"></div></div></div><div class="side"><h1>Puzzle of the day</h1><p class="dim">${new Date(p.day + 'T12:00').toLocaleDateString('en', { weekday: 'long', day: 'numeric', month: 'long' })}. Everybody gets the same one.${p.elo ? ` Difficulty: ${p.elo} ELO.` : ''}</p><section class="panel"><p id="z-s" role="status" style="font-size:18px;font-weight:700"></p><p id="z-n"></p><div id="z-b" class="row"></div></section></div></div>`;
  const b = mkBoard($('#bd'), { move: (f, t, k) => guess(f + t + k) });
  const show = () => {
    const me = !done && !busy;
    b.set({ fen: pos.fen(), flip: side === 'b', side, active: me, legal: me ? pos.legal().map(uci) : [], last: last && [last.slice(0, 2), last.slice(2, 4)], check: null, arrows: arrow && [arrow], marks: mark && [mark] });
    $('#z-s').textContent = say; $('#z-n').textContent = p.solved && !done && !mine.length ? 'You already solved this one today. You can play it again.' : p.streak ? `${p.streak} ${p.streak === 1 ? 'day' : 'days'} in a row` : 'Solve one every day to build a streak.';
    $('#z-b').innerHTML = done ? '<button class="btn go grow" id="z-a">Back to Play</button>' : `<button class="btn grow" id="z-h">Hint</button>${miss > 1 ? '<button class="btn grow" id="z-f">Show the move</button>' : ''}`;
    if ($('#z-a')) $('#z-a').onclick = () => go('play');
    if ($('#z-h')) $('#z-h').onclick = () => quiet(act('puzzleHint', { day: p.day, n: mine.length }).then(r => { if (id === seq) { mark = r.from; say = 'Look at this piece.'; show(); } }));
    if ($('#z-f')) $('#z-f').onclick = () => quiet(act('puzzleHint', { day: p.day, n: mine.length, full: true }).then(r => { if (id === seq) { arrow = r.m; say = 'Follow the arrow. This one does not count for your streak.'; show(); } }));
  };
  const play = m => { const all = pos.legal(), k = all.find(x => uci(x) === m); beep(pos.b[(k >> 7) & 127] ? 'take' : 'move'); pos.make(k); last = m; };
  const guess = async m => {
    busy = true; let r; try { r = await act('puzzleTry', { day: p.day, moves: [...mine, m] }); } catch { r = null; } if (id !== seq) return; busy = false;
    if (!r?.ok) { if (r) { miss++; say = 'Not this one. Try again!'; } b.reset(); show(); return; }
    mine.push(m); arrow = mark = null; play(m);
    if (r.done) { done = true; p.streak = r.streak; p.solved = true; say = r.own ? 'Solved! Come back tomorrow for a new one.' : 'That was the answer. Tomorrow there is a new one.'; beep('win'); show(); return; }
    busy = true; say = 'Yes! Keep going.'; show(); setTimeout(() => { if (id !== seq) return; busy = false; play(r.reply); show(); }, 600);
  };
  show();
}

// ---------- lessons with a real coach ----------
let T = null; // the lesson: { m (from the server), board, flip, talk }
const starRow = (n, votes) => (votes ? `<span class="stars" aria-label="${n} of 5 stars">${[1, 2, 3, 4, 5].map(i => `<i class="${i <= Math.round(n) ? 'on' : ''}">★</i>`).join('')} <b class="num">${n}</b> <small>(${votes})</small></span>` : '<span class="dim">No stars yet</span>');
const when = t => (t.days.length || t.parts.length ? `${t.days.length === 7 ? 'Every day' : t.days.join(', ')}${t.parts.length ? `${t.days.length ? ', ' : ''}${t.parts.join(' and ').toLowerCase()}` : ''}` : '');
const chips = (k, l, set) => `<div class="row chips">${l.map(t => `<button type="button" class="btn sm" data-${k}="${t}" aria-pressed="${set.has(t)}">${t}</button>`).join('')}</div>`;
let P = null; // name of the teacher or chat that is open
function coachTab() {
  const id = seq; let code = null, picked = null, days, parts;
  view.innerHTML = `${head('Teachers')}<div class="two"><div class="stack"><div id="c-h" class="stack"></div><h2>Find a teacher</h2><div id="c-l" class="stack"></div></div><div class="stack"><section class="panel" id="c-m"></section><section class="panel" id="c-c"></section></div></div>`;
  const mine = r => { // your own page
    const on = !!r.mine, p = r.page; picked = new Set(r.mine || picked || []); days = new Set(p.days || []); parts = new Set(p.parts || []);
    $('#c-m').innerHTML = `<h2>${on ? 'Your teacher page' : 'Be a coach'}</h2><p class="dim">${on ? 'You are a coach now. Players can ask you for a lesson while you are online.' : 'Make your page. Everybody can see it.'}</p>
      <h3>What can you teach?</h3>${chips('tp', TOPICS, picked)}<h3>When do you have time?</h3>${chips('dy', DAYS, days)}${chips('pt', PARTS, parts)}
      <label>About you as a teacher<textarea id="c-b" rows="3" maxlength="300" placeholder="I love attacks and I explain slowly.">${esc(p.bio || '')}</textarea></label><p class="dim" style="font-size:14px">Do not write your real name, age, school or how to reach you.</p><p class="err" role="alert"></p>
      <button class="btn full go" id="c-on">${on ? 'Save my page' : 'Start coaching for free'}</button>${on ? '<div class="row"><button class="btn grow" id="c-v">See my page</button><button class="btn grow" id="c-off">Stop being a coach</button></div>' : ''}`;
    $('#c-m').onclick = e => {
      for (const [k, set] of [['tp', picked], ['dy', days], ['pt', parts]]) { const b = e.target.closest(`[data-${k}]`); if (b) { const t = b.dataset[k]; set.has(t) ? set.delete(t) : set.add(t); b.setAttribute('aria-pressed', set.has(t)); } }
      const save = v => call('coachMe', { on: v, topics: [...picked], bio: $('#c-b').value, days: [...days], parts: [...parts] }).then(() => { toast(v ? (on ? 'Saved' : 'Your page is online') : 'You are not a coach any more'); was = null; load(); }, x => { if ($('#c-m .err')) $('#c-m .err').textContent = x.message; });
      if (e.target.id === 'c-on') save(true); if (e.target.id === 'c-off') save(false); if (e.target.id === 'c-v') { P = S.me.name; go('teacher'); }
    };
  };
  const own = () => {
    $('#c-c').innerHTML = code ? `<h2>Lesson code</h2><p class="code">${code}</p><p class="dim">Send it to your student. The lesson starts when they join.</p><button class="btn full" id="c-un">Cancel</button>`
      : `<h2>With somebody you know</h2><p class="dim">Here you can also <b>type</b>, use the <b>microphone</b> and share your <b>screen</b>. The coach makes the code.</p><button class="btn full" id="c-mk">I am the coach: make a code</button><form class="row" id="c-f"><input class="grow" id="c-code" style="flex:1 1 130px;width:auto;text-transform:uppercase" placeholder="Code of your coach" aria-label="Lesson code" maxlength="6" autocomplete="off" autocapitalize="characters" spellcheck="false" required><button class="btn sky">Join</button></form>`;
    if (code) $('#c-un').onclick = () => { code = null; quiet(call('lessonUnhost')); own(); };
    else { $('#c-mk').onclick = () => quiet(act('lessonHost').then(r => { code = r.code; if (id === seq) own(); })); $('#c-f').onsubmit = e => { e.preventDefault(); quiet(act('lessonJoin', { code: $('#c-code').value })); }; }
  };
  let was = null;
  const load = () => call('coaches').then(r => {
    if (id !== seq) return; if (was !== String(r.mine)) mine(r); was = String(r.mine);
    $('#c-h').innerHTML = r.chats.length ? `<h2>Your chats</h2><div class="less">${r.chats.map(c => `<button data-ch="${esc(c.name)}" class="${c.fresh ? 'ok' : ''}"><b>${title(c)}${esc(c.name)}</b><span>${esc(c.last)}</span><em>${c.fresh ? 'New' : c.online ? 'Online' : ''}</em></button>`).join('')}</div>` : '';
    $('#c-l').innerHTML = `${r.asked ? `<section class="panel hot"><p><b>You asked ${esc(r.asked)}.</b> Waiting for an answer…</p><button class="btn full" id="c-ua">Stop asking</button></section>` : ''}${r.list.length ? r.list.map(c => `<section class="panel hire">${face(c)}<div><b>${title(c)}${esc(c.name)}</b> <span class="elo num">${c.elo} ELO</span><br>${starRow(c.stars, c.votes)}<p class="dim">${c.topics.map(esc).join(', ')}</p><p class="${c.online ? 'on' : 'dim'}">${c.online ? (c.busy ? 'Online, but busy' : 'Online now') : when(c) || 'Not online'}</p></div><div class="stack"><button class="btn sm ${c.online && !c.busy ? '' : 'sky'}" data-tv="${esc(c.name)}">See page</button>${c.online ? `<button class="btn sm ${c.busy ? '' : 'go'}" data-hire="${esc(c.name)}" ${c.busy || r.asked ? 'disabled' : ''}>${c.busy ? 'Busy' : 'Hire: free'}</button>` : ''}</div></section>`).join('') : `<p class="dim">${r.mine ? 'There are no other teachers yet.' : 'There are no teachers yet. Be the first!'}</p>`}<p class="dim">You both see the same live board. With a coach you do not know, you type in a safe chat with chess words. Never share your address, school or passwords, and never pay anybody.</p>`;
  }, () => {});
  $('#c-l').onclick = e => { const b = e.target.closest('[data-hire]'); if (b) quiet(act('askCoach', { name: b.dataset.hire }).then(load)); if (e.target.id === 'c-ua') quiet(call('unask').then(load)); const v = e.target.closest('[data-tv]'); if (v) { P = v.dataset.tv; go('teacher'); } };
  $('#c-h').onclick = e => { const b = e.target.closest('[data-ch]'); if (b) { P = b.dataset.ch; go('chat'); } };
  own(); load(); timer = setInterval(load, 4000);
}
async function teacherPage() {
  const id = seq; view.innerHTML = '<p class="boot">Loading…</p>'; let t;
  try { t = await call('teacher', { name: P }); } catch (e) { if (id === seq) { toast(e.message); go('coaches'); } return; } if (id !== seq) return;
  const boss = S.me.owner || S.me.mod, again = () => { if (id === seq) go('teacher'); };
  view.innerHTML = `<button class="btn sm" id="k-b" style="margin-bottom:16px">All teachers</button><div class="pf">${face(t)}<div><h1>${title(t)}${esc(t.name)}</h1><p><span class="elo num">${t.elo} ELO</span> · <span class="${t.online ? 'on' : 'dim'}">${t.online ? (t.busy ? 'Online, but busy' : 'Online now') : 'Not online'}</span></p>${starRow(t.stars, t.votes)}</div></div>
    <div class="two"><div class="stack"><section class="panel"><h2>About</h2><p>${esc(t.bio) || '<span class="dim">Nothing written yet.</span>'}</p><p><b>Teaches:</b> ${t.topics.map(esc).join(', ')}</p>${when(t) ? `<p><b>Has time:</b> ${when(t)}</p>` : ''}<p><b>Price:</b> free</p>${t.me ? '' : `<div class="row"><button class="btn go grow" id="k-h" ${t.online && !t.busy ? '' : 'disabled'}>${t.online ? (t.busy ? 'Busy now' : 'Ask for a lesson') : 'Not online now'}</button><button class="btn sky grow" id="k-c">Chat</button></div>`}</section>
    ${t.me ? '' : `<section class="panel"><h2>Your stars</h2>${t.canRate ? `<div class="stars rate" id="k-s">${[1, 2, 3, 4, 5].map(i => `<button data-s="${i}" aria-label="${i} star${i > 1 ? 's' : ''}" class="${i <= t.given ? 'on' : ''}">★</button>`).join('')}</div>` : '<p class="dim">After a lesson with this teacher you can give stars.</p>'}</section>`}</div>
    <div class="stack"><h2>Posts</h2>${t.me ? '<form class="panel" id="k-f"><textarea id="k-t" rows="2" maxlength="240" placeholder="What are you teaching this week?" aria-label="New post" required></textarea><p class="err" role="alert"></p><button class="btn go full">Post</button></form>' : ''}${t.news.length ? t.news.map(n => `<section class="panel"><p style="overflow-wrap:anywhere">${esc(n.text)}</p><div class="row"><span class="dim grow">${new Date(n.at).toLocaleDateString('en', { day: 'numeric', month: 'long' })}</span>${t.me || boss ? `<button class="btn sm" data-n="${n.at}">Remove</button>` : ''}</div></section>`).join('') : '<p class="dim">No posts yet.</p>'}
    ${t.me ? '' : boss ? `<div class="row">${t.flags ? `<span class="err grow">${t.flags} report${t.flags > 1 ? 's' : ''}</span><button class="btn sm" id="k-r">It is fine</button>` : ''}<button class="btn sm" id="k-x">Remove this page</button></div>` : `<button class="btn sm" id="k-r" style="justify-self:start" ${t.flagged ? 'disabled' : ''}>${t.flagged ? 'Reported' : 'Report this page'}</button>`}</div></div>`;
  $('#k-b').onclick = () => go('coaches'); if ($('#k-c')) $('#k-c').onclick = () => go('chat');
  if ($('#k-h')) $('#k-h').onclick = () => quiet(act('askCoach', { name: t.name }).then(() => go('coaches')));
  if ($('#k-s')) $('#k-s').onclick = e => { const b = e.target.closest('[data-s]'); if (b) quiet(act('rateTeacher', { name: t.name, stars: +b.dataset.s }).then(() => { toast('Thank you for the stars!'); again(); })); };
  if ($('#k-f')) $('#k-f').onsubmit = e => { e.preventDefault(); call('teacherPost', { text: $('#k-t').value }).then(again, x => { if ($('#k-f .err')) $('#k-f .err').textContent = x.message; }); };
  view.querySelectorAll('[data-n]').forEach(b => { b.onclick = () => quiet(act('teacherUnpost', { name: t.name, at: +b.dataset.n }).then(again)); });
  if ($('#k-r')) $('#k-r').onclick = () => quiet(act('flagTeacher', { name: t.name }).then(() => { toast(boss ? 'Reports are gone' : 'Thank you. A moderator can look at it.'); again(); }));
  if ($('#k-x')) $('#k-x').onclick = e => { if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = 'Tap again to remove'; return; } quiet(act('clearTeacher', { name: t.name }).then(() => go('coaches'))); };
}
async function chatPage() {
  const id = seq, name = P; view.innerHTML = '<p class="boot">Loading…</p>'; let c;
  try { c = await call('chat', { name }); } catch (e) { if (id === seq) { toast(e.message); go('coaches'); } return; } if (id !== seq) return;
  view.innerHTML = `<div class="stack" style="max-width:640px"><div class="row"><button class="btn sm" id="h-b">All teachers</button><span class="grow"></span><button class="btn sm" id="h-x">Stop this chat</button></div><div class="who" id="h-w"></div><div class="chat big" id="h-l" role="log"></div><form class="row" id="h-f" style="flex-wrap:nowrap"><input class="grow" id="h-i" placeholder="Type a message" aria-label="Type a message" maxlength="300" autocomplete="off"><button class="btn go">Send</button></form><p class="dim" style="font-size:14px">Safe chat: chess words, small talk and moves like Nf3 work. Names, numbers and links do not.</p></div>`;
  const draw = () => {
    $('#h-w').innerHTML = `${face(c.with)}<div class="n"><b>${title(c.with)}${esc(c.with.name)} <span class="num">${c.with.elo} ELO</span></b><small>${c.with.online ? 'Online now' : 'Not online. Your message waits.'}</small></div>`;
    $('#h-l').innerHTML = c.log.map(m => `<p class="${m.mine ? 'mine' : ''}">${esc(m.text)}</p>`).join('') || '<p>Say hello!</p>'; $('#h-l').scrollTop = 1e6; $('#h-f').hidden = $('#h-x').hidden = c.closed; if (c.closed) $('#h-l').insertAdjacentHTML('beforeend', '<p><b>This chat was stopped.</b></p>');
  };
  const load = () => call('chat', { name }).then(r => { if (id === seq) { c = r; draw(); } }, () => {});
  redraw = load; draw();
  $('#h-b').onclick = () => go('coaches');
  $('#h-x').onclick = e => { if (!e.target.dataset.sure) { e.target.dataset.sure = 1; e.target.textContent = 'Tap again to stop'; return; } quiet(act('chatStop', { name }).then(load, load)); };
  $('#h-f').onsubmit = e => { e.preventDefault(); const i = $('#h-i'), text = i.value.trim(); if (!text) return; i.value = ''; act('chatSay', { name, text }).then(load, () => { i.value = text; }); };
}
function lessonTab() {
  if (!T) { go('coaches'); return; }
  const m = T.m, co = m.role === 'coach';
  view.innerHTML = `<div class="game"><div class="col"><div class="who" id="op"></div><div class="mid"><div id="bd"></div></div><div class="who" id="my"></div></div><div class="side"><p class="tip" id="t-s" hidden></p><section class="panel" id="t-v" hidden><video autoplay playsinline muted></video><button class="btn sm full" id="t-full">Make it big</button></section>${m.friends ? '<section class="panel" id="t-t"></section>' : ''}${co ? '<section class="panel" id="t-c"></section><div id="t-w"></div>' : ''}<section class="panel"><h3>Say something</h3><div class="chat" id="t-l" role="log" hidden></div>${'<form class="row" id="t-w2" style="flex-wrap:nowrap"><input class="grow" id="t-i" placeholder="Type a message" aria-label="Type a message" maxlength="300" autocomplete="off"><button class="btn sky">Send</button></form>'}${m.friends ? '' : '<p class="dim" style="font-size:14px">Safe chat: chess words and moves like Nf3 work. Names, numbers and links do not.</p>'}<div class="row say2">${PHRASES.map((p, i) => `<button class="btn sm" data-say="${i}">${p}</button>`).join('')}</div></section><div class="mv" id="t-m"></div><div class="row"><button class="btn grow" id="t-p" aria-pressed="false">Draw an arrow</button><button class="btn grow" id="t-f">Turn the board</button><button class="btn grow" id="t-x">End the lesson</button></div></div></div>`;
  T.board = mkBoard($('#bd'), { pick: q => { const p = T.pick; if (!p) return; p.got.push(q); if (p.got.length < p.want.length) { drawPowers(); return; } T.pick = null; drawLesson(); lessonPower(p.c, p.got); }, move: (a, b, p) => { act('lessonMove', { m: a + b + p }).catch(() => T?.board.reset()); }, draw: l => quiet(call('lessonDraw', { arrows: l })), penDone: () => { $('#t-p').setAttribute('aria-pressed', false); $('#t-p').textContent = 'Draw an arrow'; } });
  $('.say2').onclick = e => { const b = e.target.closest('[data-say]'); if (b) quiet(act('lessonSay', { i: +b.dataset.say })); };
  if ($('#t-w2')) $('#t-w2').onsubmit = e => { e.preventDefault(); const i = $('#t-i'), text = i.value.trim(); if (!text) return; i.value = ''; act('lessonText', { text }).catch(() => { i.value = text; }); };
  $('#t-p').onclick = () => { T.board.pen = !T.board.pen; $('#t-p').setAttribute('aria-pressed', T.board.pen); $('#t-p').textContent = T.board.pen ? 'Now drag over the board' : 'Draw an arrow'; };
  $('#t-f').onclick = () => { T.flip = !T.flip; drawLesson(); };
  $('#t-x').onclick = () => ask('<div class="stack"><h2>End the lesson?</h2><div class="row"><button class="btn go grow" id="y">End it</button><button class="btn grow" data-x>Go on</button></div></div>', () => { $('#y').onclick = () => { dlg.close(); quiet(act('lessonEnd')); }; });
  $('#t-full').onclick = () => $('#t-v video').requestFullscreen?.().catch(() => {});
  drawLesson(); drawTalk(); if (co) call('lessonPowers').then(r => { if (T) { T.powers = r.cheats; drawPowers(); } }, () => {});
}
function drawLesson() {
  const m = T.m, turn = m.fen.split(' ')[1], low = m.role, who = (el, r) => { const p = m[r]; $(el).innerHTML = `${face(p)}<div class="n"><b>${title(p)}${esc(p.name)} <span class="num">${p.elo} ELO</span></b><small>${r === 'coach' ? 'Coach' : 'Student'}${r !== m.role && !m.here ? ' · disconnected' : ''}</small></div>`; };
  who('#op', low === 'coach' ? 'student' : 'coach'); who('#my', low);
  if (T.fen !== m.fen) T.hint = null; const h = T.hint; // hints of the coach's own menu are never sent to the student
  T.board.set({ pick: !!T.pick, picked: T.pick?.got, fen: m.fen, flip: !!T.flip, side: turn, active: m.legal.length > 0, legal: m.legal, last: m.last, check: m.check, arrows: [...m.arrows.filter(a => a.slice(0, 2) !== a.slice(2)), ...h?.arrows || []], marks: [...m.arrows.filter(a => a.slice(0, 2) === a.slice(2)).map(a => a.slice(0, 2)), ...h?.marks || []] });
  if (T.fen !== m.fen) { T.board.own = []; T.board.marks(); if (T.fen) beep('move'); T.fen = m.fen; }
  if (T.turn !== turn) { T.turn = turn; if (T.powers) drawPowers(); }
  const log = $('#t-l'); if (m.chat.length && log.dataset.n !== String(m.said?.n)) { log.dataset.n = m.said?.n; log.hidden = false; log.innerHTML = m.chat.map(c => `<p class="${c.by === S.me.name ? 'mine' : ''}"><b>${esc(c.by)}</b> ${esc(c.text)}</p>`).join(''); log.scrollTop = 1e6; }
  if (m.said && m.said.n !== T.said) { T.said = m.said.n; $('#t-s').hidden = false; $('#t-s').textContent = `${m.said.by}: ${m.said.text}`; }
  $('#t-m').innerHTML = m.moves.length ? m.moves.map((x, i) => `${i % 2 ? '' : `<i class="num">${i / 2 + 1}.</i>`}<span class="${i === m.moves.length - 1 ? 'now' : ''}">${esc(x)}</span>`).join('') : `<p class="dim">${m.role === 'coach' ? 'Move the pieces of both colours to show something.' : m.may ? 'Your coach lets you move now.' : 'Watch your coach.'}</p>`; $('#t-m').scrollTop = 1e6;
  const c = $('#t-c'); if (c) {
    c.innerHTML = `<h3>For the coach</h3>${seg('may', { 0: 'Only I move', 1: 'Student moves too' }, m.may ? '1' : '0')}<div class="row"><button class="btn sm grow" data-lc="back">Move back</button><button class="btn sm grow" data-lc="new">New board</button><button class="btn sm grow" data-lc="own">My boards</button></div>`;
    onSeg(c, 'may', v => quiet(act('lessonMay', { on: v === '1' })));
    c.onclick = e => { const k = e.target.closest('[data-lc]')?.dataset.lc; if (k === 'back') quiet(act('lessonBack')); if (k === 'new') quiet(act('lessonBoard', {})); if (k === 'own') quiet(call('boards').then(r => ask(`<div class="stack"><h2>Your boards</h2>${r.boards.length ? r.boards.map((b, i) => `<button class="btn full" data-bi="${i}">${esc(b.name)}</button>`).join('') : '<p>You have no boards yet. Make them in the Editor.</p>'}<button class="btn full" data-x>Close</button></div>`, d => { d.onclick = x => { const b = x.target.closest('[data-bi]'); if (b) { d.close(); quiet(act('lessonBoard', { fen: r.boards[b.dataset.bi].fen })); } }; }))); };
  }
}
// The menu of Drift and moderators while they coach. When a window is shared it
// leaves this page, because the student could see it here. It goes to a small
// window of its own, and hints become text there instead of arrows on the board.
const hideMenu = () => !!T?.talk?.screen && T.talk.surface !== 'browser';
async function lessonPower(c, sq) {
  const say = t => { if (hideMenu()) { T.note = t; drawPowers(); } else toast(t); }, fen = T.m.fen;
  try {
    const r = await call('lessonCheat', { id: c.id, sq }); if (!T) return; const list = r.arrows?.map(a => sanOf(fen, a)).join(', ') || r.marks?.join(', ');
    if (hideMenu()) say(list || r.text || `${c.name}: done`); else { T.hint = r.arrows || r.marks ? { arrows: r.arrows, marks: r.marks } : null; if (S.tab === 'lesson') drawLesson(); say(r.text || `${c.name}: done`); }
  } catch (e) { say(e.message); }
}
function drawPowers() {
  const el = $('#t-w'); if (!el || !T) return; const hide = hideMenu();
  if (!T.powers) { el.innerHTML = ''; return; }
  if (!hide) { T.win?.close(); T.win = null; }
  if (hide && T.hint) { T.hint = null; drawLesson(); }
  if (hide && (!T.win || T.win.closed)) { el.innerHTML = '<button class="btn sm full" id="t-o">Open my window</button>'; $('#t-o').onclick = () => {
    const w = T.win = window.open('', 'chessit-coach', 'popup,width=380,height=640'); if (!w) { toast('Allow pop-ups for this site first.'); return; }
    w.document.title = 'ChessIt'; w.document.head.innerHTML = `<link rel="stylesheet" href="${new URL('css/app.css', location.href)}">`; w.document.body.style.cssText = 'padding:12px;height:auto'; drawPowers();
  }; return; }
  if (hide) el.innerHTML = '';
  const box = hide ? T.win.document.body : el, p = T.pick, turn = T.m.fen.split(' ')[1] === 'w' ? 'White' : 'Black', top = $('.list', box)?.scrollTop || 0;
  box.innerHTML = `<div class="cheats"><div class="row"><h2 style="margin-right:auto">Cheats</h2><span class="dim">Only you see this</span></div>${p ? `<div class="tip"><span>${esc(p.c.name)}: tap ${WANT[p.want[p.got.length]]}</span><button class="btn sm" data-no>Cancel</button></div>` : ''}${hide && T.note ? `<div class="tip"><span>${esc(T.note)}</span></div>` : ''}<p class="dim">“Your” pieces are the ones of the side to move: ${turn}.</p><div class="list">${[...new Set(T.powers.map(c => c.group))].map(k => `<div><h3>${k}</h3><div class="cg">${T.powers.filter(c => c.group === k).map(c => `<button class="ch" data-i="${c.id}">${esc(c.name)}${c.info ? `<span>${esc(c.info)}</span>` : ''}</button>`).join('')}</div></div>`).join('')}<div><h3>Student</h3><div class="cg">${[['nopic', 'Remove picture'], ['kick', 'Kick'], ['ban', 'Ban']].map(([k, n]) => `<button class="ch" data-md="${k}">${n}</button>`).join('')}</div></div></div></div>`;
  $('.list', box).scrollTop = top;
  box.onclick = e => {
    if (e.target.closest('[data-no]')) { T.pick = null; drawPowers(); drawLesson(); return; }
    const md = e.target.closest('[data-md]'), b = e.target.closest('[data-i]');
    if (md) { if (!md.dataset.sure) { md.dataset.sure = 1; md.classList.add('sure'); md.textContent = 'Tap again'; return; } T.win?.close(); quiet(act('lessonModerate', { act: md.dataset.md }).then(r => toast(r.text))); return; }
    if (!b) return; const c = T.powers.find(x => x.id === b.dataset.i);
    if (c.need) { T.pick = { c, want: [].concat(c.need), got: [] }; drawPowers(); drawLesson(); } else lessonPower(c, []);
  };
}
function drawTalk() {
  const el = $('#t-t'); if (!el || !T) return; const t = T.talk, v = T.voice, share = !!navigator.mediaDevices?.getDisplayMedia, me = T.m.role, them = me === 'coach' ? 'student' : 'coach', name = esc(T.m[them].name), theirs = T.m.mic[them];
  el.innerHTML = `<h3>Microphone and screen</h3><div class="row"><button class="btn sm grow ${v?.on_ ? 'go' : ''}" id="t-mic">${v?.on_ ? 'Turn off microphone' : 'Turn on microphone'}</button>${share ? `<button class="btn sm grow ${t?.screen ? 'go' : ''}" id="t-scr">${t?.screen ? 'Stop sharing screen' : 'Share my screen'}</button>` : ''}</div>
    <div class="lev"><span>You</span><i><b id="t-l1"></b></i><small>${v?.on_ ? 'on' : 'off'}</small><span>${name}</span><i><b id="t-l2"></b></i><small>${theirs ? 'on' : 'off'}</small></div>${v?.blocked && theirs ? `<button class="btn sky full" id="t-hear">Tap here to hear ${name}</button>` : ''}
    <p class="dim">${T.micErr ? esc(T.micErr) : t?.state === 'failed' ? 'The screen cannot be shared on this network. Try another wifi.' : v?.on_ ? 'Say something: the bar next to “You” must move.' : 'Only turn these on with somebody you really know. Everything on a shared screen can be seen.'}</p>`;
  $('#t-mic').onclick = async () => {
    T.voice ||= newVoice(); const x = T.voice; T.micErr = '';
    if (x.on_) { x.stop(); quiet(call('lessonMic', { on: false })); return; }
    $('#t-mic').disabled = true;
    try { await x.start(); await call('lessonMic', { on: true }); } catch (e) {
      T.micErr = { NotAllowedError: 'Your browser blocks the microphone. Tap the lock or the camera sign next to the web address, allow the microphone, and try again. On a phone, also look in the settings of your browser.', NotFoundError: 'No microphone found. Plug one in and try again.', NotReadableError: 'Another app is using your microphone. Close it and try again.' }[e.name] || `The microphone does not start here (${e.name || 'error'}). Try Chrome, Edge or Safari.`;
    }
    drawTalk();
  };
  if ($('#t-scr')) $('#t-scr').onclick = () => { T.talk ||= newTalk(); T.talk.toggle().catch(e => toast(e.name === 'NotAllowedError' ? 'Screen sharing was stopped.' : /tab or one window/.test(e.message) ? e.message : 'This does not work on this device.')); };
  if ($('#t-hear')) $('#t-hear').onclick = () => v.hear();
  const pane = $('#t-v'), vid = $('video', pane); pane.hidden = !t?.seen; if (vid.srcObject !== (t?.seen || null)) { vid.srcObject = t?.seen || null; if (t?.seen) vid.play().catch(() => {}); }
}
const bar = (id, v) => { const b = $(id); if (b) b.style.width = Math.min(100, Math.sqrt(v) * 190) + '%'; };
let fade = 0;
const newVoice = () => new Voice(a => quiet(call('voice', { a })), { change: () => { if (S.tab === 'lesson') drawTalk(); }, level: (mine, theirs) => { if (mine !== null) bar('#t-l1', mine); if (theirs !== null) { bar('#t-l2', theirs); clearTimeout(fade); fade = setTimeout(() => bar('#t-l2', 0), 250); } } });
const newTalk = () => new Talk(T.m.role === 'student', data => quiet(call('signal', { data })), { careful: () => !!T?.powers, change: () => { if (S.tab === 'lesson') { drawTalk(); if (hideMenu() !== T?.wasHid) { T.wasHid = hideMenu(); drawPowers(); } } } });
function lessonNews(m) {
  if (m.t === 'dm') { if (S.tab === 'chat' && P === m.from) redraw(); else { beep('start'); toast(`New message from ${m.from}. Look under Learn, Teachers.`); } }
  if (m.t === 'ask') { beep('start'); ask(`<div class="stack"><h2>Somebody wants a lesson</h2><div class="chosen" style="grid-template-columns:60px 1fr;min-height:0">${face(m.from)}<div><b>${title(m.from)}${esc(m.from.name)}</b><br><span class="elo num">${m.from.elo} ELO</span></div></div><div class="row"><button class="btn go grow" id="y">Start the lesson</button><button class="btn grow" id="n">No time now</button></div></div>`, () => { const say = yes => { dlg.close(); quiet(act('answerAsk', { name: m.from.name, yes })); }; $('#y').onclick = () => say(true); $('#n').onclick = () => say(false); }); }
  if (m.t === 'askGone' && $('#n')) dlg.close();
  if (m.t === 'askEnd') { toast(m.why); if (S.tab === 'coaches') go('coaches'); }
  if (m.t === 'lesson') { const fresh = T?.m.id !== m.id; if (fresh) { T?.talk?.close(); T?.voice?.close(); T = { m }; S.queue = S.room = null; if (dlg.open) dlg.close(); beep('start'); go('lesson'); } else { const old = T.m.mic; T.m = m; if (T.voice?.on_ && !m.mic[m.role] && old[m.role]) quiet(call('lessonMic', { on: true })); /* back after a lost connection */ if (S.tab === 'lesson') { drawLesson(); if (String(Object.values(old)) !== String(Object.values(m.mic))) drawTalk(); } } }
  if (m.t === 'voice' && T?.m.friends) { T.voice ||= newVoice(); T.voice.play(m.a); }
  if (m.t === 'signal' && T?.m.friends) { T.talk ||= newTalk(); T.talk.take(m.data); }
  if (m.t === 'lessonEnd') { T?.win?.close(); T?.talk?.close(); T?.voice?.close(); T = null; toast(m.why); if (S.tab === 'lesson') go('coaches'); }
}

// ---------- clubs ----------
function clubTab() {
  const id = seq; let q = '', open = null, was = null;
  view.innerHTML = `${head('Clubs')}<div class="two"><div class="stack" id="u-m"></div><div class="stack"><h2>Most popular clubs</h2><input id="u-q" type="search" placeholder="Search a club or a tag" aria-label="Search a club" maxlength="30" autocomplete="off"><div id="u-l" class="stack"></div></div></div>`;
  const page = c => `<section class="panel"><h2>${title({ club: c.tag })}${esc(c.name)}</h2>${c.about ? `<p style="overflow-wrap:anywhere">${esc(c.about)}</p>` : ''}<div class="row" style="gap:26px"><div class="stat"><b class="num">${c.elo}</b><span>average ELO</span></div><div class="stat"><b class="num">${c.count}</b><span>member${c.count === 1 ? '' : 's'}</span></div></div><p class="dim">Leader: ${esc(c.leader || '–')}</p>
    ${c.mine ? '<button class="btn full" data-u="leave">Leave this club</button>' : S.me.inClub ? '<p class="dim">Leave your own club first if you want to join.</p>' : `<button class="btn go full" data-u="join" data-id="${c.id}">Join this club</button>`}${c.canClose ? `<button class="btn sm" data-u="close" data-id="${c.id}">Close this club for everybody</button>` : ''}${c.mine ? '' : '<button class="btn sm" data-u="back">Back</button>'}</section>
    <div class="tbl">${c.members.map((m, i) => `<div style="grid-template-columns:30px minmax(0,1fr) auto auto"><span class="num">${i + 1}</span><b class="nm">${face(m)}${title({ ...m, club: null })}${esc(m.name)}</b><span class="${m.online ? 'on' : 'dim'}">${m.lead ? 'Leader' : m.online ? 'Online' : ''}</span>${c.lead && !m.lead ? `<button class="btn sm" data-u="kick" data-n="${esc(m.name)}">Remove</button>` : `<b class="num">${m.elo}</b>`}</div>`).join('')}</div>`;
  const make = () => `<form class="panel" id="u-f"><h2>Start your own club</h2><label>Name of the club<input id="u-n" maxlength="30" placeholder="The Flying Knights" autocomplete="off" required></label><label>Club tag, 2 to 5 letters<input id="u-t" maxlength="5" placeholder="FLY" autocomplete="off" autocapitalize="characters" style="text-transform:uppercase" required></label><label>About your club<textarea id="u-a" rows="2" maxlength="200" placeholder="We love attacks. Everybody is welcome!"></textarea></label><p class="err" role="alert"></p><button class="btn go full">Create club</button><p class="dim">The tag shows next to the name of every member. You can hide yours in your profile.</p></form>`;
  const load = async () => {
    const s = q; let r, o; try { r = await call('clubs', { q }); o = open && await call('club', { id: open }).catch(() => { open = null; }); } catch { return; } if (id !== seq || s !== q) return;
    const html = o ? page(o) : r.mine ? page(r.mine) : make(); if (html !== was) { was = html; $('#u-m').innerHTML = html; if ($('#u-f')) $('#u-f').onsubmit = send; }
    $('#u-l').innerHTML = r.list.length ? r.list.map((c, i) => `<button class="panel club" data-o="${c.id}"><span class="rank num">${i + 1}</span><span><b>${title({ club: c.tag })}${esc(c.name)}</b><br><span class="dim">${c.count} member${c.count === 1 ? '' : 's'}</span></span><span class="stat"><b class="num">${c.elo}</b><span>avg ELO</span></span></button>`).join('') : `<p class="dim">${q ? 'No club found.' : 'There are no clubs yet. Start the first one!'}</p>`;
  };
  const send = e => { e.preventDefault(); call('makeClub', { name: $('#u-n').value, tag: $('#u-t').value, about: $('#u-a').value }).then(() => { toast('Your club is open!'); load(); }, x => { if ($('#u-f .err')) $('#u-f .err').textContent = x.message; }); };
  $('#u-q').oninput = e => { q = e.target.value.trim(); load(); };
  $('#u-l').onclick = e => { const b = e.target.closest('[data-o]'); if (b) { open = b.dataset.o; load().then(() => { if (innerWidth < 900) window.scrollTo(0, 0); }); } };
  $('#u-m').onclick = e => {
    const b = e.target.closest('[data-u]'); if (!b) return; const k = b.dataset.u; if (k === 'back') { open = null; load(); return; }
    if (k !== 'join' && !b.dataset.sure) { b.dataset.sure = 1; b.textContent = 'Tap again'; return; }
    const go2 = { join: ['joinClub', { id: b.dataset.id }, 'Welcome to the club!'], leave: ['leaveClub', {}, 'You left the club'], close: ['closeClub', { id: b.dataset.id }, 'The club is closed'], kick: ['kickClub', { name: b.dataset.n }, 'Removed'] }[k];
    quiet(act(go2[0], go2[1]).then(() => { toast(go2[2]); open = null; was = null; return load(); }));
  };
  load(); timer = setInterval(load, 8000);
}

// ---------- gambits and tricks made by players ----------
function postTab() {
  const id = seq; let q = '', list = [];
  view.innerHTML = `${head('Made by players')}<button class="btn go full" id="p-n" style="margin-bottom:14px">Post your own</button><input id="p-q" type="search" placeholder="Search a gambit or a player" aria-label="Search"><div id="p-l" class="stack" style="margin-top:14px"></div>`;
  const draw = () => {
    const hit = list.filter(p => !q || plain(`${p.name} ${p.by.name} ${p.kind}`).includes(plain(q)));
    $('#p-l').innerHTML = hit.length ? hit.map(p => `<section class="panel post">${face(p.by)}<div><b>${esc(p.name)}</b><p class="dim">${p.kind} for ${p.side === 'w' ? 'White' : 'Black'} by ${title(p.by)}${esc(p.by.name)}</p><p>${esc(p.idea)}</p>${p.flags ? `<p class="err">${p.flags} report${p.flags > 1 ? 's' : ''}</p>` : ''}</div><div class="row"><button class="btn sm sky grow" data-pl="${p.id}">Learn it</button>${p.mine || S.me.owner || S.me.mod ? `<button class="btn sm" data-pd="${p.id}">Remove</button>` : ''}${p.mine ? '' : S.me.owner || S.me.mod ? (p.flags ? `<button class="btn sm" data-pf="${p.id}">It is fine</button>` : '') : `<button class="btn sm" data-pf="${p.id}" ${p.flagged ? 'disabled' : ''}>${p.flagged ? 'Reported' : 'Report'}</button>`}</div></section>`).join('') : `<p class="dim">${q ? 'Nothing found.' : 'Nobody has posted anything yet. Be the first!'}</p>`;
  };
  const load = () => call('posts').then(r => { if (id === seq) { list = r.list; draw(); } }, () => {});
  $('#p-n').onclick = newPost; $('#p-q').oninput = e => { q = e.target.value.trim(); draw(); }; load();
  $('#p-l').onclick = e => {
    const l = e.target.closest('[data-pl]'), d = e.target.closest('[data-pd]'), f = e.target.closest('[data-pf]');
    if (l) { const p = list.find(x => x.id === l.dataset.pl); lesson({ ...p, key: p.line.length }); }
    if (d) { if (!d.dataset.sure) { d.dataset.sure = 1; d.textContent = 'Tap again'; return; } quiet(act('delPost', { id: d.dataset.pd }).then(load)); }
    if (f) quiet(act('flagPost', { id: f.dataset.pf }).then(() => { if (!S.me.owner && !S.me.mod) toast('Thank you. A moderator can look at it.'); load(); }));
  };
}
function newPost() {
  clear(); S.tab = 'posts'; const p = new Position(), line = [], sans = []; let side = 'w', kind = 'Gambit';
  view.innerHTML = `<div class="game"><div class="col"><div class="mid"><div id="bd"></div></div></div><div class="side"><h1 style="font-size:26px">Post your own</h1><section class="panel"><p>Play the moves of <b>both</b> colours on the board.</p><div class="mv" id="mv"></div><div class="row"><button class="btn sm grow" id="n-b">Move back</button><button class="btn sm grow" id="n-c">Start again</button></div></section>
    <form class="panel" id="n-f">${seg('nk', { Gambit: 'Gambit', Attack: 'Attack', Defence: 'Defence', Trick: 'Trick' }, kind)}${seg('ns', { w: 'For White', b: 'For Black' }, side)}<label>Name<input id="n-t" maxlength="40" placeholder="My Rocket Gambit" autocomplete="off" required></label><label>What is the idea?<textarea id="n-i" maxlength="240" rows="3" placeholder="Give a pawn and attack the king fast." required></textarea></label><p class="err" role="alert"></p><button class="btn go full">Post it</button><p class="dim">Everybody can see it with your username. Do not write your real name or how to reach you.</p></form><button class="btn full" id="n-x">Cancel</button></div></div>`;
  const b = mkBoard($('#bd'), { move: (f, t, k) => { const all = p.legal(), m = all.find(x => uci(x) === f + t + k); if (m === undefined || line.length > 59) { b.reset(); return; } sans.push(p.san(m, all)); p.make(m); line.push(f + t + k); beep(sans.at(-1).includes('x') ? 'take' : 'move'); show(); } });
  const show = () => {
    const last = line.at(-1); b.set({ fen: p.fen(), flip: side === 'b', side: p.turn > 0 ? 'w' : 'b', active: true, legal: p.legal().map(uci), last: last ? [last.slice(0, 2), last.slice(2, 4)] : null, check: checkAt(p.fen()) });
    $('#mv').innerHTML = sans.map((m, i) => `${i % 2 ? '' : `<i class="num">${i / 2 + 1}.</i>`}<span class="${i === sans.length - 1 ? 'now' : ''}">${esc(m)}</span>`).join('') || '<p class="dim">Your moves appear here.</p>'; $('#mv').scrollTop = 1e6;
  };
  const back = n => { const keep = line.slice(0, n); p.load(START); line.length = sans.length = 0; for (const x of keep) { const all = p.legal(), m = all.find(k => uci(k) === x); sans.push(p.san(m, all)); p.make(m); line.push(x); } show(); };
  $('#n-b').onclick = () => back(Math.max(0, line.length - 1)); $('#n-c').onclick = () => back(0); $('#n-x').onclick = () => go('posts');
  onSeg(view, 'nk', v => { kind = v; }); onSeg(view, 'ns', v => { side = v; show(); });
  $('#n-f').onsubmit = async e => { e.preventDefault(); $('#n-f .err').textContent = ''; try { await call('addPost', { name: $('#n-t').value, idea: $('#n-i').value, kind, side, line }); go('posts'); toast('Posted! Everybody can learn it now.'); } catch (x) { if ($('#n-f .err')) $('#n-f .err').textContent = x.message; } };
  show(); window.scrollTo(0, 0);
}

// ---------- learn ----------
let done = new Set(), L = { coach: '', q: '' };
const short = o => o.name.replace(/^.*?: /, '');
const whoText = o => o.by ? `${o.kind} by ${o.by.name}` : `${o.named ? 'Named after' : 'Played by'} ${o.who}`;
// Search that forgives small typing mistakes ("ailien" finds Alien).
const plain = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
function typos(a, b) { // how many letters differ
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) { const n = [i]; for (let k = 1; k <= b.length; k++) n[k] = Math.min(row[k] + 1, n[k - 1] + 1, row[k - 1] + (a[i - 1] !== b[k - 1])); row = n; }
  return row[b.length];
}
function findLessons(q, group) {
  const pool = OPENINGS.filter(o => !group || o.group === group), words = plain(q).split(/\s+/).filter(Boolean), text = o => plain(o.name + ' ' + o.who);
  const exact = pool.filter(o => words.every(w => text(o).includes(w)));
  if (exact.length || !words.length) return exact;
  return pool.filter(o => { const t = text(o), list = t.split(/[^a-z0-9]+/); return words.every(w => t.includes(w) || (w.length > 3 && list.some(x => x.length > 3 && typos(w, x) <= (w.length > 6 ? 2 : 1)))); });
}
function learn() {
  const id = seq;
  view.innerHTML = `${head('Learn')}<div id="ln"></div>`;
  const draw = () => {
    const c = coachById(L.coach), n = done.size, star = OPENINGS.find(o => o.name.endsWith('Alien Gambit'));
    $('#ln').innerHTML = `<p style="margin-bottom:6px">${n} of ${OPENINGS.length} lessons learned</p><div class="bar"><i style="width:${n / OPENINGS.length * 100}%"></i></div>
    ${ONLINE ? `<button class="star" id="l-real">${portrait({ set: 'club', piece: 'K' })}<b>Teachers</b><span>Learn with a real player, or be a teacher yourself.</span></button>` : ''}
    <button class="star" id="l-own">${portrait({ set: 'demonic', piece: 'N' })}<b>Made by players</b><span>Post your own gambit or trick, and learn the ones of others.</span></button>
    <button class="star" data-l="${star.id}">${portrait({ set: 'aliens', piece: 'N' })}<b>Alien Gambit</b><span>${esc(whoText(star))}. ${esc(star.idea)}</span></button>
    <div class="coaches">${COACHES.map(x => { const all = OPENINGS.filter(o => o.group === x.group); return `<button class="coach" data-c="${x.id}" aria-pressed="${x.id === L.coach}">${portrait(x)}<b>${x.name}</b><span>${x.topic}</span><small class="num">${all.filter(o => done.has(o.id)).length} of ${all.length}</small></button>`; }).join('')}</div>
    ${c ? `<section class="panel cp"><p>“${c.say}”</p><div class="row"><button class="btn go grow" data-play="w">Play White with ${c.name.slice(6)}</button><button class="btn grow" data-play="b">Play Black with ${c.name.slice(6)}</button></div><p class="dim">Your coach comments on every move, gives hints and lets you take moves back.</p></section>` : ''}
    <input id="l-q" type="search" placeholder="Search a gambit or a player" aria-label="Search lessons" value="${esc(L.q)}"><div id="l-list"></div>`;
    list(findLessons(L.q, c?.group));
    $('#l-q').oninput = e => { L.q = e.target.value; list(findLessons(L.q, c?.group)); };
  };
  const list = hit => { $('#l-list').innerHTML = hit.length ? `<div class="less">${hit.map(o => `<button data-l="${o.id}" class="${done.has(o.id) ? 'ok' : ''}"><b>${esc(o.name)}</b><span>${esc(whoText(o))}</span><em>${done.has(o.id) ? 'Learned' : o.side === 'w' ? 'White' : 'Black'}</em></button>`).join('')}</div>` : '<p class="dim">No lesson found. Try another name.</p>'; };
  draw();
  $('#ln').onclick = e => {
    if (e.target.closest('#l-real')) { go('coaches'); return; }
    if (e.target.closest('#l-own')) { go('posts'); return; }
    const c = e.target.closest('[data-c]'), l = e.target.closest('[data-l]'), p = e.target.closest('[data-play]');
    if (c) { L.coach = L.coach === c.dataset.c ? '' : c.dataset.c; draw(); }
    if (l) lesson(OPENINGS.find(o => o.id === l.dataset.l));
    if (p) { const d = { coach: 1, id: L.coach, color: p.dataset.play }; quiet(act('coach', d).then(() => { S.last = d; })); }
  };
  call('lessons').then(r => { done = new Set(r.learned); if (id === seq) draw(); }, () => {});
}
function lesson(o) {
  clear(); const c = COACHES.find(x => x.group === o.group), fens = [START], sans = [], p = new Position();
  for (const m of o.line) { const all = p.legal(), k = all.find(x => uci(x) === m); sans.push(p.san(k, all)); p.make(k); fens.push(p.fen()); }
  const end = o.line.length; let i = 0, mode = 'watch', miss = 0, say = '', tm = 0; const id = seq;
  view.innerHTML = `<div class="game"><div class="col"><div class="mid"><div id="bd"></div></div></div><div class="side"><button class="btn sm" id="bk" style="justify-self:start">${o.by ? 'Made by players' : 'All lessons'}</button><div><h1 style="font-size:26px">${esc(o.name)}</h1><p class="elo" style="font-weight:700;margin-top:4px">${esc(whoText(o))}</p></div><section class="panel"><div class="says">${o.by ? face(o.by) : portrait(c)}<p id="ls" role="status"></p></div></section><div id="lc" class="stack"></div><div class="mv" id="mv"></div></div></div>`;
  const b = mkBoard($('#bd'), { move: (f, t, k) => guess(f + t + k) });
  const mine = () => (i % 2 === 0 ? 'w' : 'b') === o.side;
  const show = () => {
    const q = new Position(fens[i]), me = mode === 'try' && i < end && mine();
    b.set({ fen: fens[i], flip: o.side === 'b', side: o.side, active: me, legal: me ? q.legal().map(uci) : [], last: i ? [o.line[i - 1].slice(0, 2), o.line[i - 1].slice(2, 4)] : null, arrows: me && miss > 1 ? [o.line[i]] : mode === 'watch' && i < end ? [o.line[i]] : null });
    $('#ls').textContent = say || (i === 0 ? `${o.idea} Press Next to see the moves.` : `${explain(fens[i - 1], o.line[i - 1])}${i === o.key ? ` That is the ${short(o)}! ${o.idea}` : i > o.key ? ' This is a good way to go on.' : ''}`);
    $('#mv').innerHTML = sans.map((m, k) => (mode === 'try' && k >= i ? '' : `${k % 2 ? '' : `<i class="num">${k / 2 + 1}.</i>`}<span class="${k === i - 1 ? 'now' : k >= o.key ? 'dim' : ''}" data-k="${k + 1}">${esc(m)}</span>`)).join('') || '<p class="dim">Your moves appear here.</p>';
    const last = !p.legal().length;
    $('#lc').innerHTML = mode === 'watch' ? `<div class="steps"><button class="btn" data-g="0" aria-label="First move" ${i ? '' : 'disabled'}>«</button><button class="btn" data-g="${i - 1}" aria-label="Move back" ${i ? '' : 'disabled'}>‹</button><button class="btn sky" data-g="${i + 1}" ${i < end ? '' : 'disabled'}>Next ›</button></div><button class="btn go full" data-a="try">Practise it yourself</button><button class="btn full" data-a="vs">Play it against a bot</button>`
      : `${i === end ? `<button class="btn go full" data-a="next">${o.by ? 'More by players' : 'Next lesson'}</button><button class="btn full" data-a="vs">Play it against a bot</button><button class="btn full" data-a="try">Practise again</button>` : '<button class="btn full" data-a="hint">Show me the move</button>'}<button class="btn full" data-a="watch">Watch it again</button>`;
  };
  const reply = () => { clearTimeout(tm); if (mode === 'try' && i < end && !mine()) tm = setTimeout(() => { if (id !== seq || mode !== 'try') return; i++; beep(sans[i - 1].includes('x') ? 'take' : 'move'); if (i === end) finish(); show(); }, 550); };
  const finish = () => { say = `Well done! You know the ${short(o)} now.`; beep('win'); if (!o.by && !done.has(o.id)) { done.add(o.id); quiet(act('learned', { id: o.id })); } };
  const guess = m => {
    if (m !== o.line[i]) { miss++; say = miss > 1 ? 'Not this one. Follow the arrow.' : `Not the move of this lesson. Look at your ${pieceName(b.map[o.line[i].slice(0, 2)]).split(' ')[1]}.`; b.reset(); show(); return; }
    say = `Yes! ${explain(fens[i], m)}`; miss = 0; i++; beep(sans[i - 1].includes('x') ? 'take' : 'move'); if (i === end) finish(); show(); reply();
  };
  const start = m => { mode = m; i = 0; miss = 0; say = m === 'try' ? `You play ${o.side === 'w' ? 'White' : 'Black'}. Play the moves of the ${short(o)}.` : ''; show(); reply(); };
  $('#bk').onclick = () => { clearTimeout(tm); go(o.by ? 'posts' : 'learn'); };
  $('.side').addEventListener('click', e => {
    const g = e.target.closest('[data-g]'), a = e.target.closest('[data-a]')?.dataset.a, k = e.target.closest('[data-k]');
    if (g || (k && mode === 'watch')) { const n = +(g ? g.dataset.g : k.dataset.k); if (n > i) beep('move'); i = n; say = ''; show(); }
    if (a === 'try' || a === 'watch') start(a);
    if (a === 'hint') { miss = 2; say = 'Follow the arrow.'; show(); }
    if (a === 'vs') botDialog(BOTS.reduce((x, y) => (Math.abs(y.elo - S.me.elo) < Math.abs(x.elo - S.me.elo) ? y : x)), undefined, other(o.side), o);
    if (a === 'next' && o.by) { clearTimeout(tm); go('posts'); return; }
    if (a === 'next') { const g2 = OPENINGS.filter(x => x.group === o.group), at = g2.indexOf(o); lesson([...g2.slice(at + 1), ...g2.slice(0, at)].find(x => !done.has(x.id)) || g2[(at + 1) % g2.length]); }
  });
  show(); window.scrollTo(0, 0);
}

// ---------- tournaments ----------
async function cups() {
  const id = seq; view.innerHTML = `${head('Cups')}<div id="tb"></div>`;
  if (!ONLINE) { $('#tb').innerHTML = soon('Two online tournaments every day, with a cup for the winner. The cups you win will show on your profile.'); return; }
  let data, skew = 0;
  const left = ms => { const m = Math.max(0, Math.ceil(ms / 1000)), h = m / 3600 | 0; return h ? `${h} h ${(m % 3600) / 60 | 0} min` : `${m / 60 | 0}:${String(m % 60).padStart(2, '0')}`; };
  const draw = () => {
    if (id !== seq || !data) return;
    $('#tb').innerHTML = `<p class="dim" style="margin-bottom:14px">Two online tournaments every day, 45 minutes each. A win is 2 points, a draw is 1. Most points takes the cup.</p><div class="two">${data.tours.map(t => {
      const d = new Date(t.start), day = d.toDateString() === new Date().toDateString() ? 'Today' : d.toLocaleDateString('en', { weekday: 'long' });
      return `<section class="panel ${t.live ? 'hot' : ''}"><div class="row" style="flex-wrap:nowrap">${CUP}<div><h2>${t.live ? 'Live now' : `${day} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`}</h2><p class="${t.live ? '' : 'dim'} num" data-at="${t.live ? t.end : t.start}" data-w="${t.live ? 'Ends' : 'Starts'}"></p></div></div>
      ${t.joined && t.live ? '<p><b>You are in.</b> Your next game starts by itself.</p>' : t.left && t.live ? '<p>You left this tournament. Your points still count.</p>' : ''}<button class="btn full ${t.joined ? '' : 'go'}" data-j="${t.id}" data-in="${t.joined ? 1 : ''}" data-live="${t.live ? 1 : ''}">${t.joined ? 'Leave tournament' : t.left ? 'Join again' : 'Join tournament'}</button>
      <p class="${t.live ? '' : 'dim'}">${t.count} ${t.count === 1 ? 'player' : 'players'} in. Games are 3 min + 2 s.</p>${t.live && t.count ? `<div class="tbl" style="color:var(--ink)">${t.table.map((r, i) => `<div class="${r.name === S.me.name ? 'you' : ''}"><span class="num">${i + 1}</span><b>${title(r)}${esc(r.name)}</b><span class="dim num" style="color:var(--dim)">${r.elo}</span><b class="num">${r.score}</b></div>`).join('')}</div>` : ''}</section>`;
    }).join('')}</div>${data.past.length ? `<h2 style="margin:24px 0 10px">Last winners</h2><div class="tbl">${data.past.map(p => `<div><span>${p.winner ? '1' : '–'}</span><b>${p.winner ? esc(p.winner) : 'No winner'}</b><span class="dim">${p.id.slice(0, 10)}</span><span class="dim">${p.id.endsWith('1') ? 'first' : 'second'}</span></div>`).join('')}</div>` : ''}`;
    count();
  };
  const count = () => { for (const e of view.querySelectorAll('[data-at]')) e.textContent = `${e.dataset.w} in ${left(e.dataset.at - Date.now() - skew)}`; };
  const load = () => call('tours').then(d => { data = d; skew = d.now - Date.now(); draw(); }, () => {});
  $('#tb').addEventListener('click', e => { const b = e.target.closest('[data-j]'); if (b?.dataset.in && b.dataset.live) leaveTour(b.dataset.j); else if (b) quiet(act(b.dataset.in ? 'leaveTour' : 'joinTour', { id: b.dataset.j }).then(load)); });
  let n = 0; await load(); if (id === seq) timer = setInterval(() => { count(); if (++n % 4 === 0) load(); }, 1000);
}

// ---------- editor ----------
function editor() {
  let map = {}, turn = 'w', tool = 'P', boards = []; const id = seq;
  const F = 'abcdefgh';
  const load = fen => { const [r, t] = fen.split(' '); map = {}; r.split('/').forEach((row, i) => { let f = 0; for (const c of row) { if (+c) f += +c; else map[F[f++] + (8 - i)] = c; } }); turn = t === 'b' ? 'b' : 'w'; };
  const fen = () => { let o = ''; for (let r = 8; r; r--) { let e = 0; for (const f of F) { const c = map[f + r]; if (!c) e++; else { o += (e || '') + c; e = 0; } } o += (e || '') + (r > 1 ? '/' : ''); } return `${o} ${turn} KQkq - 0 1`; };
  load(S.draft);
  const pal = l => [...l].map(c => `<button data-c="${c}" aria-label="${pieceName(c)}" style='background-image:url("${pieceImage(S.me.pieces, c, false)}")'></button>`).join('');
  view.innerHTML = `${head('Editor')}<div class="game"><div class="col"><div class="mid"><div id="bd"></div></div></div><div class="side"><div class="pal" role="group" aria-label="Pieces">${pal('KQRBNPkqrbnp')}</div><div class="pal four" role="group" aria-label="Special pieces">${pal('AGHCaghc')}</div>
  <p class="dim">Pick a piece, then tap squares. Tap the same piece again to erase it. Drag to move, or drag off the board to remove.</p><details class="how"><summary>Special pieces</summary><p><b>Amazon:</b> moves like a queen and a knight.</p><p><b>Kangaroo:</b> hops over the first piece in its way, in any direction, and lands right behind it. It takes what stands there.</p><p><b>Rabbit:</b> a kangaroo that can also move like a knight.</p><p><b>Camel:</b> moves like an amazon, but jumps over every piece. Nothing can block it!</p></details><div class="row"><button class="btn sm grow" data-c="x">Eraser</button><button class="btn sm grow" id="e-st">Normal start</button><button class="btn sm grow" id="e-cl">Clear</button></div>
  ${seg('et', { w: 'White moves first', b: 'Black moves first' }, turn)}<p class="err" role="alert"></p><div class="row"><button class="btn go grow" id="e-bot">Play a bot</button>${ONLINE ? '<button class="btn sky grow" id="e-pv">Private match</button>' : ''}</div>
  <form class="row" id="e-f"><input class="grow" id="e-name" style="flex:1 1 150px;width:auto" placeholder="Name this board" aria-label="Board name" maxlength="30"><button class="btn">Save</button></form><div id="e-list" class="stack"></div></div></div>`;
  const setTool = c => { tool = c; view.querySelectorAll('[data-c]').forEach(b => b.setAttribute('aria-pressed', b.dataset.c === c)); };
  const b = mkBoard($('#bd'), {
    pick: q => { if (tool === 'x' || map[q] === tool) delete map[q]; else { if (tool.toLowerCase() === 'k') for (const s in map) if (map[s] === tool) delete map[s]; map[q] = tool; } draw(); },
    drop: (a, z) => { const c = map[a]; if (a === z) return; delete map[a]; if (z) map[z] = c; b.noAnim = true; draw(); },
  });
  const draw = () => { S.draft = fen(); mem.set('draft', S.draft); b.set({ fen: S.draft, edit: true, pick: true, hand: true, side: 'w' }); const e = checkFen(S.draft); $('.side .err').textContent = e; view.querySelectorAll('#e-bot,#e-pv,#e-f button').forEach(x => { x.disabled = !!e; }); };
  const list = () => { $('#e-list').innerHTML = boards.length ? `<h2>Your boards</h2>${boards.map(x => `<div class="row"><button class="btn sm grow" data-l="${x.id}">${esc(x.name)}</button><button class="btn sm" data-d="${x.id}" aria-label="Delete ${esc(x.name)}">Delete</button></div>`).join('')}` : ''; };
  view.querySelector('.side').addEventListener('click', e => {
    const c = e.target.closest('[data-c]'), l = e.target.closest('[data-l]'), d = e.target.closest('[data-d]');
    if (c) setTool(c.dataset.c); if (l) { load(boards.find(x => x.id == l.dataset.l).fen); segTurn(); draw(); } if (d) quiet(act('delBoard', { id: +d.dataset.d }).then(r => { boards = r.boards; list(); }));
  });
  const segTurn = () => view.querySelectorAll('[data-seg=et] button').forEach(x => x.setAttribute('aria-pressed', x.dataset.v === turn));
  onSeg(view, 'et', v => { turn = v; draw(); });
  $('#e-st').onclick = () => { load(START); segTurn(); draw(); }; $('#e-cl').onclick = () => { map = { e1: 'K', e8: 'k' }; draw(); };
  if (ONLINE) $('#e-pv').onclick = () => hostDialog(S.draft);
  $('#e-bot').onclick = () => ask(`<div class="stack"><h2>Pick a bot</h2>${botGrid(0)}</div>`, d => { $('.bots', d).onclick = e => { const x = e.target.closest('.bot'); if (x) { d.close(); botDialog(botBy(botId(x.dataset.b)), S.draft); } }; });
  $('#e-f').onsubmit = e => { e.preventDefault(); quiet(act('saveBoard', { name: $('#e-name').value, fen: S.draft }).then(r => { boards = r.boards; $('#e-name').value = ''; list(); toast('Board saved'); })); };
  setTool('P'); draw(); quiet(call('boards').then(r => { if (id === seq) { boards = r.boards; list(); } }));
}

// ---------- styles ----------
function styles(tab = 'board') {
  const DEMO = 'r1bqk2r/ppp2ppp/2n2n2/3pp3/1bPP4/2N1PN2/PP3PPP/R1BQKB1R w KQkq - 0 1';
  view.innerHTML = `${head('Styles')}<div class="game"><div class="col"><div class="mid"><div id="bd"></div></div></div><div class="side">${seg('st', { board: `${BOARDS.length} boards`, pieces: `${PIECES.length} piece sets` }, tab)}<div id="sl" class="stack"></div></div></div>`;
  const b = mkBoard($('#bd')); b.el.style.touchAction = 'auto'; b.set({ fen: DEMO });
  const draw = () => {
    const L = tab === 'board' ? BOARDS : PIECES;
    $('#sl').innerHTML = [...new Set(L.map(x => x.group))].sort((p, q) => (q === 'Classic') - (p === 'Classic') || (q === 'Epic') - (p === 'Epic')).map(g => `<h2>${g}</h2><div class="styles">${L.filter(x => x.group === g).map(x => `<button class="pick" data-s="${x.id}" aria-pressed="${S.me[tab] === x.id}">${tab === 'board' ? `<div class="mini" style='${boardVars(x)};--tx:${texture(x).replace(/'/g, '%27')}'></div>` : `<div class="pp">${[...'NkqP'].map(c => `<img alt="" loading="lazy" src="${pieceImage(x.id, c, false)}">`).join('')}</div>`}${esc(x.name)}${(tab === 'board' ? x.fx : isAnimated(x)) ? '<em>Moves</em>' : ''}</button>`).join('')}</div>`).join('');
  };
  draw(); onSeg(view, 'st', v => { tab = v; draw(); });
  $('#sl').onclick = e => { const p = e.target.closest('.pick'); if (!p) return; S.me[tab] = p.dataset.s; $('#sl').querySelectorAll('.pick').forEach(x => x.setAttribute('aria-pressed', x === p)); const f = b.s; b.style(S.me.board, S.me.pieces, S.motion); b.el.style.touchAction = 'auto'; b.set(f); quiet(act('style', { board: S.me.board, pieces: S.me.pieces })); };
}

// ---------- profile ----------
async function profile() {
  const id = seq, m = S.me;
  view.innerHTML = `<div class="pf"><span id="pf">${face(m)}</span><div><h1>${title(m)}${esc(m.name)}</h1>${window.CHESSIT_NET ? '' : `<div class="row" style="margin-top:10px"><label class="btn sm" style="color:var(--ink)">${m.pic ? 'Change picture' : 'Add a photo, PNG or GIF'}<input type="file" id="pf-f" accept="image/*"></label>${m.pic ? '<button class="btn sm" id="pf-x">Remove</button>' : ''}</div>`}</div></div><div class="two"><section class="panel hot"><div class="row" style="gap:14px 26px"><div><b class="num" style="font-size:50px;line-height:1.05">${m.elo}</b><p>ELO, best ever ${m.peak}</p></div><div><b class="num" style="font-size:50px;line-height:1.05">${m.streak}</b><p>wins in a row, best ${m.best}</p></div></div></section>
  <section class="panel"><div class="row" style="flex-wrap:nowrap">${CUP}<h2>${m.cups} tournament ${m.cups === 1 ? 'cup' : 'cups'}</h2></div><div class="row" style="gap:8px 26px"><div class="stat"><b class="num">${m.wins}</b><span>wins</span></div><div class="stat"><b class="num">${m.draws}</b><span>draws</span></div><div class="stat"><b class="num">${m.losses}</b><span>losses</span></div><div class="stat"><b class="num" id="p-l">–</b><span>of ${OPENINGS.length} lessons learned</span></div></div></section></div><div class="two" style="margin-top:22px"><div class="stack" id="p1"></div><div class="stack" id="p2"></div></div>`;
  $('#p2').innerHTML = `<h2>Settings</h2>${seg('snd', { 1: 'Sound on', 0: 'Sound off' }, S.sound ? '1' : '0')}${seg('mot', { 1: 'Animations on', 0: 'Animations off' }, S.motion ? '1' : '0')}${m.cheats !== undefined ? seg('cht', { 1: 'Cheats on', 0: 'Cheats off' }, m.cheats === false ? '0' : '1') : ''}${m.owner || m.mod || m.hasTag ? seg('tag', { 0: 'Show tag', 1: 'Hide tag' }, m.hideTag ? '1' : '0') : ''}${m.inClub ? seg('clb', { 0: 'Show club tag', 1: 'Hide club tag' }, m.hideClub ? '1' : '0') : ''}${seg('sgn', { 1: 'Move ratings on', 0: 'Move ratings off' }, S.signs ? '1' : '0')}${seg('pcs', { 1: 'Show pictures', 0: 'Hide pictures' }, S.pics ? '1' : '0')}<button class="btn full" id="lo">Log out</button>${m.owner ? '<div id="tags"></div><div id="mods"></div><div id="bans"></div>' : '<button class="btn full" id="da">Delete my account</button>'}<p class="dim" style="font-size:14px">Classic pieces by Cburnett and Rfc1394, Wikimedia Commons, CC BY-SA 3.0. Strong bots use Stockfish, GPL-3.0. Puzzles and opening names from Lichess, CC0.</p>`;
  onSeg(view, 'snd', v => { S.sound = v === '1'; mem.set('sound', S.sound); beep('move'); }); onSeg(view, 'mot', v => { S.motion = v === '1'; mem.set('motion', S.motion); });
  if (m.email) $('#p2').insertAdjacentHTML('beforeend', `<p class="dim" style="font-size:14px">Your email: ${esc(m.email)}. Only you see this.</p>`);
  if ($('#pf-f')) $('#pf-f').onchange = async e => {
    const f = e.target.files[0]; if (!f) return; e.target.disabled = true; toast('Saving your picture…');
    try { await sendPicture(f); toast('Everybody you play can see it now'); } catch (x) { toast(x.message); if ($('#pf-f')) { $('#pf-f').disabled = false; $('#pf-f').value = ''; } }
  };
  if ($('#pf-x')) $('#pf-x').onclick = () => quiet(act('delPic'));
  if (m.cheats !== undefined) onSeg(view, 'cht', v => act('cheats', { on: v === '1' }).then(() => toast(v === '1' ? 'Cheats are on' : 'Cheats are off. You play fair now.'), () => go('profile')));
  if (m.owner || m.mod || m.hasTag) onSeg(view, 'tag', v => quiet(act('hideTag', { on: v === '1' }).then(() => toast(v === '1' ? 'Nobody sees your tag now' : 'Everybody sees your tag again'))));
  if (m.inClub) onSeg(view, 'clb', v => quiet(act('hideClub', { on: v === '1' }).then(() => toast(v === '1' ? 'Nobody sees your club tag now' : 'Everybody sees your club tag again'))));
  onSeg(view, 'sgn', v => { S.signs = v === '1'; mem.set('signs', S.signs); });
  onSeg(view, 'pcs', v => { S.pics = v === '1'; mem.set('pics', S.pics); go('profile'); });
  $('#lo').onclick = () => { quiet(call('logout')); signOut(); };
  if ($('#da')) $('#da').onclick = () => ask('<form class="stack" id="df"><h2>Delete your account?</h2><p>Your ELO, streak, cups and boards are gone for good.</p><label>Your password<input id="d-pass" type="password" autocomplete="current-password" required></label><div class="row"><button class="btn go grow">Delete account</button><button type="button" class="btn grow" data-x>Keep it</button></div></form>', () => { $('#df').onsubmit = e => { e.preventDefault(); quiet(act('deleteAccount', { pass: $('#d-pass').value })); }; });
  let r; try { r = await call('profile'); } catch { return; } if (id !== seq) return;
  $('#p-l').textContent = r.learned;
  const row = g => `<div style="grid-template-columns:52px minmax(0,1fr) auto auto" ${g.replay ? `data-g="${g.at}" role="button" tabindex="0" aria-label="Replay the game against ${esc(g.opp)}"` : ''}><span style="color:${{ win: 'var(--ok)', loss: '#f0907f', draw: 'var(--dim)' }[g.result]}">${{ win: 'Win', loss: 'Loss', draw: 'Draw' }[g.result]}</span><b>${esc(g.opp)}${g.replay ? '<small>Replay</small>' : ''}</b><span class="dim num">${g.oppElo}</span><span class="num">${g.delta > 0 ? '+' : ''}${g.delta || '0'}</span></div>`;
  $('#p1').innerHTML = `<h2>Last games</h2>${r.games.length ? `<div class="tbl">${r.games.map(row).join('')}</div>` : '<p class="dim">Your games show up here after you finish one.</p>'}${r.top.length ? `<h2>Top players</h2><div class="tbl">${r.top.map((u, i) => `<div class="${u.name === m.name ? 'you' : ''}"><span class="num">${i + 1}</span><b class="nm">${face(u)}${title(u)}${esc(u.name)}</b><span class="dim">streak ${u.streak}</span><b class="num">${u.elo}</b></div>`).join('')}</div>` : ''}`;
  $('#p1').onclick = e => { const x = e.target.closest('[data-g]'); if (x) openOld(+x.dataset.g); };
  $('#p1').onkeydown = e => { if (e.key === 'Enter' && e.target.dataset.g) openOld(+e.target.dataset.g); };
  const bans = l => { const el = $('#bans'); if (!el) return; el.innerHTML = `<h2 style="margin-bottom:10px">Banned players</h2>${l.length ? l.map(u => `<div class="row" style="margin-bottom:8px"><b class="grow">${esc(u.name)}${u.by ? `<br><span class="dim" style="font-weight:500;font-size:14px">banned by ${esc(u.by)}</span>` : ''}</b><button class="btn sm" data-u="${u.id}">Unban</button></div>`).join('') : '<p class="dim">Nobody is banned.</p>'}`; el.onclick = e => { const b = e.target.closest('[data-u]'); if (b) quiet(act('unban', { id: +b.dataset.u }).then(x => bans(x.banned))); }; };
  if (r.banned) bans(r.banned);
  const mods = l => { const el = $('#mods'); el.innerHTML = `<h2 style="margin-bottom:10px">Moderators</h2>${l.length ? l.map(u => `<div class="row" style="margin-bottom:8px"><b class="grow">${title({ mod: 1 })}${esc(u.name)}</b><button class="btn sm" data-u="${u.id}">Remove</button></div>`).join('') : '<p class="dim">Nobody yet.</p>'}<form class="row" id="m-f"><input class="grow" id="m-n" style="flex:1 1 130px;width:auto" placeholder="Name of a player" aria-label="Name of the new moderator" maxlength="16" autocomplete="off" autocapitalize="none" spellcheck="false" required><button class="btn sm">Make MOD</button></form>`; $('#m-f').onsubmit = e => { e.preventDefault(); quiet(act('makeMod', { name: $('#m-n').value }).then(x => { toast(x.text); mods(x.mods); })); }; el.onclick = e => { const b = e.target.closest('[data-u]'); if (b) quiet(act('unmod', { id: +b.dataset.u }).then(x => mods(x.mods))); }; };
  if (r.mods) mods(r.mods);
  const tags = l => { const el = $('#tags'); el.innerHTML = `<h2 style="margin-bottom:10px">Tags</h2>${l.map(u => `<div class="row" style="margin-bottom:8px"><b class="grow">${title({ tag: u.tag })}${esc(u.name)}<br><span class="dim" style="font-weight:500;font-size:14px">${u.cheats ? 'with cheats' : 'without cheats'}</span></b><button class="btn sm" data-n="${esc(u.name)}">Remove</button></div>`).join('')}<button class="btn sm full" id="tg-n">Tag someone</button>`; $('#tg-n').onclick = () => ask(tagForm(), () => wireTag(d => call('tagPlayer', d), x => tags(x.tagged))); el.onclick = e => { const b = e.target.closest('[data-n]'); if (b) quiet(act('tagPlayer', { name: b.dataset.n, tag: '', cheats: false }).then(x => tags(x.tagged))); }; };
  if (r.tagged) tags(r.tagged);
}

// ---------- messages from the server ----------
net.on = m => {
  if (m.t === 'up' && link) { openLink().then(() => net.on(m)); return; }
  if (m.t === 'verified') { net.on({ t: 'up' }); return; }
  if (m.t === 'approved') { askLogin(); return; }
  if (m.t === 'up') {
    $('#offline').hidden = true; const t = mem.get('token'), first = !S.me;
    if (!t && mem.get('login')) { askLogin().then(ok => { if (!ok && !S.me && S.tab !== 'auth') go('auth'); }); return; }
    if (!t) { if (first && S.tab !== 'auth') go('auth'); return; }
    call('resume', { token: t }).then(r => { S.queue = S.room = null; if (r.verify) { signedIn(r); return; } if (S.wait) { S.wait = null; toast('Email confirmed. Welcome!'); } S.me = r.me; S.cheats = r.cheats || null; if (first) go('play'); else { if (S.tab === 'play') go('play'); if (S.game && !S.game.over) setTimeout(() => { if (S.game && !S.game.over && !S.game.fresh) { S.game = null; go('play'); } }, 1500); if (S.game) S.game.fresh = false; } }, e => { if (/log in/.test(e.message)) signOut(); });
  } else if (m.t === 'down') $('#offline').hidden = false;
  else if (m.t === 'watch') { const old = W?.g; m.got = Date.now(); track(m); if (S.tab === 'watching' && old?.id === m.id) { W.g = m; if (m.fen !== old.fen) beep(m.moves.at(-1)?.includes('x') ? 'take' : 'move'); drawWatch(); if (m.over) rateAll(); } else if (!old || old.id !== m.id || !m.over) { W = { g: m, flip: false }; go('watching'); } }
  else if (m.t === 'me') { const pic = S.me?.pic, tg = title(S.me || {}); S.me = m.me; if (S.tab === 'game') drawTiny(); if (S.tab === 'profile' && (pic !== m.me.pic || tg !== title(m.me))) go('profile'); }
  else if (m.t === 'game') {
    const old = S.game, fresh = !old || old.id !== m.id; m.got = Date.now(); m.fresh = true; const keep = m.legal; track(m); S.game = m;
    if (m.over && G) G.arrows = G.marks = G.pick = null;
    if (fresh || m.over) { S.queue = S.room = null; if (dlg.open) dlg.close(); }
    if (fresh && m.kind === 'coach') S.say = '';
    if (fresh) { if (m.kind !== 'bot' && m.kind !== 'coach') S.last = null; beep('start'); go('game'); rateLive(m); return; }
    if (m.fen !== old.fen) { beep(m.moves.at(-1)?.includes('x') ? 'take' : 'move'); if (G) { G.arrows = G.marks = null; if (G.pick) { G.pick = null; if (S.tab === 'game') pickTip(); } } }
    if (S.pre && (m.over || S.pre.id !== m.id)) S.pre = null;
    if (S.pre && m.turn === m.you) { // my turn: play the premove if it is still possible
      const k = m.legal.find(x => x === S.pre.m); S.pre = null;
      if (k && !G?.pick) { S.game.legal = []; if (S.tab === 'game') drawGame(); act('move', { game: m.id, m: k }).catch(() => { m.legal = keep; if (S.tab === 'game') drawGame(); }); return; }
    }
    if (m.over && !old.over) beep(m.over.result === 'win' ? 'win' : 'loss');
    rateLive(m); if (m.over && !old.over && S.tab === 'game') setTimeout(rateAll, 0);
    if (S.tab === 'game') { if (m.over) $('#tip').innerHTML = ''; drawGame(); if (JSON.stringify(m.x) !== JSON.stringify(old.x) || m.over) drawCheats(); } else if (m.over) toast(`Your game is over: ${m.over.why}`);
  } else if (m.t === 'coach') { S.say = m.text; if (S.tab === 'game' && S.game?.id === m.game) { if (m.arrow) { G.arrows = [m.arrow]; drawGame(); } else drawCoach(); }
  } else if (['dm', 'ask', 'askGone', 'askEnd', 'lesson', 'lessonEnd', 'signal', 'voice'].includes(m.t)) { lessonNews(m);
  } else if (m.t === 'trick') { beep('take'); toast(m.drop ? `ChatGPT cheats! A new piece appears: ${m.move}` : `ChatGPT cheats! It plays ${m.move}`);
  } else if (m.t === 'tagged') { S.cheats = m.cheats || null; toast(m.tag ? `You got a tag: ${m.tag}${m.on ? '. You have cheats now!' : ''}` : m.on ? 'You have cheats now!' : 'Your tag is gone.'); setTimeout(() => { if (S.tab === 'game') drawCheats(); }, 50);
  } else if (m.t === 'mod') { S.cheats = m.cheats || null; toast(m.on ? 'You are a moderator now!' : 'You are not a moderator any more.'); setTimeout(() => { if (S.tab === 'game') drawCheats(); }, 50);
  } else if (m.t === 'kicked') toast('You were removed from this game.');
  else if (m.t === 'banned') signOut('This account is banned.');
  else if (m.t === 'bye') signOut('Your account is deleted.');
  else if (m.t === 'cup') ask(`<div class="stack" style="justify-items:center;text-align:center">${CUP.replace('class="cup"', 'width="110" fill="#d9b45b"')}<h2>${m.won ? 'You won the cup!' : 'The tournament is over'}</h2><p>${m.won ? 'It is on your profile now.' : m.winner ? `${esc(m.winner)} took the cup.` : 'Nobody scored enough for the cup.'}</p><button class="btn go full" data-x>${m.won ? 'Nice!' : 'OK'}</button></div>`);
};
document.addEventListener('visibilitychange', () => { if (!document.hidden && S.tab === 'game') clocks(); });
if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.CHESSIT_SERVER && !window.CHESSIT_NET) navigator.serviceWorker.register('sw.js').catch(() => {});
if (window.CHESSIT_NET) window.CHESSIT_NET.start();
