// Plays with OpenAI's real model. On Netlify the AI Gateway gives the key
// (paid with the credits of the site); elsewhere set OPENAI_API_KEY.
import crypto from 'node:crypto';

const MODELS = ['gpt-6-luna', 'gpt-6.1-sol'];
let client = null;
// One question to the model: { text, model }. Runs where the key is.
export async function askModel(input, env = process.env) {
  if (!client) { const { default: OpenAI } = await import('openai'); client = new OpenAI({ timeout: 25000, maxRetries: 1 }); }
  let last; for (const model of env.OPENAI_MODEL ? [env.OPENAI_MODEL] : MODELS) {
    try { const r = await client.responses.create({ model, input, max_output_tokens: 200, ...(env.OPENAI_MODEL ? {} : { reasoning: { effort: 'none' } }) }); return { text: r.output_text || '', model: r.model || model }; } catch (e) { last = e; if (![400, 404].includes(e.status)) break; }
  }
  throw last;
}
// The server and the function netlify/functions/gpt.mjs know the same secret.
export const secretOf = env => crypto.createHash('sha256').update('gpt ' + (env.DRIFT_PASSWORD || crypto.randomUUID())).digest('hex');

export function createChatGPT(env) {
  const key = !!(env.OPENAI_API_KEY || env.OPENAI_BASE_URL), url = env.SITE_URL?.startsWith('https') ? env.SITE_URL.replace(/\/$/, '') + '/.netlify/functions/gpt' : null;
  if (!key && !url) return null;
  const ask = async input => {
    if (key) return askModel(input, env);
    const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + secretOf(env) }, body: JSON.stringify({ input }), signal: AbortSignal.timeout(40000) });
    if (!r.ok) throw new Error(`gpt function ${r.status}: ${(await r.text()).slice(0, 200)}`); return r.json();
  };
  return {
    perPlayer: +env.GPT_GAMES_PER_PLAYER || 2, perDay: +env.GPT_GAMES_PER_DAY || 12, // every game costs credits
    // A move of the model itself, out of `moves` (like e2e4). Throws if it cannot give one.
    async move({ fen, history, moves }) {
      let extra = '';
      for (let i = 0; i < 3; i++) {
        const { text } = await ask(`You are playing chess as ${fen.split(' ')[1] === 'w' ? 'White' : 'Black'} and want to win.\nMoves so far: ${history || 'none'}\nPosition (FEN): ${fen}\nYour legal moves: ${moves.join(' ')}\nPick the best one. Look for checks, captures and threats against your own pieces.${extra}\nAnswer with only that move, written exactly as in the list.`);
        const hit = (text.toLowerCase().match(/[a-h][1-8][a-h][1-8][qrbn]?/g) || []).find(m => moves.includes(m)); if (hit) return hit;
        extra = '\nYour last answer was not a move from the list.';
      }
      throw new Error('no legal move');
    },
  };
}
