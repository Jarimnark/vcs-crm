// Development seed (02 §13: company → picklists → users → note snippets).
//
// ⚠️ LAUNCH NOTE (B5, ADR-0047): quotation_number_next below is a
// PLACEHOLDER continuing from the known samples (QUO69054). Before go-live
// it must be set to VCS's REAL current counter and verified by hand —
// their sequence is live and restarting or colliding is not recoverable.
import { Pool } from 'pg'
import { drizzle } from 'drizzle-orm/node-postgres'
import { sql } from 'drizzle-orm'
import * as schema from '../src/db/schema'

const SEED_PICKLISTS: Record<string, { code: string; label: string }[]> = {
  incoterm: ['DDP', 'EXW', 'FOB', 'CIF', 'CIP'].map((c) => ({ code: c, label: c })),
  unit: ['ea', 'SET', 'kg', 'g', 'L', 'pc'].map((c) => ({ code: c, label: c })),
  country: ['Germany', 'Thailand', 'Japan', 'China', 'USA'].map((c) => ({ code: c, label: c })),
  document_type: [
    'Quotation',
    'Proposal',
    'TDS',
    'Spec sheet',
    'Drawing',
    'MOQ',
    'PO',
    'Service Report',
    'Delivery Note',
    'Invoice',
    // Account-level papers (ADR-0056): filed to an account without a project.
    'Company registration',
    'VAT certificate',
    'NDA',
    'Vendor registration',
    'Credit application',
    'Price agreement',
    'Other',
  ].map((c) => ({ code: c, label: c })), // final list pending N6 / M1.18
  task_type: [
    { code: 'call', label: 'Call' },
    { code: 'email', label: 'Email' },
    { code: 'supplier_request', label: 'Supplier request' },
    { code: 'internal_followup', label: 'Internal follow-up' },
    { code: 'document_preparation', label: 'Document preparation' },
    { code: 'site_visit', label: 'Site visit' },
    { code: 'reorder_followup', label: 'Reorder follow-up' },
  ],
  lead_source: [
    { code: 'existing_customer', label: 'Existing customer' },
    { code: 'referral', label: 'Referral' },
    { code: 'principal_lead', label: 'Principal lead' },
    { code: 'exhibition', label: 'Exhibition' },
    { code: 'website', label: 'Website' },
  ],
  // v1.3: meeting visit type (migration 0003 seeds the same four codes).
  visit_type: [
    { code: 'client_site', label: 'Client site' },
    { code: 'office', label: 'Office' },
    { code: 'online', label: 'Online' },
    { code: 'phone', label: 'Phone' },
  ],
  // NOTE: no lost_reason kind — free text per ADR-0046 B9.
}

async function main() {
  if (!process.env.DATABASE_URL) {
    throw new Error(
      'DATABASE_URL is not set. Create local.env (or .env) in the repo root with e.g.\n' +
        '  DATABASE_URL=postgres://vcs:vcs@localhost:8888/vcs_crm\n' +
        '(8888 is the port docker-compose.yml publishes Postgres on.)',
    )
  }
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 })
  const db = drizzle(pool, { schema })

  // Company singleton — placeholder values; edit in Admin → Company.
  await db
    .insert(schema.company)
    .values({
      id: 1,
      nameTh: 'บริษัท วีซีเอส จำกัด',
      nameEn: 'VCS Co., Ltd.',
      addressTh: 'กรุงเทพมหานคร ประเทศไทย',
      addressEn: 'Bangkok, Thailand',
      phone: '02-000-0000',
      quotationFooterTextTh: 'ขอขอบพระคุณที่ให้ความสนใจในสินค้าและบริการของเรา',
      quotationFooterTextEn: 'Thank you for your interest in our products and services.',
      quotationNumberNext: 69055, // ← B5 placeholder. Seed the REAL value before launch.
    })
    .onConflictDoNothing()

  for (const [kind, values] of Object.entries(SEED_PICKLISTS)) {
    for (const [i, v] of values.entries()) {
      await db
        .insert(schema.picklists)
        .values({
          kind: kind as schema.PicklistKind,
          code: v.code,
          label: v.label,
          sortOrder: i,
        })
        .onConflictDoNothing()
    }
  }

  // The motivating note snippet (02 §3.3).
  await db
    .insert(schema.noteSnippets)
    .values({
      title: 'Hazardous substances import permission',
      category: 'regulatory',
      body: 'This product contains restricted chemical which requires import permission from Hazardous Substances Control Bureau, Department of Industrial Works. It will take at least 8 weeks for permission certificate.',
    })
    .onConflictDoNothing()

  const counter = await db.execute(
    sql`select quotation_number_prefix, quotation_number_next from company where id = 1`,
  )
  const row = counter.rows[0] as { quotation_number_prefix: string; quotation_number_next: number }
  console.log(`Seeded. Next quotation number: ${row.quotation_number_prefix}${row.quotation_number_next} (PLACEHOLDER — B5)`)
  console.log('Create the first manager with: npx tsx --env-file-if-exists=local.env scripts/create-manager.ts "Name" email@example.com')
  await pool.end()
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
