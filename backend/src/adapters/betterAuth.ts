import { PrismaClient } from '@prisma/client';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { fromNodeHeaders, toNodeHandler } from 'better-auth/node';
import { Logger } from '../lib/logger';
import { Sessions } from '../ports';

export interface BetterAuthSettings {
  db: PrismaClient;
  logger: Logger;
  /** Signs the session cookie and encrypts what Better Auth keeps; changing it signs everyone out. */
  secret: string;
  /** The public site URL. Google returns to `<baseURL>/api/auth/callback/google`. */
  baseURL: string;
  /** Origins allowed to call the auth endpoints and to be returned to after sign-in. */
  trustedOrigins: string[];
  google: { clientId: string; clientSecret: string };
}

/**
 * Google sign-in with Better Auth, sessions in Postgres. The session is an httpOnly cookie; Better Auth creates the
 * user, with their Google account, the first time they sign in.
 */
export function createBetterAuthSessions({
  db,
  logger,
  secret,
  baseURL,
  trustedOrigins,
  google,
}: BetterAuthSettings): Sessions {
  const auth = betterAuth({
    database: prismaAdapter(db, { provider: 'postgresql' }),
    secret,
    baseURL,
    basePath: '/api/auth',
    trustedOrigins,
    socialProviders: { google },
    // Ids come from the database's uuid() defaults, like every other table's.
    advanced: { database: { generateId: 'uuid' } },
    // The app's own rate limit counts each client behind the two proxies; Better Auth would only see the proxies.
    rateLimit: { enabled: false },
    telemetry: { enabled: false },
    // Warnings and errors only (Better Auth's default level). Other arguments may hold user data; an Error is kept.
    logger: {
      log: (level, message, ...args) =>
        level === 'error'
          ? logger.error(
              `Better Auth: ${message}`,
              args.find((arg) => arg instanceof Error),
            )
          : logger.info(`Better Auth ${level}: ${message}`),
    },
  });

  return {
    handler: toNodeHandler(auth),
    async userOf(headers) {
      // Only reads. A refresh here would extend the session in the database, but its new cookie would never reach
      // the browser; /api/auth/get-session, which the frontend calls on load and on focus, refreshes both.
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(headers),
        query: { disableRefresh: true },
      });
      if (!session) return null;
      const { id, email, name, createdAt, updatedAt } = session.user;
      return { id, email, name, createdAt, updatedAt };
    },
  };
}
