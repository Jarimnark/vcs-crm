// GET /api/media/[...path] — documents and line images (07-api §5).
// Session required: an unguessable path is not access control. Everyone who
// is signed in reads everything (07-api §2). Streams from MEDIA_ROOT; never
// serves tmp/ or anything outside the root. ?download=1 forces a download.
import fs from 'node:fs'
import { Readable } from 'node:stream'
import { eq } from 'drizzle-orm'
import { NextResponse } from 'next/server'
import { db } from '@/lib/db'
import { documents } from '@/db/schema'
import { requireSession } from '@/lib/session'
import { KIND_INFO, kindOfPath, resolveServable } from '@/lib/media'

export const dynamic = 'force-dynamic'

const INLINE = new Set(['pdf', 'jpg', 'png'])

/** RFC 6266: an ASCII fallback plus the UTF-8 name (Thai file names). */
function disposition(type: 'inline' | 'attachment', name: string): string {
  const ascii = name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')
  return `${type}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`
}

export async function GET(req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  try {
    await requireSession()
  } catch {
    return NextResponse.json({ error: 'Unauthenticated' }, { status: 401 })
  }
  const { path: segments } = await ctx.params
  const abs = resolveServable(segments)
  const kind = abs ? kindOfPath(abs) : null
  if (!abs || !kind) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  const stat = await fs.promises.stat(abs).catch(() => null)
  if (!stat?.isFile()) return NextResponse.json({ error: 'Not found' }, { status: 404 })

  // Show the name the file was uploaded with, when it is a document.
  const rel = segments.join('/')
  const [doc] = await db
    .select({ name: documents.originalFilename })
    .from(documents)
    .where(eq(documents.file, rel))
    .limit(1)
  const name = doc?.name ?? segments[segments.length - 1]

  const download = new URL(req.url).searchParams.get('download') === '1'
  const type = !download && INLINE.has(kind) ? 'inline' : 'attachment'
  const body = Readable.toWeb(fs.createReadStream(abs)) as ReadableStream
  return new Response(body, {
    headers: {
      'Content-Type': KIND_INFO[kind].mime,
      'Content-Length': String(stat.size),
      'Content-Disposition': disposition(type, name),
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
      // An image must not run anything against the app's origin. (Not on PDFs:
      // Chrome's viewer refuses to open a sandboxed PDF.)
      ...(kind === 'pdf' ? {} : { 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'; sandbox" }),
    },
  })
}
