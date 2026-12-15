/**
 * Player accounts (kyp/backend/auth-and-permissions.md section 11, decision BE-0020): register, confirm the
 * email, log in and out, forgotten, reset and changed passwords.
 *
 * Nothing here tells a stranger which emails have an account:
 * - Register gives one answer for a new and a used email. A new email gets a confirmation link; a used one
 *   gets an email saying it already has an account, with links to log in or reset the password.
 * - Login gives one answer for an unknown email and a wrong password, and always runs the password hash.
 * - Forgot-password gives one answer, and only an existing active account gets a link.
 *
 * Unconfirmed accounts can log in; the features that need a confirmed email check `isEmailVerified`.
 */
import {
  isUniqueConstraintError,
  runInTransaction,
  type DatabaseClient,
  type Transaction,
} from '@zappyo/database';
import {
  playerPreferencesOf,
  type Player,
  type PlayerAuthMessage,
  type PlayerRegisterBody,
} from '@zappyo/validation';
import type { Logger } from 'pino';

import { deriveCsrfToken } from '../../common/auth/csrf-token.js';
import type { PlayerSessionContext } from '../../common/auth/player-session.js';
import {
  generateToken,
  hashPassword,
  sha256Hex,
  verifyPassword,
} from '../../common/crypto/index.js';
import type { EmailOutbox } from '../../common/email/index.js';
import {
  ForbiddenError,
  UnauthenticatedError,
  ValidationError,
} from '../../common/errors/index.js';
import type { RequestContext } from '../../common/http/request-context.js';
import type { RateLimiter } from '../../common/rate-limit/rate-limiter.js';
import type { Clock } from '../../common/time/clock.js';
import type { PlayerAuthRepository, PlayerTokenPurpose } from './player-auth.repository.js';
import type { PlayerSessionService, StartedPlayerSession } from './player-sessions.service.js';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

/** How long the link in the confirmation email works. */
export const VERIFY_LINK_LIFETIME_MS = 24 * HOUR;
/** How long the link in the password-reset email works. */
export const PLAYER_RESET_LINK_LIFETIME_MS = 30 * MINUTE;

/** The one answer to "register", whether the email already had an account or not. */
export const REGISTER_ANSWER: PlayerAuthMessage = {
  message: 'Almost done! We have sent you an email. Open the link in it to continue.',
};

/** The one answer to "forgot password", whether the email has an account or not. */
export const PLAYER_FORGOT_PASSWORD_ANSWER: PlayerAuthMessage = {
  message: 'If an account uses this email, we have sent it a link to set a new password.',
};

const INVALID_CREDENTIALS_MESSAGE = 'The email or password is not right.';
const INVALID_LINK_MESSAGE = 'This link has expired or was already used. Ask for a new one.';

export interface PlayerAuthService {
  register(body: PlayerRegisterBody, context: RequestContext): Promise<PlayerAuthMessage>;
  verifyEmail(token: string): Promise<void>;
  /** Email a new confirmation link to a signed-in player whose email is not confirmed yet. */
  resendVerification(session: PlayerSessionContext, context: RequestContext): Promise<void>;
  /** Starts a session: its token is for the cookie, `current` is the answer. */
  login(
    input: { email: string; password: string },
    context: RequestContext,
  ): Promise<{ session: StartedPlayerSession; current: { player: Player; csrfToken: string } }>;
  /** End the session of a raw cookie token, if it is still open. */
  endSessionOfToken(token: string): Promise<void>;
  currentSession(
    session: PlayerSessionContext | null,
    token: string | null,
  ): { player: Player | null; csrfToken: string | null };
  logout(session: PlayerSessionContext): Promise<void>;
  logoutEverywhere(session: PlayerSessionContext): Promise<void>;
  forgotPassword(email: string, context: RequestContext): Promise<PlayerAuthMessage>;
  resetPassword(input: { token: string; password: string }): Promise<void>;
  /** Returns the session's new token; the old one stops working. */
  changePassword(
    session: PlayerSessionContext,
    input: { currentPassword: string; newPassword: string },
  ): Promise<StartedPlayerSession>;
}

export interface PlayerAuthServiceDependencies {
  database: DatabaseClient;
  repository: PlayerAuthRepository;
  sessions: PlayerSessionService;
  emailOutbox: EmailOutbox;
  rateLimiter: RateLimiter;
  logger: Logger;
  clock: Clock;
  /** The website origin: emailed links point there. */
  webOrigin: string;
  /** The `registration.isOpen` setting, read on every registration. */
  readRegistrationOpen: () => Promise<boolean>;
}

export function createPlayerAuthService({
  database,
  repository,
  sessions,
  emailOutbox,
  rateLimiter,
  logger,
  clock,
  webOrigin,
  readRegistrationOpen,
}: PlayerAuthServiceDependencies): PlayerAuthService {
  // Checked when the email is unknown, so a wrong email takes as long as a wrong password.
  let dummyHash: Promise<string> | undefined;
  const getDummyHash = (): Promise<string> => (dummyHash ??= hashPassword(generateToken()));

  function linkTo(path: string, token?: string): string {
    const url = new URL(path, webOrigin);
    if (token !== undefined) {
      url.searchParams.set('token', token);
    }
    return url.toString();
  }

  /** Not awaited by callers' answers: a queue failure is only logged, never shown (or revealed). */
  function queueEmail(
    email: Parameters<EmailOutbox['send']>[0],
    context: RequestContext,
    playerUserId: string,
  ): void {
    emailOutbox.send(email, { requestId: context.requestId }).catch((error: unknown) => {
      logger.error({ err: error, playerUserId, template: email.template }, 'email not queued');
    });
  }

  /** A fresh single-use token of this purpose; older unused ones of the same purpose stop working. */
  async function issueToken(
    playerUserId: string,
    purpose: PlayerTokenPurpose,
    lifetimeMs: number,
  ): Promise<{ token: string; tokenId: string; expiresAt: Date }> {
    const token = generateToken();
    const expiresAt = new Date(clock.now().getTime() + lifetimeMs);
    const { id } = await runInTransaction(database, (transaction) =>
      repository.replaceToken(transaction, {
        playerUserId,
        purpose,
        tokenHash: sha256Hex(token),
        expiresAt,
      }),
    );
    return { token, tokenId: id, expiresAt };
  }

  function sendVerifyEmail(
    player: { id: string; email: string; displayName: string },
    issued: { token: string; tokenId: string; expiresAt: Date },
    context: RequestContext,
  ): void {
    queueEmail(
      {
        template: 'player-verify-email',
        to: player.email,
        dedupeKey: `player-verify-email:${issued.tokenId}`,
        variables: {
          displayName: player.displayName,
          verifyUrl: linkTo('/verify-email', issued.token),
          expiresAt: issued.expiresAt.toISOString(),
        },
      },
      context,
      player.id,
    );
  }

  /** Spend a token once, inside the transaction that acts on it. */
  async function claimToken(
    token: string,
    purpose: PlayerTokenPurpose,
    act: (transaction: Transaction, playerUserId: string, now: Date) => Promise<void>,
  ): Promise<string> {
    const now = clock.now();
    const found = await repository.findUsableToken(sha256Hex(token), purpose, now);
    if (found === null) {
      throw new ValidationError('INVALID_TOKEN', INVALID_LINK_MESSAGE);
    }
    await runInTransaction(database, async (transaction) => {
      // Claimed inside the transaction: of two requests with the same token, only one gets here.
      if (!(await repository.useToken(transaction, found.id, now))) {
        throw new ValidationError('INVALID_TOKEN', INVALID_LINK_MESSAGE);
      }
      await act(transaction, found.playerUserId, now);
    });
    return found.playerUserId;
  }

  return {
    async register({ email, password, displayName }, context) {
      if (!(await readRegistrationOpen())) {
        throw new ForbiddenError(
          'REGISTRATION_CLOSED',
          'New accounts cannot be created right now.',
        );
      }
      // Per email as well as per IP, so one address cannot be flooded with emails from many places.
      await rateLimiter.consume('register', `email:${email}`);
      // Hashed before the lookup, so a used email answers as slowly as a new one.
      const passwordHash = await hashPassword(password);
      const existing = await repository.findByEmail(email);
      if (existing !== null) {
        if (existing.isActive) {
          queueEmail(
            {
              template: 'player-account-exists',
              to: existing.email,
              // At most one such email per hour, however often the form is sent.
              dedupeKey: `player-account-exists:${existing.id}:${Math.floor(clock.now().getTime() / HOUR)}`,
              variables: {
                displayName: existing.displayName,
                loginUrl: linkTo('/login'),
                forgotPasswordUrl: linkTo('/forgot-password'),
              },
            },
            context,
            existing.id,
          );
        }
        return REGISTER_ANSWER;
      }

      const token = generateToken();
      const expiresAt = new Date(clock.now().getTime() + VERIFY_LINK_LIFETIME_MS);
      let created: { playerUserId: string; tokenId: string };
      try {
        created = await runInTransaction(database, async (transaction) => {
          const player = await repository.create(transaction, { email, passwordHash, displayName });
          const issued = await repository.replaceToken(transaction, {
            playerUserId: player.id,
            purpose: 'EMAIL_VERIFY',
            tokenHash: sha256Hex(token),
            expiresAt,
          });
          return { playerUserId: player.id, tokenId: issued.id };
        });
      } catch (error) {
        // Two registrations of the same email at once: the other one won; same answer.
        if (isUniqueConstraintError(error)) {
          return REGISTER_ANSWER;
        }
        throw error;
      }
      sendVerifyEmail(
        { id: created.playerUserId, email, displayName },
        { token, tokenId: created.tokenId, expiresAt },
        context,
      );
      return REGISTER_ANSWER;
    },

    async verifyEmail(token) {
      const playerUserId = await claimToken(token, 'EMAIL_VERIFY', (transaction, id, now) =>
        repository.markEmailVerified(transaction, id, now),
      );
      // Open sessions reload the player, so `isEmailVerified` is right on the next request.
      await sessions.refreshAllOf(playerUserId);
    },

    async resendVerification(session, context) {
      await rateLimiter.consume('email-resend', `player:${session.playerUserId}`);
      const player = await repository.findById(session.playerUserId);
      if (player === null || player.emailVerifiedAt !== null) {
        return;
      }
      const issued = await issueToken(player.id, 'EMAIL_VERIFY', VERIFY_LINK_LIFETIME_MS);
      sendVerifyEmail(player, issued, context);
    },

    async login({ email, password }, context) {
      await rateLimiter.consume('player-login', `email:${email}`);
      const player = await repository.findByEmail(email);
      // The password is always checked, so an unknown email and a wrong password take as long.
      const check = await verifyPassword(player?.passwordHash ?? (await getDummyHash()), password);
      if (player === null || !player.isActive || !check.valid) {
        throw new UnauthenticatedError('INVALID_CREDENTIALS', INVALID_CREDENTIALS_MESSAGE);
      }
      if (check.needsRehash) {
        await repository.updatePasswordHash(player.id, await hashPassword(password));
      }
      const started = await sessions.start({
        playerUserId: player.id,
        userAgent: context.userAgent,
      });
      await repository.recordLogin(player.id, clock.now());
      return {
        session: started,
        current: {
          player: {
            id: player.id,
            email: player.email,
            displayName: player.displayName,
            isEmailVerified: player.emailVerifiedAt !== null,
            preferences: playerPreferencesOf(player.preferences),
          },
          csrfToken: deriveCsrfToken(started.token),
        },
      };
    },

    endSessionOfToken(token) {
      return sessions.endByToken(token);
    },

    currentSession(session, token) {
      if (session === null || token === null) {
        return { player: null, csrfToken: null };
      }
      return {
        player: {
          id: session.playerUserId,
          email: session.email,
          displayName: session.displayName,
          isEmailVerified: session.isEmailVerified,
          preferences: session.preferences,
        },
        csrfToken: deriveCsrfToken(token),
      };
    },

    async logout(session) {
      await sessions.end(session.sessionId);
    },

    async logoutEverywhere(session) {
      await sessions.endAllOf(session.playerUserId);
    },

    async forgotPassword(email, context) {
      await rateLimiter.consume('password-reset', `email:${email}`);
      const player = await repository.findByEmail(email);
      if (player === null || !player.isActive) {
        return PLAYER_FORGOT_PASSWORD_ANSWER;
      }
      const issued = await issueToken(player.id, 'PASSWORD_RESET', PLAYER_RESET_LINK_LIFETIME_MS);
      queueEmail(
        {
          template: 'player-password-reset',
          to: player.email,
          dedupeKey: `player-password-reset:${issued.tokenId}`,
          variables: {
            displayName: player.displayName,
            resetUrl: linkTo('/reset-password', issued.token),
            expiresAt: issued.expiresAt.toISOString(),
          },
        },
        context,
        player.id,
      );
      return PLAYER_FORGOT_PASSWORD_ANSWER;
    },

    async resetPassword({ token, password }) {
      const passwordHash = await hashPassword(password);
      const playerUserId = await claimToken(
        token,
        'PASSWORD_RESET',
        async (transaction, id, now) => {
          await repository.setPassword(transaction, id, passwordHash);
          // The link reached the inbox, so the email is confirmed too.
          await repository.markEmailVerified(transaction, id, now);
        },
      );
      // Whoever knew the old password is logged out everywhere. The player logs in with the new one.
      await sessions.endAllOf(playerUserId);
    },

    async changePassword(session, { currentPassword, newPassword }) {
      const player = await repository.findById(session.playerUserId);
      if (player === null) {
        throw new UnauthenticatedError('UNAUTHENTICATED', 'Please log in again.');
      }
      const check = await verifyPassword(player.passwordHash, currentPassword);
      if (!check.valid) {
        throw new UnauthenticatedError(
          'INVALID_CREDENTIALS',
          'Your current password is not right.',
        );
      }
      if (newPassword === currentPassword) {
        throw new ValidationError(
          'VALIDATION_ERROR',
          'Choose a new password that is different from the current one.',
        );
      }
      const passwordHash = await hashPassword(newPassword);
      await runInTransaction(database, (transaction) =>
        repository.setPassword(transaction, player.id, passwordHash),
      );
      await sessions.endAllOf(player.id, session.sessionId);
      return sessions.renewToken(session.sessionId, session.expiresAt);
    },
  };
}
