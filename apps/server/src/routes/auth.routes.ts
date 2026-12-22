import { Router } from 'express';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { eq } from 'drizzle-orm';
import { db } from '../db/client';
import { users } from '../db/schema';
import { hashPassword, verifyPassword } from '../auth/password';
import { bindUserToSession, destroySession } from '../auth/session';
import { mergeGuestStatsIntoUser } from '../services/statsService';
import { validate } from '../middleware/validate';
import { authRateLimiter, emailRateLimiter } from '../middleware/rateLimiters';
import { generateCsrfToken } from '../middleware/csrf';
import { asyncHandler } from '../middleware/asyncHandler';
import {
  consumeEmailToken,
  createEmailToken,
  resetPassword,
  ResetError,
  TOKEN_TTL_MINUTES,
  type TokenKind,
} from '../services/passwordResetService';
import { env } from '../env';
import { logger } from '../logger';
import { createMailer, layout, passwordReset, type Mail } from '../mail/mailer';
import { isOffensiveName } from '../utils/nameFilter';
import { effectiveRole, isAdminEmail } from '../auth/roles';
import {
  passwordProblems,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
} from '../utils/passwordPolicy';

export const authRouter = Router();

const registerSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
  displayName: z.string().trim().min(1).max(40),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(128),
});

function toPublicUser(user: {
  id: string;
  email: string;
  displayName: string;
  role?: string;
  clubSub?: string | null;
}) {
  // These only decide which links the client shows: every privileged route re-checks server side.
  const role = effectiveRole(user);
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    role,
    isAdmin: role === 'admin',
    club: Boolean(user.clubSub),
  };
}

authRouter.post('/register', authRateLimiter, validate(registerSchema), async (req, res) => {
  const { email, password, displayName } = req.body as z.infer<typeof registerSchema>;

  // Checked here as well as in the client form: the form is a courtesy, this is the rule.
  const problems = passwordProblems(password, { email, displayName });
  if (problems.length > 0) {
    res.status(400).json({ error: problems[0], problems });
    return;
  }

  if (isOffensiveName(displayName)) {
    res.status(400).json({ error: 'That name is not allowed. Please choose another.' });
    return;
  }

  // Addresses are not verified, so whoever registered this one first would become admin. Same
  // answer as a taken address, which is what it is meant to be.
  if (isAdminEmail(email) && !env.ADMIN_REGISTRATION_OPEN) {
    res.status(409).json({ error: 'An account with that email already exists' });
    return;
  }

  const existingRows = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const existing = existingRows[0];
  if (existing) {
    res.status(409).json({ error: 'An account with that email already exists' });
    return;
  }

  const passwordHash = await hashPassword(password);
  const id = randomUUID();
  const guestId = req.session.guestId;

  await db.insert(users).values({ id, email, passwordHash, displayName });
  await mergeGuestStatsIntoUser(guestId, id);
  await bindUserToSession(req, res, id);
  // Rotating the session invalidates the CSRF token the client is holding — issue a fresh one
  // bound to the new session so the very next state-changing request doesn't get rejected.
  const csrfToken = generateCsrfToken(req, res, { overwrite: true });

  res.status(201).json({ user: toPublicUser({ id, email, displayName }), csrfToken });
});

authRouter.post('/login', authRateLimiter, validate(loginSchema), async (req, res) => {
  const { email, password } = req.body as z.infer<typeof loginSchema>;

  const userRows = await db.select().from(users).where(eq(users.email, email)).limit(1);
  const user = userRows[0];
  const genericError = { error: 'Invalid email or password' };

  if (!user) {
    // Still hash something to keep response timing similar whether or not the account exists.
    await hashPassword(password);
    res.status(401).json(genericError);
    return;
  }

  const valid = await verifyPassword(user.passwordHash, password);
  if (!valid) {
    res.status(401).json(genericError);
    return;
  }

  await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
  await bindUserToSession(req, res, user.id);
  const csrfToken = generateCsrfToken(req, res, { overwrite: true });

  res.json({ user: toPublicUser(user), csrfToken });
});

authRouter.post(
  '/logout',
  asyncHandler(async (req, res) => {
    await destroySession(req, res);
    const csrfToken = generateCsrfToken(req, res, { overwrite: true });
    res.json({ ok: true, csrfToken });
  }),
);

const mailer = createMailer({ apiKey: env.BREVO_API_KEY, from: env.MAIL_FROM, app: 'Chorusify' });

const emailLinks: Record<TokenKind, { page: string; mail: (url: string) => Mail }> = {
  reset: {
    page: 'reset-password',
    mail: (url) => passwordReset({ app: 'Chorusify', url, minutes: TOKEN_TTL_MINUTES.reset }),
  },
  magic: {
    page: 'magic-link',
    mail: (url) =>
      layout({
        app: 'Chorusify',
        subject: 'Your Chorusify sign-in link',
        title: 'Sign in to Chorusify',
        lines: [
          'Someone asked for a sign-in link for this account. Use the button below to log in.',
        ],
        button: { label: 'Log in', url },
        note: `The link works for ${TOKEN_TTL_MINUTES.magic} minutes and only once. If it was not you, ignore this email.`,
      }),
  },
};

/** Mints a token and mails it. The caller answers the same 200 whatever happens here. */
async function sendEmailLink(email: string, kind: TokenKind): Promise<void> {
  const token = await createEmailToken(email, kind);
  if (!token) return;
  // Token in the fragment: it never reaches a server, and a mail scanner fetching the page with GET
  // cannot spend it because only the page's POST does.
  const url = `${env.PUBLIC_URL}/${emailLinks[kind].page}#${token}`;
  // Only when NODE_ENV is *explicitly* development: NODE_ENV defaults to production, so a deploy
  // that forgot to set it never writes a working link to the logs.
  if (!mailer.enabled && env.NODE_ENV === 'development') logger.info(`[mail] ${kind} link: ${url}`);
  await mailer.send(email, emailLinks[kind].mail(url));
}

const emailRequestSchema = z.object({ email: z.string().trim().toLowerCase().email().max(254) });

for (const [path, kind] of [
  ['/forgot-password', 'reset'],
  ['/magic-link', 'magic'],
] as const) {
  authRouter.post(
    path,
    authRateLimiter,
    validate(emailRequestSchema),
    emailRateLimiter,
    asyncHandler(async (req, res) => {
      const { email } = req.body as z.infer<typeof emailRequestSchema>;
      // Not awaited: the token queries and the send only run for a known account, so waiting on
      // them would let response time reveal whether it exists. Always 200 for the same reason.
      void sendEmailLink(email, kind).catch((err: unknown) =>
        logger.error({ err, kind }, 'Sending email link failed'),
      );
      res.json({ ok: true });
    }),
  );
}

const magicSchema = z.object({ token: z.string().min(1).max(128) });

authRouter.post(
  '/magic-link/verify',
  authRateLimiter,
  validate(magicSchema),
  asyncHandler(async (req, res) => {
    const { token } = req.body as z.infer<typeof magicSchema>;
    const userId = await consumeEmailToken(token, 'magic');
    const user = userId
      ? (await db.select().from(users).where(eq(users.id, userId)).limit(1))[0]
      : undefined;
    if (!user) {
      res.status(401).json({ error: 'Invalid or expired sign-in link' });
      return;
    }

    // Same steps as /login.
    await db.update(users).set({ lastLoginAt: new Date() }).where(eq(users.id, user.id));
    await bindUserToSession(req, res, user.id);
    const csrfToken = generateCsrfToken(req, res, { overwrite: true });

    res.json({ user: toPublicUser(user), csrfToken });
  }),
);

const resetSchema = z.object({
  token: z.string().min(1).max(128),
  password: z.string().min(PASSWORD_MIN_LENGTH).max(PASSWORD_MAX_LENGTH),
});

authRouter.post(
  '/reset-password',
  authRateLimiter,
  validate(resetSchema),
  asyncHandler(async (req, res) => {
    const { token, password } = req.body as z.infer<typeof resetSchema>;
    // No email or name to compare against here — the token identifies the account, and looking
    // it up just to reject a password would leak whether the token is valid before it is used.
    const problems = passwordProblems(password);
    if (problems.length > 0) {
      res.status(400).json({ error: problems[0], problems });
      return;
    }
    try {
      await resetPassword(token, password);
      res.json({ ok: true });
    } catch (err) {
      if (err instanceof ResetError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      throw err;
    }
  }),
);

authRouter.get(
  '/me',
  asyncHandler(async (req, res) => {
    if (!req.session.userId) {
      res.json({ user: null, guestId: req.session.guestId });
      return;
    }

    const userRows = await db.select().from(users).where(eq(users.id, req.session.userId)).limit(1);
    const user = userRows[0];
    if (!user) {
      res.json({ user: null, guestId: req.session.guestId });
      return;
    }

    res.json({ user: toPublicUser(user) });
  }),
);
