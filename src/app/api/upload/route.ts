// POST /api/upload — step 1 of filing a document (07-api §4.5, §5).
// G4: uploads go through a Route Handler, never a Server Action; the 1 MB
// action body limit stays at its default. One file per request, ≤ 10 MB,
// allowlist by the file's own bytes (pdf, jpg, png, heic, xlsx, docx).
// JPG/PNG are re-encoded (EXIF rotation, longest side ≤ 2400 px) — that also
// proves they are images. Other kinds are stored exactly as sent. The file
// waits in MEDIA_ROOT/tmp for an hour until fileDocuments claims it.
import { NextResponse } from 'next/server'
import sharp from 'sharp'
import { requireSession } from '@/lib/session'
import { detectKind, MAX_UPLOAD_BYTES, savePendingUpload, type FileKind } from '@/lib/media'

export const dynamic = 'force-dynamic'

const MAX_DIMENSION = 2400 // px — a phone photo of a paper document stays readable
const MULTIPART_SLACK = 64 * 1024

async function normalise(kind: FileKind, input: Buffer): Promise<Buffer> {
  if (kind !== 'jpg' && kind !== 'png') return input
  const img = sharp(input).rotate().resize(MAX_DIMENSION, MAX_DIMENSION, { fit: 'inside', withoutEnlargement: true })
  return kind === 'jpg' ? img.jpeg({ quality: 85 }).toBuffer() : img.png().toBuffer()
}

export async function POST(req: Request) {
  let userId: string
  try {
    userId = (await requireSession()).userId
  } catch {
    return NextResponse.json({ error: 'Your session has ended. Sign in again.' }, { status: 401 })
  }

  // Refuse an obviously oversized body before buffering it.
  const declared = Number(req.headers.get('content-length') ?? '0')
  if (declared > MAX_UPLOAD_BYTES + MULTIPART_SLACK) {
    return NextResponse.json({ error: 'File too large (10 MB max).' }, { status: 413 })
  }

  const form = await req.formData().catch(() => null)
  const file = form?.get('file')
  if (!(file instanceof File)) {
    return NextResponse.json({ error: 'Send one file in the "file" field.' }, { status: 400 })
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return NextResponse.json({ error: 'File too large (10 MB max).' }, { status: 413 })
  }

  const input = Buffer.from(await file.arrayBuffer())
  const kind = detectKind(input.subarray(0, 16), file.name)
  if (!kind) {
    return NextResponse.json(
      { error: 'This file type is not accepted. Use PDF, JPG, PNG, HEIC, Excel (.xlsx) or Word (.docx).' },
      { status: 415 },
    )
  }

  let stored: Buffer
  try {
    stored = await normalise(kind, input)
  } catch {
    return NextResponse.json({ error: 'This image could not be read.' }, { status: 415 })
  }

  const saved = await savePendingUpload(stored, { originalFilename: file.name, kind, userId })
  return NextResponse.json(saved, { status: 201 })
}
