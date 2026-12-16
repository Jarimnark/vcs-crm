'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button, Field, FieldList, FormError, SectionPanel, TextArea, TextInput, useDirtyGuard, useSubmit } from '@/components/vcs'
import type { CompanyDto } from '@/lib/data/admin'
import { saveCompanyAction } from '../actions'

const two = { display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 'var(--space-4)' } as const
const pad = { padding: 16, display: 'grid', gap: 'var(--space-4)' } as const

export function CompanyForm({ company }: { company: CompanyDto }) {
  const router = useRouter()
  const start = {
    nameTh: company.nameTh,
    nameEn: company.nameEn,
    addressTh: company.addressTh,
    addressEn: company.addressEn,
    phone: company.phone,
    taxId: company.taxId ?? '',
    defaultVatRate: String(Number(company.defaultVatRate)),
    marginWarnPct: String(Number(company.marginWarnPct)),
    quotationFooterTextTh: company.quotationFooterTextTh ?? '',
    quotationFooterTextEn: company.quotationFooterTextEn ?? '',
    quotationTermsText: company.quotationTermsText ?? '',
    dateFormat: company.dateFormat,
  }
  const [v, setV] = useState(start)
  const { dirty, reset } = useDirtyGuard(v)
  const set = (k: keyof typeof v, x: string) => setV((o) => ({ ...o, [k]: x }))
  const { errors, formError, pending, run } = useSubmit<void>('co', () => {
    reset()
    router.refresh()
  })

  function submit(e: React.FormEvent) {
    e.preventDefault()
    run(
      {
        nameTh: !v.nameTh.trim() && 'The Thai name prints on quotations',
        nameEn: !v.nameEn.trim() && 'The English name prints on quotations',
        addressTh: !v.addressTh.trim() && 'The Thai address prints on quotations',
        addressEn: !v.addressEn.trim() && 'The English address prints on quotations',
        phone: !v.phone.trim() && 'A phone number',
        defaultVatRate: !/^\d{1,2}(\.\d{1,2})?$/.test(v.defaultVatRate.trim()) && 'A rate like 7 or 7.00',
        marginWarnPct: !/^\d{1,2}(\.\d{1,2})?$/.test(v.marginWarnPct.trim()) && 'A percent from 0 to 99.99',
      },
      () => saveCompanyAction(v),
    )
  }

  const text = (k: keyof typeof v, label: string, opts: { required?: boolean; hint?: string; suffix?: string; inputMode?: 'decimal' } = {}) => (
    <Field label={label} fieldId={`co-${k}`} required={opts.required} error={errors[k]} hint={opts.hint}>
      <TextInput id={`co-${k}`} value={v[k]} onChange={(x) => set(k, x)} inputMode={opts.inputMode} ariaInvalid={Boolean(errors[k])} />
    </Field>
  )
  const area = (k: keyof typeof v, label: string, rows = 3, required = false, hint?: string) => (
    <Field label={label} fieldId={`co-${k}`} required={required} error={errors[k]} hint={hint}>
      <TextArea id={`co-${k}`} value={v[k]} onChange={(x) => set(k, x)} rows={rows} />
    </Field>
  )

  return (
    <form onSubmit={submit} style={{ display: 'grid', gap: 'var(--space-4)', maxWidth: 880 }} noValidate>
      <FormError message={formError} />
      <SectionPanel title="Quotation header">
        <div style={pad}>
          <div style={two}>
            {text('nameTh', 'Name (Thai)', { required: true })}
            {text('nameEn', 'Name (English)', { required: true })}
          </div>
          <div style={two}>
            {area('addressTh', 'Address (Thai)', 3, true)}
            {area('addressEn', 'Address (English)', 3, true)}
          </div>
          <div style={two}>
            {text('phone', 'Phone', { required: true })}
            {text('taxId', 'Tax ID')}
          </div>
        </div>
      </SectionPanel>
      <SectionPanel title="Money">
        <div style={pad}>
          <div style={two}>
            {text('defaultVatRate', 'VAT rate %', { required: true, inputMode: 'decimal', hint: 'New quotations start with this' })}
            {text('marginWarnPct', 'Margin warning %', { required: true, inputMode: 'decimal', hint: 'Margin below this shows amber. It warns, never blocks.' })}
          </div>
        </div>
      </SectionPanel>
      <SectionPanel title="Quotation defaults">
        <div style={pad}>
          {area('quotationTermsText', 'Terms', 6, false, 'The default terms block of a new quotation')}
          <div style={two}>
            {area('quotationFooterTextTh', 'Footer (Thai)')}
            {area('quotationFooterTextEn', 'Footer (English)')}
          </div>
        </div>
      </SectionPanel>
      <SectionPanel title="Numbering">
        <div style={{ padding: '12px 16px', display: 'grid', gap: 8 }}>
          <FieldList
            items={[
              { label: 'Next quotation', value: `${company.quotationNumberPrefix}${company.quotationNumberNext}` },
              { label: 'Next project', value: company.projectNumberNext },
            ]}
          />
          <p style={{ margin: 0, font: 'var(--text-meta)', color: 'var(--ink-muted)' }}>
            Read-only: numbers are taken as documents are made. Project numbers restart each Buddhist year.
          </p>
        </div>
      </SectionPanel>
      <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
        <Button type="submit" loading={pending}>
          Save settings
        </Button>
        {dirty ? (
          <Button variant="ghost" onClick={() => setV(start)}>
            Undo changes
          </Button>
        ) : (
          <span style={{ font: 'var(--text-meta)', color: 'var(--ink-muted)' }}>No changes</span>
        )}
      </div>
    </form>
  )
}
