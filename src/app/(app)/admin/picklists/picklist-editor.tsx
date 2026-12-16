'use client'

// Inline rows (design 3.3): each value can be renamed in place, moved up or
// down, retired or restored. A new value is typed in the last row.
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Button, Icon, SectionPanel, Tag, TextInput, useToast } from '@/components/vcs'
import type { PicklistItemDto } from '@/lib/data/admin'
import type { ActionResult } from '@/lib/action-result'
import { addPicklistItemAction, movePicklistItemAction, renamePicklistItemAction, setPicklistActiveAction } from '../actions'

export function PicklistEditor({ kind, title, items }: { kind: string; title: string; items: PicklistItemDto[] }) {
  const router = useRouter()
  const toast = useToast()
  const [pending, start] = useTransition()
  const [editId, setEditId] = useState<number | null>(null)
  const [editText, setEditText] = useState('')
  const [newText, setNewText] = useState('')
  const [error, setError] = useState<{ id: number | 'new'; message: string } | null>(null)

  function call<T>(target: number | 'new', fn: () => Promise<ActionResult<T>>, after?: () => void) {
    start(async () => {
      const r = await fn()
      if (!r.ok) {
        setError({ id: target, message: r.error.fields?.label ?? r.error.message })
        return
      }
      setError(null)
      if (r.toast) toast.show(r.toast)
      after?.()
      router.refresh()
    })
  }

  return (
    <SectionPanel title={title} count={items.filter((i) => i.isActive).length}>
      {items.map((it, i) => (
        <div key={it.id} className="vcs-pick">
          {editId === it.id ? (
            <form
              className="vcs-pick__edit"
              onSubmit={(e) => {
                e.preventDefault()
                call(it.id, () => renamePicklistItemAction({ id: it.id, label: editText }), () => setEditId(null))
              }}
            >
              <TextInput id={`pk-${it.id}`} value={editText} onChange={setEditText} ariaLabel={`Rename ${it.label}`} ariaInvalid={error?.id === it.id} />
              <Button type="submit" loading={pending}>
                Save
              </Button>
              <Button variant="ghost" onClick={() => setEditId(null)}>
                Cancel
              </Button>
            </form>
          ) : (
            <>
              <span className="vcs-pick__label" style={it.isActive ? undefined : { color: 'var(--ink-muted)' }}>
                {it.label}
                {!it.isActive ? (
                  <>
                    {' '}
                    <Tag tone="grey">Retired</Tag>
                  </>
                ) : null}
              </span>
              <span className="vcs-pick__acts">
                <button type="button" className="vcs-iconbtn" aria-label={`Move ${it.label} up`} disabled={i === 0 || pending} onClick={() => call(it.id, () => movePicklistItemAction({ id: it.id, direction: 'up' }))}>
                  <Icon name="chevron" size={18} className="vcs-rot-up" />
                </button>
                <button
                  type="button"
                  className="vcs-iconbtn"
                  aria-label={`Move ${it.label} down`}
                  disabled={i === items.length - 1 || pending}
                  onClick={() => call(it.id, () => movePicklistItemAction({ id: it.id, direction: 'down' }))}
                >
                  <Icon name="down" size={18} />
                </button>
                <button
                  type="button"
                  className="vcs-iconbtn"
                  aria-label={`Rename ${it.label}`}
                  onClick={() => {
                    setEditId(it.id)
                    setEditText(it.label)
                    setError(null)
                  }}
                >
                  <Icon name="edit" size={18} />
                </button>
                <Button variant="ghost" onClick={() => call(it.id, () => setPicklistActiveAction({ id: it.id, active: !it.isActive }))}>
                  {it.isActive ? 'Retire' : 'Restore'}
                </Button>
              </span>
            </>
          )}
          {error?.id === it.id ? <div className="vcs-pick__err">{error.message}</div> : null}
        </div>
      ))}
      <form
        className="vcs-pick vcs-pick__edit"
        onSubmit={(e) => {
          e.preventDefault()
          if (!newText.trim()) return setError({ id: 'new', message: 'Type the value' })
          call('new', () => addPicklistItemAction({ kind, label: newText }), () => setNewText(''))
        }}
      >
        <TextInput id="pk-new" value={newText} onChange={setNewText} placeholder={`New ${title.toLowerCase().replace(/s$/, '')}`} ariaLabel="New value" ariaInvalid={error?.id === 'new'} />
        <Button type="submit" icon="plus" variant="secondary" loading={pending && newText !== ''}>
          Add
        </Button>
        {error?.id === 'new' ? <div className="vcs-pick__err">{error.message}</div> : null}
      </form>
    </SectionPanel>
  )
}
