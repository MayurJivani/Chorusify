// "Sign in with Futile Club" for a game server. Copy this file into the game; no dependencies.
// Contract: ../SSO.md. Node 20+ (global fetch, Ed25519 in node:crypto).
import { createPublicKey, randomBytes, verify as verifySig } from 'node:crypto';

export const CALLBACK_PATH = '/auth/club/callback';
export const STATE_COOKIE = 'club_sso_state';

/**
 * @param {{ client: string, publicUrl: string, clubUrl?: string, fetchKeys?: () => Promise<any> }} o
 *   client: the game's slug in the Club registry. publicUrl: the game's own origin.
 */
export function createClubSso({ client, publicUrl, clubUrl = 'https://club.futile.studio', fetchKeys }) {
  const club = new URL(clubUrl).origin;
  const callback = new URL(CALLBACK_PATH, publicUrl).href;
  const seen = new Map(); // jti -> exp, so a token works once per process
  let keys = new Map();
  let fetchedAt = -Infinity;

  const load = fetchKeys ?? (async () => (await fetch(`${club}/.well-known/club-sso.json`, { signal: AbortSignal.timeout(5000) })).json());

  async function keyFor(kid) {
    if (!keys.has(kid) && Date.now() - fetchedAt > 30_000) {
      fetchedAt = Date.now();
      const next = new Map();
      for (const k of (await load()).keys ?? []) {
        if (k.kty === 'OKP' && k.crv === 'Ed25519' && typeof k.kid === 'string') next.set(k.kid, createPublicKey({ key: k, format: 'jwk' }));
      }
      keys = next;
    }
    return keys.get(kid);
  }

  const part = (s) => {
    try {
      return JSON.parse(Buffer.from(s, 'base64url').toString('utf8'));
    } catch {
      return null;
    }
  };

  return {
    callback,
    /**
     * Where to send the player, and the state to keep in a short httpOnly cookie
     * (STATE_COOKIE, SameSite=Lax, 10 minutes). silent: true asks without showing Club's sign-in.
     */
    start({ silent = false } = {}) {
      const state = randomBytes(24).toString('base64url');
      const url = new URL('/sso/authorize', club);
      url.searchParams.set('client', client);
      url.searchParams.set('redirect_uri', callback);
      url.searchParams.set('state', state);
      if (silent) url.searchParams.set('prompt', 'none');
      return { url: url.href, state };
    },

    /**
     * Checks the callback's query against the state cookie. Resolves to the player
     * { sub, email, name } or throws. `sub` is the stable id to store; emails can change.
     */
    async finish(query, stateCookie) {
      const token = query.token;
      if (query.error) throw new Error(`club: ${query.error}`);
      if (!stateCookie || query.state !== stateCookie) throw new Error('club: state mismatch');
      if (typeof token !== 'string' || token.length > 4096) throw new Error('club: no token');
      const [h, p, s] = token.split('.');
      const head = part(h ?? '');
      const c = part(p ?? '');
      if (!head || !c || !s || head.alg !== 'EdDSA') throw new Error('club: malformed token');
      const key = await keyFor(head.kid);
      if (!key || !verifySig(null, Buffer.from(`${h}.${p}`), key, Buffer.from(s, 'base64url'))) throw new Error('club: bad signature');
      const now = Date.now() / 1000;
      if (c.iss !== club || c.aud !== client || c.nonce !== stateCookie) throw new Error('club: wrong issuer, audience or nonce');
      if (typeof c.exp !== 'number' || c.exp + 30 < now || c.iat - 30 > now) throw new Error('club: expired');
      for (const [j, exp] of seen) if (exp < now) seen.delete(j);
      if (seen.has(c.jti)) throw new Error('club: token already used');
      seen.set(c.jti, c.exp + 30);
      if (typeof c.sub !== 'string' || typeof c.email !== 'string') throw new Error('club: missing claims');
      return { sub: c.sub, email: c.email, name: typeof c.name === 'string' ? c.name : null };
    },
  };
}
