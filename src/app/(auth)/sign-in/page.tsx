'use client'

// Sign in (design 3.3): a full-page card. No self-service sign-up and no
// email reset in Phase 1: a manager adds users and resets passwords.
import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { signIn } from '@/lib/auth-client'
import { Banner, Button, Field, TextInput } from '@/components/vcs'

export default function SignInPage() {
  const router = useRouter()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    const { error } = await signIn.email({ email, password })
    if (error) {
      setError(
        error.code === 'USER_DEACTIVATED'
          ? 'This account is deactivated. Ask a sales manager to turn it back on.'
          : 'Sign-in failed. Check your email and password.',
      )
      setBusy(false)
      return
    }
    // A temporary password goes on to /change-password (the pages redirect).
    router.push('/tasks')
    router.refresh()
  }

  return (
    <div className="vcs-root vcs-auth">
      <form className="vcs-auth__card" onSubmit={onSubmit}>
        <div className="vcs-auth__brand">
          <span className="vcs-brand__mark">VCS</span> CRM
        </div>
        <h1 className="vcs-auth__title">Sign in</h1>
        {error ? <Banner tone="alert">{error}</Banner> : null}
        <Field label="Email" fieldId="si-email">
          <TextInput id="si-email" name="email" type="email" inputMode="email" autoComplete="email" required value={email} onChange={setEmail} />
        </Field>
        <Field label="Password" fieldId="si-password">
          <TextInput id="si-password" name="password" type="password" autoComplete="current-password" required value={password} onChange={setPassword} />
        </Field>
        <Button type="submit" block size="lg" loading={busy} loadingLabel="Signing in…">
          Sign in
        </Button>
        <p className="vcs-auth__lead" style={{ textAlign: 'center' }}>
          Forgot your password? Ask a sales manager to reset it.
        </p>
      </form>
    </div>
  )
}
