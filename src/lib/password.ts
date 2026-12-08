// Argon2id hashing shared by Better Auth and the admin password reset
// (ADR-0042). OWASP-recommended parameters.
import 'server-only'
import { hash, verify } from '@node-rs/argon2'
import { randomInt } from 'node:crypto'

const ARGON2_OPTS = { memoryCost: 19456, timeCost: 2, parallelism: 1 }

export const hashPassword = (password: string) => hash(password, ARGON2_OPTS)
export const verifyPassword = (h: string, password: string) => verify(h, password)

// No 0/O, 1/l/I: the manager reads it out to the user.
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789'

/** A 12-character temporary password from a CSPRNG. */
export function temporaryPassword(length = 12): string {
  let out = ''
  for (let i = 0; i < length; i++) out += ALPHABET[randomInt(ALPHABET.length)]
  return out
}
