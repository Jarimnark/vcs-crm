'use client'

// ContactCard — two variants.
//  Full: avatar + name + badge + role on top, "Call" + "Email" buttons below.
//  Compact: avatar + name + role on one line, phone/mail icon buttons on the right.
// Ported from the prototype's e9018b3e.bin DS bundle.

import { Icon } from './icon'
import { Tag } from './primitives'

function initialOf(name: string): string {
  return (name || '?').replace(/^(K\.|คุณ)\s*/, '').slice(0, 1).toUpperCase()
}

function telHref(phone: string): string {
  return 'tel:' + phone.replace(/[^0-9+]/g, '')
}

type ContactCardProps = {
  name: string
  role?: string | null
  badge?: string | null
  phone?: string | null
  email?: string | null
  compact?: boolean
}

export function ContactCard({ name, role, badge, phone, email, compact }: ContactCardProps) {
  const initial = initialOf(name)
  const nameEl = (
    <div className="vcs-contact__name">
      {name}
      {badge ? <Tag tone="info">{badge}</Tag> : null}
    </div>
  )

  if (compact) {
    return (
      <div className="vcs-contact vcs-contact--compact">
        <span className="vcs-avatar vcs-avatar--lg" aria-hidden="true">
          {initial}
        </span>
        <div className="vcs-contact__txt">
          {nameEl}
          {role ? <div className="vcs-row__ctx">{role}</div> : null}
        </div>
        <div className="vcs-contact__icons">
          {phone ? (
            <a className="vcs-iconbtn vcs-iconbtn--light" href={telHref(phone)} aria-label={`Call ${name}`}>
              <Icon name="phone" size={20} />
            </a>
          ) : null}
          {email ? (
            <a className="vcs-iconbtn vcs-iconbtn--light" href={`mailto:${email}`} aria-label={`Email ${name}`}>
              <Icon name="mail" size={20} />
            </a>
          ) : null}
        </div>
      </div>
    )
  }

  return (
    <div className="vcs-contact">
      <div className="vcs-contact__who">
        <span className="vcs-avatar vcs-avatar--lg" aria-hidden="true">
          {initial}
        </span>
        <div>
          {nameEl}
          {role ? <div className="vcs-row__ctx">{role}</div> : null}
        </div>
      </div>
      <div className="vcs-contact__acts">
        {phone ? (
          <a className="vcs-btn vcs-btn--secondary" href={telHref(phone)}>
            <Icon name="phone" />
            {phone}
          </a>
        ) : null}
        {email ? (
          <a className="vcs-btn vcs-btn--secondary" href={`mailto:${email}`}>
            <Icon name="mail" />
            Email
          </a>
        ) : null}
      </div>
    </div>
  )
}

/* ---------- LineItem (quotation line row used inside the quote sheet) ---------- */

const SYMBOL: Record<string, string> = { THB: '฿', EUR: '€', USD: '$' }

type LineItemProps = {
  no: number | string
  name: string
  code?: string | null
  qty?: number | string | null
  unit?: string | null
  price?: number | string | null
  total: number | string | null
  currency?: string
}

export function LineItem(p: LineItemProps) {
  const cur = (p.currency ?? 'THB').toUpperCase()
  const sym = SYMBOL[cur] ?? cur + ' '
  const bits: string[] = []
  if (p.code) bits.push(p.code)
  if (p.qty != null) {
    const qtyPart = `${p.qty} ${p.unit ?? ''}`.trim()
    const pricePart =
      p.price != null && Number(p.qty) !== 1
        ? ` × ${sym}${Number(p.price).toLocaleString('en-US')}`
        : ''
    bits.push(qtyPart + pricePart)
  }
  return (
    <div className="vcs-line">
      <div className="vcs-line__no">{p.no}</div>
      <div className="vcs-line__main">
        <div className="vcs-line__name">{p.name}</div>
        <div className="vcs-row__ctx">{bits.filter(Boolean).join(' · ')}</div>
      </div>
      <div className="vcs-line__total">
        {/* Inline Money without importing to avoid a cycle */}
        <span className="vcs-money vcs-money--inline">
          <span className="vcs-money__v">
            {sym}
            {Number(p.total ?? 0).toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: 2 })}
          </span>
        </span>
      </div>
    </div>
  )
}
