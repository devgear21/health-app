import "server-only";

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";

import { db } from "@/server/db";
import * as authSchema from "@/server/db/auth-schema";
import { env } from "@/server/env";
import { enqueueAuthEmail } from "@/server/notifications/enqueue-auth-email";

export const auth = betterAuth({
  appName: "Health Leaderboard",
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,
  trustedOrigins: env.TRUSTED_ORIGINS,
  database: drizzleAdapter(db, { provider: "pg", schema: authSchema }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    requireEmailVerification: true,
    revokeSessionsOnPasswordReset: true,
    sendResetPassword: async ({ user, url }) => enqueueAuthEmail("password_reset", user.email, url),
  },
  emailVerification: {
    sendOnSignUp: true,
    sendOnSignIn: true,
    sendVerificationEmail: async ({ user, url }) => enqueueAuthEmail("verification", user.email, url),
  },
  // 30 days, renewed at most daily while in use, so the installed app rarely asks friends to sign in again.
  // A password reset still revokes every session.
  session: {
    expiresIn: 60 * 60 * 24 * 30,
    updateAge: 60 * 60 * 24,
  },
  rateLimit: {
    enabled: true,
    storage: "database",
    modelName: "authRateLimit",
  },
  advanced: {
    useSecureCookies: env.NODE_ENV === "production",
    database: { generateId: "uuid" },
  },
});
