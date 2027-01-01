import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { randomUUID, sign } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { createApp } from '../../src/app';
import { db } from '../../src/db/client';
import { users, sessions } from '../../src/db/schema';
import { SESSION_COOKIE_NAME, getSessionFromToken } from '../../src/auth/session';

// A local Ed25519 key stands in for Club's, so no request leaves the machine.
const keys = vi.hoisted(() => {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { generateKeyPairSync } = require('node:crypto') as typeof import('node:crypto');
  return generateKeyPairSync('ed25519');
});

vi.mock('../../src/auth/club-sso', async (importActual) => {
  const actual = await importActual<typeof import('../../src/auth/club-sso')>();
  return {
    ...actual,
    createClubSso: (o: Parameters<typeof actual.createClubSso>[0]) =>
      actual.createClubSso({
        ...o,
        fetchKeys: async () => ({
          keys: [{ ...keys.publicKey.export({ format: 'jwk' }), kid: 'k1' }],
        }),
      }),
  };
});

const app = createApp();

beforeEach(async () => {
  await db.delete(sessions);
  await db.delete(users);
});

function token(claims: Record<string, unknown>): string {
  const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const now = Math.floor(Date.now() / 1000);
  const body = `${b64({ alg: 'EdDSA', kid: 'k1' })}.${b64({
    iss: 'https://club.futile.studio',
    aud: 'chorusify',
    iat: now,
    exp: now + 120,
    jti: randomUUID(),
    email_verified: true,
    ...claims,
  })}`;
  return `${body}.${sign(null, Buffer.from(body), keys.privateKey).toString('base64url')}`;
}

/** Runs /start then /callback on one agent, signing a token for `player`. */
async function signIn(
  agent: ReturnType<typeof request.agent>,
  player: { sub: string; email: string; name?: string },
  stateOverride?: string,
) {
  const start = await agent.get('/auth/club/start');
  expect(start.status).toBe(302);
  const state = new URL(start.headers.location as string).searchParams.get('state')!;
  const res = await agent
    .get('/auth/club/callback')
    .query({ token: token({ ...player, nonce: state }), state: stateOverride ?? state });
  const me = await agent.get('/api/auth/me');
  return { res, user: me.body.user as { id: string; displayName: string } | null };
}

async function insertUser(email: string, clubSub: string | null = null) {
  const id = randomUUID();
  await db.insert(users).values({ id, email, passwordHash: 'x', displayName: 'Existing', clubSub });
  return id;
}

describe('Futile Club sign-in', () => {
  it('rejects a state that does not match the cookie', async () => {
    const { res, user } = await signIn(
      request.agent(app),
      { sub: randomUUID(), email: 'a@example.test' },
      'x'.repeat(32),
    );
    expect(res.headers.location).toMatch(/\?club=failed$/);
    expect(user).toBeNull();
    expect(await db.select().from(users)).toHaveLength(0);
  });

  it('returns to a same-origin path only', async () => {
    for (const [back, end] of [
      ['/room/ABC?x=1', '/room/ABC?x=1'],
      ['//evil.example', '/'],
    ]) {
      const agent = request.agent(app);
      const start = await agent.get('/auth/club/start').query({ return: back });
      const state = new URL(start.headers.location as string).searchParams.get('state')!;
      const res = await agent.get('/auth/club/callback').query({
        token: token({ sub: randomUUID(), email: `${randomUUID()}@example.test`, nonce: state }),
        state,
      });
      const { pathname, search } = new URL(res.headers.location as string);
      expect(pathname + search).toBe(end);
    }
  });

  it('signs in the user already linked by club_sub', async () => {
    const sub = randomUUID();
    const id = await insertUser('linked@example.test', sub);
    const { res, user } = await signIn(request.agent(app), { sub, email: 'other@example.test' });
    expect(res.headers.location).not.toMatch(/club=failed/);
    expect(user?.id).toBe(id);
  });

  it('links the account signed in on this browser', async () => {
    const agent = request.agent(app);
    const csrf = (await agent.get('/api/csrf-token')).body.csrfToken as string;
    const reg = await agent.post('/api/auth/register').set('X-CSRF-Token', csrf).send({
      email: 'mine@example.test',
      password: 'correct horse battery staple',
      displayName: 'Mine',
    });
    const sub = randomUUID();
    const { user } = await signIn(agent, { sub, email: 'different@example.test' });
    expect(user?.id).toBe(reg.body.user.id);
    const [row] = await db.select().from(users).where(eq(users.clubSub, sub));
    expect(row?.id).toBe(reg.body.user.id);
  });

  it('never takes over an unlinked account just because the email matches', async () => {
    const id = await insertUser('same@example.test');
    const { user } = await signIn(request.agent(app), {
      sub: randomUUID(),
      email: 'Same@Example.test',
    });
    expect(user).toBeFalsy();
    const [row] = await db.select().from(users).where(eq(users.id, id));
    expect(row?.clubSub).toBeNull();
  });

  it('keeps the Club account in the server session only: a forged or unsigned cookie gets nothing', async () => {
    const sub = randomUUID();
    const { user } = await signIn(request.agent(app), { sub, email: 'seat@example.test' });
    expect(user).toBeTruthy();
    // Room seats are reclaimed by the account on the socket's session (ws.ts), so this is the gate.
    for (const forged of [
      Buffer.from(JSON.stringify({ sub, name: 'Existing' })).toString('base64'),
      JSON.stringify({ sub, userId: user!.id }),
      user!.id,
    ]) {
      expect(await getSessionFromToken(forged)).toBeNull();
      const me = await request(app)
        .get('/api/auth/me')
        .set('Cookie', `${SESSION_COOKIE_NAME}=${encodeURIComponent(forged)}`);
      expect(me.body.user ?? null).toBeNull();
    }
  });

  it('creates a new user named after the Club account', async () => {
    const sub = randomUUID();
    const { user } = await signIn(request.agent(app), {
      sub,
      email: 'new@example.test',
      name: 'Robin',
    });
    expect(user?.displayName).toBe('Robin');
    const [row] = await db.select().from(users).where(eq(users.clubSub, sub));
    expect(row?.email).toBe('new@example.test');
  });
});
