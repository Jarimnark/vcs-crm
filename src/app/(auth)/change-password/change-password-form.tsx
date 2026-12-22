'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { Button, Field, FormError, TextInput, ToastProvider, useSubmit } from '@/components/vcs'
import { signOut } from '@/lib/auth-client'
import { changePasswordAction } from './actions'

export function ChangePasswordForm(props: { name: string; forced: boolean }) {
  // The auth pages sit outside the app shell, which normally provides toasts.
  return (
    <ToastProvider>
      <Form {...props} />
    </ToastProvider>
  )
}

function Form({ name, forced }: { name: string; forced: boolean }) {
  const router = useRouter()
  const [password, setPassword] = useState('')
  const [repeat, setRepeat] = useState('')
  const { errors, formError, pending, run } = useSubmit<void>('cp', () => {
    router.push('/tasks')
    router.refresh()
  })

  function submit(e: React.FormEvent) {
    e.preventDefault()
    run(
      {
        password: password.length < 8 && 'At least 8 characters',
        repeat: password !== repeat && 'The two passwords differ',
      },
      () => changePasswordAction({ password, repeat }),
    )
  }

  return (
    <div className="vcs-root vcs-auth">
      <form className="vcs-auth__card" onSubmit={submit} noValidate>
        <h1 className="vcs-auth__title">Choose a new password</h1>
        <p className="vcs-auth__lead">
          {forced
            ? `${name}, you signed in with a temporary password. Pick your own to continue.`
            : 'Your other sign-ins will end.'}
        </p>
        <FormError message={formError} />
        <Field label="New password" fieldId="cp-password" required error={errors.password} hint="At least 8 characters">
          <TextInput id="cp-password" type="password" autoComplete="new-password" value={password} onChange={setPassword} ariaInvalid={Boolean(errors.password)} />
        </Field>
        <Field label="Repeat it" fieldId="cp-repeat" required error={errors.repeat}>
          <TextInput id="cp-repeat" type="password" autoComplete="new-password" value={repeat} onChange={setRepeat} ariaInvalid={Boolean(errors.repeat)} />
        </Field>
        <Button type="submit" block size="lg" loading={pending} loadingLabel="Saving…">
          Save password
        </Button>
        {forced ? (
          // Someone else's temporary password, or not now: the only way out.
          <button
            type="button"
            className="vcs-link"
            style={{ background: 'none', border: 0, padding: 0, justifySelf: 'center', cursor: 'pointer', font: 'inherit' }}
            onClick={async () => {
              await signOut()
              router.push('/sign-in')
              router.refresh()
            }}
          >
            Sign out
          </button>
        ) : (
          <Link className="vcs-link" href="/tasks" style={{ justifySelf: 'center' }}>
            Cancel
          </Link>
        )}
      </form>
    </div>
  )
}
