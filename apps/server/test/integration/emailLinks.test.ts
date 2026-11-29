import { describe, it, expect, beforeEach, vi } from 'vitest';
import request from 'supertest';
import { eq } from 'drizzle-orm';
import { createApp } from '../../src/app';
import { db } from '../../src/db/client';
import { users, sessions, passwordResetTokens } from '../../src/db/schema';

const sent = vi.hoisted(() => [] as { to: string; text: string }[]);
// Lets a test hold the token queries, and lets requestLink wait for the background work.
const tokens = vi.hoisted(() => ({
  gate: null as Promise<void> | null,
  pending: [] as Promise<unknown>[],
}));

vi.mock('../../src/services/passwordResetService', async (importActual) => {
  const actual = await importActual<typeof import('../../src/services/passwordResetService')>();
  return {
    ...actual,
    createEmailToken: (...args: Parameters<typeof actual.createEmailToken>) => {
      const p = (async () => {
        await tokens.gate;
        return actual.createEmailToken(...args);
      })();
      tokens.pending.push(p);
      return p;
    },
  };
});

vi.mock('../../src/mail/mailer', async (importActual) => {
  const actual = await importActual<typeof import('../../src/mail/mailer')>();
  return {
    ...actual,
    createMailer: () => ({
      enabled: true,
      send: async (to: string, mail: { text: string }) => {
        sent.push({ to, text: mail.text });
        return 'id';
      },
      campaign: async () => 0,
    }),
  };
});

const app = createApp();

beforeEach(async () => {
  sent.length = 0;
  await db.delete(passwordResetTokens);
  await db.delete(sessions);
  await db.delete(users);
});

async function csrfAgent() {
  const agent = request.agent(app);
  const csrf = (await agent.get('/api/csrf-token')).body.csrfToken as string;
  return { agent, csrf };
}

async function register(email: string) {
  const { agent, csrf } = await csrfAgent();
  const res = await agent
    .post('/api/auth/register')
    .set('X-CSRF-Token', csrf)
    .send({ email, password: 'correct horse battery staple', displayName: 'Mail' });
  return res.body.user.id as string;
}

async function requestLink(path: string, email: string) {
  const { agent, csrf } = await csrfAgent();
  const res = await agent.post(`/api/auth/${path}`).set('X-CSRF-Token', csrf).send({ email });
  await Promise.all(tokens.pending); // the route does not await the token or the send
  await new Promise((resolve) => setTimeout(resolve, 10));
  const token = /#([A-Za-z0-9_-]{43})/.exec(sent.at(-1)?.text ?? '')?.[1];
  return { res, token };
}

async function post(path: string, body: object) {
  const { agent, csrf } = await csrfAgent();
  const res = await agent.post(`/api/auth/${path}`).set('X-CSRF-Token', csrf).send(body);
  return { agent, res };
}

describe('email links', () => {
  it('answers the same for an unknown email and sends nothing', async () => {
    await register('known@example.com');
    const known = await requestLink('magic-link', 'known@example.com');
    sent.length = 0;
    for (const path of ['forgot-password', 'magic-link']) {
      const unknown = await requestLink(path, 'nobody@example.com');
      expect(unknown.res.status).toBe(200);
      expect(unknown.res.body).toEqual(known.res.body);
    }
    expect(sent).toHaveLength(0);
  });

  it('answers before the token queries finish', async () => {
    await register('slow@example.com');
    let release!: () => void;
    tokens.gate = new Promise((resolve) => (release = resolve));
    try {
      const { agent, csrf } = await csrfAgent();
      const res = await agent
        .post('/api/auth/magic-link')
        .set('X-CSRF-Token', csrf)
        .send({ email: 'slow@example.com' })
        .timeout(2000);
      expect(res.status).toBe(200);
    } finally {
      tokens.gate = null;
      release();
      await Promise.all(tokens.pending);
    }
  });

  it('links point at the page with the token in the fragment', async () => {
    await register('frag@example.com');
    await requestLink('forgot-password', 'frag@example.com');
    expect(sent[0]!.text).toMatch(/http:\/\/localhost:5174\/reset-password#[A-Za-z0-9_-]{43}/);
    await requestLink('magic-link', 'frag@example.com');
    expect(sent[1]!.text).toMatch(/http:\/\/localhost:5174\/magic-link#[A-Za-z0-9_-]{43}/);
  });

  it('a magic link signs in once and only once', async () => {
    await register('magic@example.com');
    const { token } = await requestLink('magic-link', 'magic@example.com');
    const first = await post('magic-link/verify', { token });
    expect(first.res.status).toBe(200);
    expect(first.res.body.csrfToken).toEqual(expect.any(String));
    expect((await first.agent.get('/api/auth/me')).body.user.email).toBe('magic@example.com');
    expect((await post('magic-link/verify', { token })).res.status).toBe(401);
  });

  it('a reset token cannot sign in and a magic token cannot reset', async () => {
    await register('kinds@example.com');
    const reset = (await requestLink('forgot-password', 'kinds@example.com')).token;
    const magic = (await requestLink('magic-link', 'kinds@example.com')).token;
    expect((await post('magic-link/verify', { token: reset })).res.status).toBe(401);
    expect(
      (await post('reset-password', { token: magic, password: 'a fresh long phrase 55' })).res
        .status,
    ).toBe(401);
  });

  it('a newer link retires the older one', async () => {
    await register('newer@example.com');
    const older = (await requestLink('magic-link', 'newer@example.com')).token;
    const newer = (await requestLink('magic-link', 'newer@example.com')).token;
    expect((await post('magic-link/verify', { token: older })).res.status).toBe(401);
    expect((await post('magic-link/verify', { token: newer })).res.status).toBe(200);
  });

  it('expired links are refused', async () => {
    const id = await register('old@example.com');
    const { token } = await requestLink('magic-link', 'old@example.com');
    await db
      .update(passwordResetTokens)
      .set({ expiresAt: new Date(Date.now() - 1000) })
      .where(eq(passwordResetTokens.userId, id));
    expect((await post('magic-link/verify', { token })).res.status).toBe(401);
  });

  it('a reset changes the password, revokes every session and works once', async () => {
    const id = await register('reset@example.com');
    expect(await db.select().from(sessions).where(eq(sessions.userId, id))).toHaveLength(1);
    const { token } = await requestLink('forgot-password', 'reset@example.com');

    const ok = await post('reset-password', { token, password: 'a fresh long phrase 55' });
    expect(ok.res.status).toBe(200);
    expect(await db.select().from(sessions).where(eq(sessions.userId, id))).toHaveLength(0);
    expect(
      (await post('reset-password', { token, password: 'another long phrase 66' })).res.status,
    ).toBe(401);

    const login = await post('login', {
      email: 'reset@example.com',
      password: 'a fresh long phrase 55',
    });
    expect(login.res.status).toBe(200);
  });
});
