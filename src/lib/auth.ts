// Better Auth — email + password, Argon2id via @node-rs/argon2 (ADR-0042).
import 'server-only'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { nextCookies } from 'better-auth/next-js'
import { APIError } from 'better-auth/api'
import { db } from '@/lib/db'
import * as schema from '@/db/schema'
import { hashPassword, verifyPassword } from '@/lib/password'

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: 'pg',
    schema: {
      user: schema.users,
      session: schema.sessions,
      account: schema.authAccounts,
      verification: schema.verifications,
    },
  }),
  emailAndPassword: {
    enabled: true,
    // Five named users created by an admin — no self-service sign-up.
    disableSignUp: process.env.ALLOW_SIGNUP !== 'true',
    password: {
      hash: hashPassword,
      verify: ({ hash: h, password }) => verifyPassword(h, password),
    },
  },
  user: {
    additionalFields: {
      // ceo / finance / sales_engineer / sales_manager — enforced in one
      // place: edit rights (lib/permissions.ts, ADR-0053).
      role: { type: 'string', defaultValue: 'sales_engineer', input: false },
      phoneMobile: { type: 'string', required: false },
      active: { type: 'boolean', defaultValue: true, input: false },
      // Set by a manager's reset or a new user: pick a password at sign-in.
      mustChangePassword: { type: 'boolean', defaultValue: false, input: false },
    },
  },
  session: {
    expiresIn: 60 * 60 * 24 * 14, // 14 days
    updateAge: 60 * 60 * 24,
  },
  databaseHooks: {
    session: {
      create: {
        // A deactivated user gets no session at all (BUG-14); the code lets
        // the sign-in page say why instead of "wrong password".
        async before(session, ctx) {
          if (!ctx) return
          const user = await ctx.context.internalAdapter.findUserById(session.userId)
          if (user && (user as { active?: boolean }).active === false) {
            throw APIError.from('FORBIDDEN', { message: 'This account is deactivated.', code: 'USER_DEACTIVATED' })
          }
        },
      },
    },
  },
  plugins: [nextCookies()],
})

export type Session = typeof auth.$Infer.Session
