'use client'

// Users list with Add user, Edit, Reset password and Deactivate. A new
// user's first password and a reset password are shown once, here, for the
// manager to pass on; the user picks their own at the next sign-in.
import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import {
  ActionMenu,
  Banner,
  Button,
  ConfirmDialog,
  Field,
  FormError,
  ListRow,
  Overlay,
  Select,
  Tag,
  TextInput,
  useDirtyGuard,
  useSubmit,
  useToast,
  type MenuAction,
} from '@/components/vcs'
import type { UserDto } from '@/lib/data/admin'
import type { UserRole } from '@/db/schema'
import { createUserAction, resetUserPasswordAction, setUserActiveAction, updateUserAction } from '../actions'

const ROLE_LABEL: Record<UserRole, string> = {
  sales_engineer: 'Sales engineer',
  sales_manager: 'Sales manager',
  finance: 'Finance',
  ceo: 'CEO',
}
const ROLES = Object.keys(ROLE_LABEL) as UserRole[]

type Shown = { name: string; password: string; reason: 'new' | 'reset' }

export function UsersTable({ users, me }: { users: UserDto[]; me: string }) {
  const router = useRouter()
  const toast = useToast()
  const [editing, setEditing] = useState<UserDto | 'new' | null>(null)
  const [resetting, setResetting] = useState<UserDto | null>(null)
  const [shown, setShown] = useState<Shown | null>(null)
  const [pending, start] = useTransition()

  function setActive(u: UserDto, active: boolean) {
    start(async () => {
      const r = await setUserActiveAction({ id: u.id, active })
      if (!r.ok) return toast.show(r.error.message)
      toast.show(r.toast ?? 'Saved')
      router.refresh()
    })
  }

  function reset(u: UserDto) {
    start(async () => {
      const r = await resetUserPasswordAction(u.id)
      setResetting(null)
      if (!r.ok) return toast.show(r.error.message)
      setShown({ name: u.name, password: r.data.temporaryPassword, reason: 'reset' })
      router.refresh()
    })
  }

  return (
    <>
      <header className="vcs-page__head">
        <h1 className="vcs-page__title vcs-page__title--main">Users</h1>
        <span className="vcs-only-wide">
          <Button icon="plus" onClick={() => setEditing('new')}>
            Add user
          </Button>
        </span>
      </header>
      <p className="vcs-only-phone" style={{ margin: 0, font: 'var(--text-meta)', color: 'var(--ink-muted)' }}>
        Adding and editing users is on a computer or tablet.
      </p>

      <section className="vcs-panel vcs-only-phone">
        {users.map((u) => (
          <ListRow key={u.id} title={u.id === me ? `${u.name} (you)` : u.name} context={`${ROLE_LABEL[u.role] ?? u.role} · ${u.email}`}>
            <UserStatus u={u} />
          </ListRow>
        ))}
      </section>

      <div className="vcs-table__wrap vcs-only-wide" style={{ background: 'var(--surface-card)', border: '1px solid var(--border)', borderRadius: 'var(--radius-lg)' }}>
        <table className="vcs-table">
          <thead>
            <tr>
              <th>Name</th>
              <th className="vcs-col-desk">Email</th>
              <th>Role</th>
              <th className="vcs-col-desk">Mobile</th>
              <th>Status</th>
              <th className="vcs-only-wide" />
            </tr>
          </thead>
          <tbody>
            {users.map((u) => {
              const actions: MenuAction[] = [
                { label: 'Edit', icon: 'edit', onSelect: () => setEditing(u) },
                { label: 'Reset password', icon: 'lock', onSelect: () => setResetting(u), hint: 'A new temporary password, shown once' },
              ]
              if (u.id !== me) {
                actions.push(
                  u.active
                    ? { label: 'Deactivate', icon: 'x', danger: true, onSelect: () => setActive(u, false), hint: 'Signs them out; their records stay' }
                    : { label: 'Activate', icon: 'check', onSelect: () => setActive(u, true) },
                )
              }
              return (
                <tr key={u.id}>
                  <td>
                    <span className="vcs-table__strong">{u.name}</span>
                    {u.id === me ? <span className="vcs-table__sub">You</span> : null}
                    <span className="vcs-tab-sub">{u.email}</span>
                  </td>
                  <td className="vcs-col-desk">{u.email}</td>
                  <td>{ROLE_LABEL[u.role] ?? u.role}</td>
                  <td className="vcs-col-desk">{u.phoneMobile ?? '—'}</td>
                  <td>
                    <UserStatus u={u} />
                  </td>
                  <td className="vcs-only-wide" style={{ textAlign: 'right' }}>
                    <ActionMenu actions={actions} label={`Actions for ${u.name}`} />
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {editing ? (
        <UserDialog
          user={editing === 'new' ? null : editing}
          me={me}
          onClose={() => setEditing(null)}
          onCreated={(name, password) => {
            setEditing(null)
            setShown({ name, password, reason: 'new' })
          }}
        />
      ) : null}

      <ConfirmDialog
        open={resetting != null}
        title={`Reset ${resetting?.name ?? ''}’s password?`}
        confirmLabel="Reset password"
        danger
        loading={pending}
        onCancel={() => setResetting(null)}
        onConfirm={() => resetting && reset(resetting)}
      >
        <p style={{ margin: 0 }}>They are signed out, and sign in with a temporary password you pass on. Then they choose their own.</p>
      </ConfirmDialog>

      {shown ? <PasswordShownOnce shown={shown} onClose={() => setShown(null)} /> : null}
    </>
  )
}

function UserDialog({
  user,
  me,
  onClose,
  onCreated,
}: {
  user: UserDto | null
  me: string
  onClose: () => void
  onCreated: (name: string, password: string) => void
}) {
  const router = useRouter()
  const [v, setV] = useState({ name: user?.name ?? '', email: user?.email ?? '', role: (user?.role ?? 'sales_engineer') as UserRole, phoneMobile: user?.phoneMobile ?? '' })
  const { dirty } = useDirtyGuard(v)
  const { errors, formError, pending, run } = useSubmit<unknown>('ud', (r) => {
    router.refresh()
    const data = r.data as { temporaryPassword?: string } | undefined
    if (!user && data?.temporaryPassword) onCreated(v.name.trim(), data.temporaryPassword)
    else onClose()
  })

  function submit() {
    run(
      {
        name: !v.name.trim() && 'Type the name',
        email: !/^\S+@\S+\.\S+$/.test(v.email.trim()) && 'An email like name@vcs.co.th',
      },
      () => (user ? updateUserAction({ id: user.id, ...v, email: v.email.trim() }) : createUserAction({ ...v, email: v.email.trim() })),
    )
  }

  return (
    <Overlay open title={user ? 'Edit user' : 'Add user'} phone="full" dirty={dirty} onClose={onClose} action={{ label: user ? 'Save user' : 'Add user', onClick: submit, loading: pending }}>
      <div style={{ display: 'grid', gap: 'var(--space-4)' }}>
        <FormError message={formError} />
        {!user ? <Banner tone="info">No email is sent in Phase 1. The first password shows once after you add the user; pass it on yourself.</Banner> : null}
        <Field label="Name" fieldId="ud-name" required error={errors.name}>
          <TextInput id="ud-name" value={v.name} onChange={(x) => setV((o) => ({ ...o, name: x }))} ariaInvalid={Boolean(errors.name)} />
        </Field>
        <Field label="Email" fieldId="ud-email" required error={errors.email} hint="They sign in with this">
          <TextInput id="ud-email" type="email" inputMode="email" autoComplete="off" value={v.email} onChange={(x) => setV((o) => ({ ...o, email: x }))} ariaInvalid={Boolean(errors.email)} />
        </Field>
        <Field label="Role" fieldId="ud-role" required error={errors.role}>
          <Select
            id="ud-role"
            value={v.role}
            onChange={(x) => setV((o) => ({ ...o, role: x as UserRole }))}
            options={ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))}
          />
        </Field>
        {user?.id === me ? <p style={{ margin: 0, font: 'var(--text-meta)', color: 'var(--ink-muted)' }}>You cannot take away your own manager role.</p> : null}
        <Field label="Mobile" fieldId="ud-phoneMobile" hint="Prints as the salesperson on quotations">
          <TextInput id="ud-phoneMobile" type="tel" inputMode="tel" value={v.phoneMobile} onChange={(x) => setV((o) => ({ ...o, phoneMobile: x }))} />
        </Field>
      </div>
    </Overlay>
  )
}

function PasswordShownOnce({ shown, onClose }: { shown: Shown; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  return (
    <Overlay
      open
      title={shown.reason === 'new' ? 'User added' : 'Password reset'}
      phone="sheet"
      onClose={onClose}
      cancelLabel="Done"
      action={{
        label: copied ? 'Copied' : 'Copy password',
        onClick: async () => {
          await navigator.clipboard?.writeText(shown.password).catch(() => undefined)
          setCopied(true)
        },
      }}
    >
      <div style={{ display: 'grid', gap: 'var(--space-3)' }}>
        <p style={{ margin: 0 }}>
          Temporary password for <b>{shown.name}</b>:
        </p>
        <div className="vcs-num" style={{ font: '600 22px/1.4 ui-monospace, monospace', letterSpacing: '.06em', padding: '12px 16px', background: 'var(--surface-page)', borderRadius: 'var(--radius-md)', userSelect: 'all' }}>
          {shown.password}
        </div>
        <Banner tone="warn">This shows once. Pass it on in person or by phone; they choose their own at the next sign-in.</Banner>
      </div>
    </Overlay>
  )
}

function UserStatus({ u }: { u: UserDto }) {
  if (!u.active) return <Tag tone="grey">Inactive</Tag>
  if (u.mustChangePassword) return <Tag tone="warn">Temporary password</Tag>
  return <Tag tone="success">Active</Tag>
}
