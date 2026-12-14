// Uploads and media (07-api §4.5, §5; phase 4).
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import sharp from 'sharp'

const session = vi.hoisted(() => ({ current: null as null | { userId: string; role: string } }))
vi.mock('@/lib/session', () => ({
  requireSession: async () => {
    if (!session.current) throw new Error('Unauthenticated')
    return { ...session.current, name: 'x', email: 'x@example.com', phoneMobile: null }
  },
}))

import {
  claimUploads,
  cleanFilename,
  detectKind,
  purgeExpiredUploads,
  resolveServable,
  savePendingUpload,
  UploadClaimError,
} from '@/lib/media'
import { POST as upload } from '@/app/api/upload/route'
import { GET as media } from '@/app/api/media/[...path]/route'
import { assertDbReachable } from './helpers/db'

let root: string
beforeAll(async () => {
  await assertDbReachable()
  root = await fs.mkdtemp(path.join(os.tmpdir(), 'crm-media-'))
  process.env.MEDIA_ROOT = root
})
afterAll(async () => {
  await fs.rm(root, { recursive: true, force: true })
})
beforeEach(() => {
  session.current = { userId: 'u-rep', role: 'sales_engineer' }
})

const PDF = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n')
const ZIP = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])
const HEIC = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypheic'), Buffer.alloc(8)])
const EXE = Buffer.from('MZ\x90\x00\x03\x00\x00\x00\x04\x00\x00\x00\xff\xff\x00\x00', 'latin1')

describe('detectKind: by the file’s bytes, never the claim', () => {
  it('accepts the allowlist', async () => {
    const jpg = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#f00' } }).jpeg().toBuffer()
    const png = await sharp({ create: { width: 4, height: 4, channels: 3, background: '#f00' } }).png().toBuffer()
    expect(detectKind(PDF, 'quote.pdf')).toBe('pdf')
    expect(detectKind(jpg, 'photo.JPG')).toBe('jpg')
    expect(detectKind(png, 'scan.png')).toBe('png')
    expect(detectKind(HEIC, 'IMG_0001.HEIC')).toBe('heic')
    expect(detectKind(ZIP, 'price.xlsx')).toBe('xlsx')
    expect(detectKind(ZIP, 'nda.docx')).toBe('docx')
  })
  it('refuses anything else, whatever it is called', () => {
    expect(detectKind(EXE, 'invoice.pdf')).toBeNull()
    expect(detectKind(ZIP, 'archive.zip')).toBeNull()
    expect(detectKind(Buffer.from('<html>'), 'page.html')).toBeNull()
  })
})

describe('paths', () => {
  it('cleans file names', () => {
    expect(cleanFilename('C:\\Users\\a\\ใบเสนอราคา "final".pdf')).toBe('ใบเสนอราคา final.pdf')
    expect(cleanFilename('../../etc/passwd')).toBe('passwd')
  })
  it('serves only documents/, uploads/ and quotations/, never outside the root', () => {
    expect(resolveServable(['documents', '2026', '12', 'a.pdf'])).toBe(path.join(root, 'documents/2026/12/a.pdf'))
    expect(resolveServable(['tmp', 'x.bin'])).toBeNull()
    expect(resolveServable(['documents', '..', '..', 'etc', 'passwd'])).toBeNull()
    expect(resolveServable(['documents', '.env'])).toBeNull()
    expect(resolveServable(['documents'])).toBeNull()
  })
})

describe('pending uploads', () => {
  it('only the uploader can claim, within the hour; claim moves into documents/; undo puts it back', async () => {
    const a = await savePendingUpload(PDF, { originalFilename: 'a.pdf', kind: 'pdf', userId: 'u-rep' })
    await expect(claimUploads([a.uploadId], 'u-other')).rejects.toBeInstanceOf(UploadClaimError)
    const later = new Date(Date.now() + 61 * 60 * 1000)
    await expect(claimUploads([a.uploadId], 'u-rep', later)).rejects.toBeInstanceOf(UploadClaimError)
    const c = await claimUploads([a.uploadId], 'u-rep')
    expect(c.files[0]).toMatchObject({ originalFilename: 'a.pdf' })
    expect(c.files[0].file).toMatch(/^documents\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.pdf$/)
    expect(await fs.readFile(path.join(root, c.files[0].file))).toEqual(PDF)
    await c.undo()
    await expect(fs.access(path.join(root, c.files[0].file))).rejects.toThrow()
  })
  it('purges uploads past their hour', async () => {
    const old = await savePendingUpload(PDF, { originalFilename: 'old.pdf', kind: 'pdf', userId: 'u-rep' }, new Date(Date.now() - 2 * 3600e3))
    const fresh = await savePendingUpload(PDF, { originalFilename: 'new.pdf', kind: 'pdf', userId: 'u-rep' })
    expect(await purgeExpiredUploads()).toBeGreaterThanOrEqual(1)
    await expect(fs.access(path.join(root, 'tmp', `${old.uploadId}.bin`))).rejects.toThrow()
    await fs.access(path.join(root, 'tmp', `${fresh.uploadId}.bin`))
  })
})

function multipart(file: Blob | null, name = 'f.pdf', headers: Record<string, string> = {}): Request {
  const body = new FormData()
  if (file) body.set('file', file, name)
  return new Request('http://localhost/api/upload', { method: 'POST', body, headers })
}

describe('POST /api/upload', () => {
  it('needs a session', async () => {
    session.current = null
    expect((await upload(multipart(new Blob([PDF])))).status).toBe(401)
  })
  it('refuses a missing file, a wrong type and an oversized body', async () => {
    expect((await upload(multipart(null))).status).toBe(400)
    expect((await upload(multipart(new Blob([EXE]), 'invoice.pdf'))).status).toBe(415)
    const big = multipart(new Blob([PDF]), 'big.pdf', { 'content-length': String(11 * 1024 * 1024) })
    expect((await upload(big)).status).toBe(413)
    const huge = Buffer.concat([PDF, Buffer.alloc(10 * 1024 * 1024)])
    expect((await upload(multipart(new Blob([new Uint8Array(huge)]), "huge.pdf"))).status).toBe(413)
  })
  it('stores a PDF as sent and shrinks a large photo', async () => {
    const r = await upload(multipart(new Blob([PDF]), 'ใบเสนอราคา.pdf'))
    expect(r.status).toBe(201)
    const j = await r.json()
    expect(j).toMatchObject({ originalFilename: 'ใบเสนอราคา.pdf', size: PDF.length })
    expect(await fs.readFile(path.join(root, 'tmp', `${j.uploadId}.bin`))).toEqual(PDF)

    const photo = await sharp({ create: { width: 4000, height: 3000, channels: 3, background: '#0af' } }).jpeg().toBuffer()
    const p = await (await upload(multipart(new Blob([new Uint8Array(photo)]), 'site.jpg'))).json()
    const meta = await sharp(path.join(root, 'tmp', `${p.uploadId}.bin`)).metadata()
    expect(Math.max(meta.width!, meta.height!)).toBe(2400)
  })
})

describe('GET /api/media/[...path]', () => {
  const get = (segs: string[], qs = '') =>
    media(new Request(`http://localhost/api/media/${segs.join('/')}${qs}`), { params: Promise.resolve({ path: segs }) })

  it('needs a session and refuses tmp/, traversal and missing files', async () => {
    await fs.mkdir(path.join(root, 'documents/2026/12'), { recursive: true })
    await fs.writeFile(path.join(root, 'documents/2026/12/x.pdf'), PDF)
    session.current = null
    expect((await get(['documents', '2026', '12', 'x.pdf'])).status).toBe(401)
    session.current = { userId: 'u-rep', role: 'sales_engineer' }
    expect((await get(['tmp', 'anything.bin'])).status).toBe(404)
    expect((await get(['documents', '..', '..', 'x.pdf'])).status).toBe(404)
    expect((await get(['documents', '2026', '12', 'missing.pdf'])).status).toBe(404)
  })
  it('streams the file with safe headers; ?download=1 forces a download', async () => {
    const r = await get(['documents', '2026', '12', 'x.pdf'])
    expect(r.status).toBe(200)
    expect(r.headers.get('content-type')).toBe('application/pdf')
    expect(r.headers.get('x-content-type-options')).toBe('nosniff')
    expect(r.headers.get('content-disposition')).toMatch(/^inline; filename="x.pdf"/)
    expect(Buffer.from(await r.arrayBuffer())).toEqual(PDF)
    const d = await get(['documents', '2026', '12', 'x.pdf'], '?download=1')
    expect(d.headers.get('content-disposition')).toMatch(/^attachment;/)
  })
})
