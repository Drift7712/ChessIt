// Asks the model through Netlify's AI Gateway. Only our own game server may call it.
import crypto from 'node:crypto';
import { askModel, secretOf } from '../../server/chatgpt.js';

export default async req => {
  const got = Buffer.from(req.headers.get('authorization') || ''), want = Buffer.from('Bearer ' + secretOf(process.env));
  if (req.method !== 'POST' || !process.env.DRIFT_PASSWORD || got.length !== want.length || !crypto.timingSafeEqual(got, want)) return new Response('no', { status: 403 });
  try {
    const { input } = await req.json(); if (typeof input !== 'string' || input.length > 9000) return new Response('too long', { status: 400 });
    return Response.json(await askModel(input));
  } catch (e) { console.error('gpt:', e.message); return new Response(String(e.message).slice(0, 200), { status: 502 }); }
};
