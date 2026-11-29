import { randomBytes, createHash } from 'node:crypto';
import { and, eq, isNull, gt } from 'drizzle-orm';
import { db } from '../db/client';
import { passwordResetTokens, sessions, users } from '../db/schema';
import { hashPassword } from '../auth/password';

export class ResetError extends Error {
  constructor(
    message: string,
    public statusCode = 400,
  ) {
    super(message);
  }
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export type TokenKind = 'reset' | 'magic';

export const TOKEN_TTL_MINUTES: Record<TokenKind, number> = { reset: 60, magic: 15 };

/**
 * Generates an emailed token of the given kind. Returns the raw token (only ever sent by mail).
 * Returns null if the email doesn't exist; the caller should still respond 200 to prevent
 * enumeration. A new token retires the user's older unused ones of the same kind.
 */
export async function createEmailToken(email: string, kind: TokenKind): Promise<string | null> {
  const normalised = email.trim().toLowerCase();
  const [user] = await db.select().from(users).where(eq(users.email, normalised)).limit(1);
  if (!user) return null;

  const token = randomBytes(32).toString('base64url');
  const now = new Date();

  await db
    .update(passwordResetTokens)
    .set({ usedAt: now })
    .where(
      and(
        eq(passwordResetTokens.userId, user.id),
        eq(passwordResetTokens.kind, kind),
        isNull(passwordResetTokens.usedAt),
      ),
    );
  await db.insert(passwordResetTokens).values({
    userId: user.id,
    kind,
    tokenHash: hashToken(token),
    expiresAt: new Date(now.getTime() + TOKEN_TTL_MINUTES[kind] * 60_000),
  });

  return token;
}

export const createResetToken = (email: string) => createEmailToken(email, 'reset');

/** Claims a token in the same statement that checks it, so two racing requests cannot both win.
 *  Returns the user id, or null when the token is unknown, used, expired or of another kind. */
export async function consumeEmailToken(token: string, kind: TokenKind): Promise<string | null> {
  const now = new Date();
  const [row] = await db
    .update(passwordResetTokens)
    .set({ usedAt: now })
    .where(
      and(
        eq(passwordResetTokens.tokenHash, hashToken(token)),
        eq(passwordResetTokens.kind, kind),
        isNull(passwordResetTokens.usedAt),
        gt(passwordResetTokens.expiresAt, now),
      ),
    )
    .returning({ userId: passwordResetTokens.userId });
  return row?.userId ?? null;
}

/**
 * Resets the password given a valid token. Single-use: the token is consumed on success.
 */
export async function resetPassword(token: string, newPassword: string): Promise<void> {
  if (newPassword.length < 8) throw new ResetError('Password must be at least 8 characters');
  if (newPassword.length > 128) throw new ResetError('Password too long');

  // Claim the token in the same statement that checks it. A select followed by an update let two
  // requests racing with one token both pass the check, so "single use" held only one at a time.
  const userId = await consumeEmailToken(token, 'reset');
  if (!userId) throw new ResetError('Invalid or expired reset link', 401);
  const now = new Date();

  const passwordHash = await hashPassword(newPassword);

  await db.update(users).set({ passwordHash }).where(eq(users.id, userId));

  // Consume every outstanding token for this account, not just the one presented: a reset is the
  // point where someone proves control of the mailbox, so any older link still in flight (or held
  // by whoever prompted the reset) must stop working.
  await db
    .update(passwordResetTokens)
    .set({ usedAt: now })
    .where(and(eq(passwordResetTokens.userId, userId), isNull(passwordResetTokens.usedAt)));

  // A reset is the one action that has to evict existing logins. Without this, someone who had
  // already stolen a session keeps it after the owner changes their password, which is exactly
  // the case a reset is meant to end.
  await db.delete(sessions).where(eq(sessions.userId, userId));
}
