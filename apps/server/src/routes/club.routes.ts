import { Router, type Request } from 'express';
import { randomBytes, randomUUID } from 'node:crypto';
import { and, eq, isNull } from 'drizzle-orm';
import { db } from '../db/client';
import { users } from '../db/schema';
import { hashPassword } from '../auth/password';
import { bindUserToSession } from '../auth/session';
import { createClubSso, STATE_COOKIE, type ClubPlayer } from '../auth/club-sso';
import { mergeGuestStatsIntoUser } from '../services/statsService';
import { generateCsrfToken } from '../middleware/csrf';
import { isOffensiveName } from '../utils/nameFilter';
import { env } from '../env';
import { logger } from '../logger';

// "Sign in with Futile Club". Contract: Club's SSO.md.
export const clubRouter = Router();

const club = createClubSso({
  client: 'chorusify',
  publicUrl: env.PUBLIC_URL,
  clubUrl: env.CLUB_URL,
});
const stateCookie = (req: Request) => ({
  httpOnly: true,
  secure: req.secure,
  sameSite: 'lax' as const,
  path: '/auth/club',
});

const RETURN_COOKIE = 'club_sso_return';

clubRouter.get('/start', (req, res) => {
  const { url, state } = club.start();
  res.cookie(STATE_COOKIE, state, { ...stateCookie(req), maxAge: 10 * 60 * 1000 });
  const back = req.query.return;
  // Same-origin paths only, so the callback cannot be turned into an open redirect.
  if (typeof back === 'string' && /^\/(?![/\\])/.test(back) && back.length <= 200)
    res.cookie(RETURN_COOKIE, back, { ...stateCookie(req), maxAge: 10 * 60 * 1000 });
  res.redirect(url);
});

/** Sets club_sub on a user that has none yet. False when the row is already linked to another Club account. */
async function link(userId: string, sub: string): Promise<boolean> {
  const rows = await db
    .update(users)
    .set({ clubSub: sub })
    .where(and(eq(users.id, userId), isNull(users.clubSub)))
    .returning({ id: users.id });
  return rows.length > 0;
}

/** By club_sub, else the signed-in user, else the matching email, else a new user. */
async function findOrCreate(req: Request, player: ClubPlayer): Promise<string> {
  const [known] = await db.select().from(users).where(eq(users.clubSub, player.sub)).limit(1);
  if (known) return known.id;

  if (req.session.userId) {
    if (await link(req.session.userId, player.sub)) return req.session.userId;
    throw new Error('signed-in account is linked to another Club account');
  }

  const email = player.email.trim().toLowerCase();
  const [byEmail] = await db.select().from(users).where(eq(users.email, email)).limit(1);
  // Chorusify never verified emails at sign-up, so a matching address proves nothing: sign in here first, then use Club.
  if (byEmail)
    throw new Error('an account with this email exists; sign in to it first to link Club');

  const name = player.name?.trim().slice(0, 40);
  const id = randomUUID();
  await db.insert(users).values({
    id,
    email,
    // No password: a random one nobody knows. Reset and emailed sign-in links still work.
    passwordHash: await hashPassword(randomBytes(32).toString('hex')),
    displayName: name && !isOffensiveName(name) ? name : 'Player',
    clubSub: player.sub,
  });
  await mergeGuestStatsIntoUser(req.session.guestId, id);
  return id;
}

clubRouter.get('/callback', async (req, res) => {
  const state = req.cookies?.[STATE_COOKIE] as string | undefined;
  const back = (req.cookies?.[RETURN_COOKIE] as string | undefined) ?? '/';
  res.clearCookie(STATE_COOKIE, stateCookie(req));
  res.clearCookie(RETURN_COOKIE, stateCookie(req));
  try {
    const player = await club.finish(req.query, state);
    const userId = await findOrCreate(req, player);
    // Same steps as /api/auth/login.
    await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, userId));
    await bindUserToSession(req, res, userId);
    generateCsrfToken(req, res, { overwrite: true });
    res.redirect(`${env.PUBLIC_URL}${back}`);
  } catch (err) {
    logger.warn({ err }, 'Futile Club sign-in failed');
    res.redirect(`${env.PUBLIC_URL}/?club=failed`);
  }
});
