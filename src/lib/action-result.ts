// The Server Action result envelope (docs/07-api.md §1.2). Every action
// returns one of these; it never throws for an expected failure.
import type { z } from 'zod'

export type ErrorCode =
  | 'UNAUTHENTICATED'
  | 'NOT_FOUND'
  | 'FORBIDDEN_ACTION' // visible but not editable by the caller (§2)
  | 'VALIDATION' // fields{} filled per input, shown under each field
  | 'CONFLICT' // stale write or a uniqueness rule
  | 'PRECONDITION' // not allowed in the record's current state

export type ActionError = { code: ErrorCode; message: string; fields?: Record<string, string> }

export type ActionResult<T = void> =
  | { ok: true; data: T; toast?: string }
  | { ok: false; error: ActionError }

export function ok<T>(data: T, toast?: string): ActionResult<T> {
  return toast ? { ok: true, data, toast } : { ok: true, data }
}

export function fail(code: ErrorCode, message: string, fields?: Record<string, string>): ActionResult<never> {
  return { ok: false, error: fields ? { code, message, fields } : { code, message } }
}

const DEFAULT_MESSAGE: Record<ErrorCode, string> = {
  UNAUTHENTICATED: 'Your session has ended. Sign in again.',
  NOT_FOUND: 'This record no longer exists.',
  FORBIDDEN_ACTION: 'Only the owner or a manager can change this.',
  VALIDATION: 'Check the highlighted fields.',
  CONFLICT: 'Someone changed this while you were editing. Reload to see the latest.',
  PRECONDITION: 'This can’t be done in the record’s current state.',
}

/**
 * Thrown by the data layer for an expected failure; `runAction` turns it into
 * an `ActionResult`. Anything else is a bug and propagates.
 */
export class DomainError extends Error {
  constructor(
    readonly code: ErrorCode,
    message?: string,
    readonly fields?: Record<string, string>,
  ) {
    super(message ?? DEFAULT_MESSAGE[code])
    this.name = 'DomainError'
  }
}

/** First message per field, keyed by the top-level input name. */
export function zodFields(error: z.ZodError): Record<string, string> {
  const fields: Record<string, string> = {}
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? '_')
    if (!(key in fields)) fields[key] = issue.message
  }
  return fields
}

/**
 * Validate `input` with `schema`, then run `fn`. Zod failures become
 * VALIDATION with per-field messages; a DomainError becomes its code. The
 * caller authenticates first (G1: authenticate → authorize → validate).
 */
export async function runAction<S extends z.ZodType, T>(
  schema: S,
  input: unknown,
  fn: (data: z.infer<S>) => Promise<T | ActionResult<T>>,
  toast?: string | ((data: T) => string | undefined),
): Promise<ActionResult<T>> {
  const parsed = schema.safeParse(input)
  if (!parsed.success) {
    return fail('VALIDATION', DEFAULT_MESSAGE.VALIDATION, zodFields(parsed.error))
  }
  try {
    const out = await fn(parsed.data)
    if (isActionResult<T>(out)) return out
    const msg = typeof toast === 'function' ? toast(out) : toast
    return ok(out, msg)
  } catch (e) {
    if (e instanceof DomainError) return fail(e.code, e.message, e.fields)
    throw e
  }
}

function isActionResult<T>(v: unknown): v is ActionResult<T> {
  return typeof v === 'object' && v !== null && 'ok' in v && typeof (v as { ok: unknown }).ok === 'boolean'
    && ('data' in v || 'error' in v)
}
