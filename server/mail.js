// Proves that somebody owns an email address, with Netlify Identity. Identity
// sends the email with the link; the browser hands us the proof it gets back.
export function createMail(site) {
  if (!site) return null;
  const base = site.replace(/\/$/, '') + '/.netlify/identity';
  let state = null, until = 0;
  const post = (path, body) => fetch(base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) });
  return {
    // Sends a link to somebody who logs in. `known`: this address was confirmed on
    // this site before. Returns '' or what went wrong, in words for the player.
    async send(email, known) {
      const pass = [...crypto.getRandomValues(new Uint8Array(24))].map(x => x.toString(16)).join('');
      const ways = [() => post('/recover', { email }), () => post('/signup', { email, password: pass })]; if (!known) ways.reverse();
      try {
        for (const w of ways) { const r = await w(); if (r.ok) return ''; if (r.status === 429) return 'An email was just sent. Use that one, or try again in 15 minutes.'; }
      } catch (e) { console.error('mail:', e.message); }
      return 'The email could not be sent. Try again in a few minutes.';
    },
    // Is Identity switched on in the Netlify dashboard? Asked again now and then.
    async on() {
      if (Date.now() < until) return state;
      try {
        const r = await fetch(base + '/settings', { signal: AbortSignal.timeout(5000) });
        if (r.ok) { const s = await r.json(); state = !s.autoconfirm && !s.disable_signup; } else if (r.status === 404) state = false; else state ??= true;
      } catch { state ??= true; } // unsure: rather ask for an email than let everybody in
      until = Date.now() + (state ? 10 : 1) * 60e3;
      return state;
    },
    async check(jwt) {
      const r = await fetch(base + '/user', { headers: { authorization: 'Bearer ' + jwt }, signal: AbortSignal.timeout(8000) });
      if (!r.ok) return null;
      const u = await r.json();
      return u.confirmed_at && u.email ? String(u.email).toLowerCase() : null;
    },
  };
}
