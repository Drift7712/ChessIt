// Proves that somebody owns an email address, with Netlify Identity. Identity
// sends the email with the link; the browser hands us the proof it gets back.
export function createMail(site) {
  if (!site) return null;
  const base = site.replace(/\/$/, '') + '/.netlify/identity';
  let state = null, until = 0;
  return {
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
