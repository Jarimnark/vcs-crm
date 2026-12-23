// Files under MEDIA_ROOT (ADR-0036, 07-api §4.5/§5).
//
//   tmp/<uploadId>.bin + .json   an upload waiting to be filed; expires in 1 h
//   documents/YYYY/MM/<uuid>.ext a filed document
//   uploads/…                    line images (quotation builder)
//
// Upload is two steps because files exceed the Server Action body limit
// (G4): POST /api/upload stores the file here and returns an uploadId;
// fileDocuments claims it. Only the uploader can claim their upload.
import 'server-only'
import crypto from 'node:crypto'
import fs from 'node:fs/promises'
import path from 'node:path'

export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
export const UPLOAD_TTL_MS = 60 * 60 * 1000

export function mediaRoot(): string {
  // Runtime data, not code: without the ignore, the build traces the whole
  // repo (local.env included) into the standalone output.
  return path.resolve(/*turbopackIgnore: true*/ process.env.MEDIA_ROOT ?? './media')
}

export type FileKind = 'pdf' | 'jpg' | 'png' | 'heic' | 'xlsx' | 'docx'

export const KIND_INFO: Record<FileKind, { ext: string; mime: string; image: boolean }> = {
  pdf: { ext: '.pdf', mime: 'application/pdf', image: false },
  jpg: { ext: '.jpg', mime: 'image/jpeg', image: true },
  png: { ext: '.png', mime: 'image/png', image: true },
  heic: { ext: '.heic', mime: 'image/heic', image: true },
  xlsx: { ext: '.xlsx', mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', image: false },
  docx: { ext: '.docx', mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', image: false },
}

const EXT_KIND: Record<string, FileKind> = {
  '.pdf': 'pdf',
  '.jpg': 'jpg',
  '.jpeg': 'jpg',
  '.png': 'png',
  '.heic': 'heic',
  '.heif': 'heic',
  '.xlsx': 'xlsx',
  '.docx': 'docx',
}

/**
 * The kind of file, from its first bytes — never from what the client
 * claimed. Office files are ZIPs, so for those the file name decides between
 * xlsx and docx. Null = not allowed.
 */
export function detectKind(head: Uint8Array, filename: string): FileKind | null {
  const b = Buffer.from(head)
  const byName = EXT_KIND[path.extname(filename).toLowerCase()]
  if (b.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf'
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'jpg'
  if (b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png'
  if (b.subarray(4, 8).toString('latin1') === 'ftyp') {
    const brand = b.subarray(8, 12).toString('latin1')
    if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand)) return 'heic'
  }
  if (b[0] === 0x50 && b[1] === 0x4b && b[2] === 0x03 && b[3] === 0x04) {
    return byName === 'xlsx' || byName === 'docx' ? byName : null
  }
  return null
}

/** A file name safe to store and to put in a header: no path, no control characters, ≤ 200 chars. */
export function cleanFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'file'
  const cleaned = base.replace(/[\u0000-\u001f\u007f"]/g, '').trim()
  return (cleaned || 'file').slice(-200)
}

interface PendingMeta {
  originalFilename: string
  size: number
  kind: FileKind
  userId: string
  expiresAt: string
}

const ID_RE = /^[0-9a-f-]{36}$/

function tmpPaths(uploadId: string) {
  if (!ID_RE.test(uploadId)) throw new Error('bad upload id')
  const dir = path.join(mediaRoot(), 'tmp')
  return { dir, bin: path.join(dir, `${uploadId}.bin`), meta: path.join(dir, `${uploadId}.json`) }
}

/** Store an accepted upload in tmp/ for an hour. */
export async function savePendingUpload(
  data: Buffer,
  info: { originalFilename: string; kind: FileKind; userId: string },
  now = new Date(),
): Promise<{ uploadId: string; originalFilename: string; size: number }> {
  const uploadId = crypto.randomUUID()
  const p = tmpPaths(uploadId)
  await fs.mkdir(p.dir, { recursive: true })
  const meta: PendingMeta = {
    originalFilename: cleanFilename(info.originalFilename),
    size: data.length,
    kind: info.kind,
    userId: info.userId,
    expiresAt: new Date(now.getTime() + UPLOAD_TTL_MS).toISOString(),
  }
  await fs.writeFile(p.bin, data)
  await fs.writeFile(p.meta, JSON.stringify(meta))
  return { uploadId, originalFilename: meta.originalFilename, size: meta.size }
}

export class UploadClaimError extends Error {}

/**
 * Move the caller's pending uploads into documents/YYYY/MM/. All or none:
 * if one cannot be claimed, nothing moves. Returns the stored files and an
 * undo that puts them back in tmp/ (used when the database write fails).
 */
export async function claimUploads(
  uploadIds: string[],
  userId: string,
  now = new Date(),
): Promise<{ files: { file: string; originalFilename: string }[]; undo: () => Promise<void> }> {
  const metas: { id: string; meta: PendingMeta }[] = []
  for (const id of uploadIds) {
    let meta: PendingMeta
    try {
      meta = JSON.parse(await fs.readFile(/*turbopackIgnore: true*/ tmpPaths(id).meta, 'utf8'))
    } catch {
      throw new UploadClaimError('That upload has expired. Add the file again.')
    }
    if (meta.userId !== userId || new Date(meta.expiresAt) <= now) {
      throw new UploadClaimError('That upload has expired. Add the file again.')
    }
    metas.push({ id, meta })
  }
  const dir = path.join(/*turbopackIgnore: true*/ 'documents', String(now.getUTCFullYear()), String(now.getUTCMonth() + 1).padStart(2, '0'))
  await fs.mkdir(path.join(mediaRoot(), dir), { recursive: true })
  const moved: { from: string; to: string }[] = []
  const files: { file: string; originalFilename: string }[] = []
  for (const { id, meta } of metas) {
    const rel = path.join(/*turbopackIgnore: true*/ dir, `${crypto.randomUUID()}${KIND_INFO[meta.kind].ext}`)
    const to = path.join(mediaRoot(), rel)
    await fs.rename(tmpPaths(id).bin, to)
    moved.push({ from: tmpPaths(id).bin, to })
    await fs.rm(tmpPaths(id).meta, { force: true })
    files.push({ file: rel.split(path.sep).join('/'), originalFilename: meta.originalFilename })
  }
  const undo = async () => {
    for (const m of moved) await fs.rename(m.to, m.from).catch(() => {})
  }
  return { files, undo }
}

/** Delete expired pending uploads (cron). Returns how many were removed. */
export async function purgeExpiredUploads(now = new Date()): Promise<number> {
  const dir = path.join(mediaRoot(), 'tmp')
  let names: string[]
  try {
    names = await fs.readdir(dir)
  } catch {
    return 0
  }
  let removed = 0
  for (const name of names) {
    if (!name.endsWith('.json')) continue
    const id = name.slice(0, -5)
    if (!ID_RE.test(id)) continue
    const p = tmpPaths(id)
    let expired = true
    try {
      const meta: PendingMeta = JSON.parse(await fs.readFile(/*turbopackIgnore: true*/ p.meta, 'utf8'))
      expired = new Date(meta.expiresAt) <= now
    } catch {
      expired = true
    }
    if (!expired) continue
    await fs.rm(p.bin, { force: true })
    await fs.rm(p.meta, { force: true })
    removed++
  }
  // A .bin whose .json vanished is an orphan; drop it after the TTL.
  for (const name of names) {
    if (!name.endsWith('.bin')) continue
    const abs = path.join(dir, name)
    const meta = abs.replace(/\.bin$/, '.json')
    const hasMeta = await fs.access(meta).then(() => true, () => false)
    if (hasMeta) continue
    const st = await fs.stat(abs).catch(() => null)
    if (st && now.getTime() - st.mtimeMs > UPLOAD_TTL_MS) {
      await fs.rm(abs, { force: true })
      removed++
    }
  }
  return removed
}

/** Remove a filed file; a missing file is not an error. */
export async function deleteMediaFile(rel: string): Promise<void> {
  const abs = resolveServable(rel.split('/'))
  if (abs) await fs.rm(abs, { force: true })
}

const SERVABLE_ROOTS = new Set(['documents', 'uploads', 'quotations'])

/**
 * The absolute path for a /api/media/… request, or null when it leaves
 * MEDIA_ROOT, points into tmp/, or uses hidden or empty segments.
 */
export function resolveServable(segments: string[]): string | null {
  if (segments.length < 2 || !SERVABLE_ROOTS.has(segments[0])) return null
  if (segments.some((s) => !s || s === '.' || s === '..' || s.startsWith('.') || /[\\\u0000]/.test(s))) return null
  const root = mediaRoot()
  const abs = path.resolve(root, ...segments)
  return abs.startsWith(root + path.sep) ? abs : null
}

export function kindOfPath(p: string): FileKind | null {
  return EXT_KIND[path.extname(p).toLowerCase()] ?? null
}
