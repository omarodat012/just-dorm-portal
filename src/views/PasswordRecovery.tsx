import { useState, type FormEvent } from 'react'
import { BadgeCheck, KeyRound, Mail } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { AuthFrame } from '../components/AuthFrame'
import { liveMode, supabase } from '../lib/supabase'
import { confirmRecoveredPassword } from '../lib/authSession'

interface Props {
  page: 'forgot-password' | 'reset-password'
  canReset: boolean
  updated: boolean
  cancel: () => Promise<void>
  cancelFailed: boolean
  go: (page: 'forgot-password' | 'login' | 'dashboard') => void
}

export function PasswordRecovery({ page, canReset, updated, cancel, cancelFailed, go }: Props) {
  const { t } = useTranslation()
  const [sent, setSent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function sendReset(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setError('')
    const email = String(new FormData(event.currentTarget).get('email') ?? '').trim()
    if (!supabase) {
      if (liveMode) setError('connectionError')
      else setSent(true)
      return
    }
    setBusy(true)
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: window.location.origin + window.location.pathname,
      })
      if (error && error.code !== 'user_not_found') setError('resetEmailError')
      else setSent(true)
    } catch { setError('resetEmailError') }
    finally { setBusy(false) }
  }

  async function setPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || !canReset || !supabase) return
    setError('')
    const form = event.currentTarget
    const fields = new FormData(form)
    const password = String(fields.get('password') ?? '')
    if (password.length < 8) { setError('passwordMinLength'); return }
    if (password !== fields.get('confirmPassword')) { setError('passwordMismatch'); return }
    setBusy(true)
    try {
      const { error } = await supabase.auth.updateUser({ password })
      if (error) {
        setError(error.code === 'weak_password' ? 'passwordWeak' : error.code === 'same_password' ? 'passwordSame' : 'passwordUpdateError')
        return
      }
      form.reset()
      confirmRecoveredPassword()
    } catch { setError('passwordUpdateError') }
    finally { setBusy(false) }
  }

  async function returnToSignIn() {
    if (busy) return
    setError('')
    setBusy(true)
    try { await cancel() }
    finally { setBusy(false) }
  }

  if (page === 'forgot-password') {
    return <AuthFrame>
      <span className="auth-icon">{sent ? <BadgeCheck /> : <Mail />}</span>
      <h1>{t('forgotPasswordTitle')}</h1>
      {sent ? <p role="status">{t(liveMode ? 'resetEmailSent' : 'resetEmailDemo')}</p> : <>
        <p>{t('forgotPasswordHint')}</p>
        <form onSubmit={sendReset}>
          <label htmlFor="recovery-email">{t('email')}<input id="recovery-email" type="email" dir="auto" name="email" required autoComplete="email" /></label>
          {error && <p className="error" role="alert">{t(error)}</p>}
          <button className="primary" disabled={busy}>{t(busy ? 'loading' : 'sendResetLink')}</button>
        </form>
      </>}
      <button className="text-btn" onClick={() => go('login')}>{t('backLogin')}</button>
    </AuthFrame>
  }

  return <AuthFrame>
    <span className="auth-icon">{updated ? <BadgeCheck /> : <KeyRound />}</span>
    <h1>{t('setNewPassword')}</h1>
    {updated ? <>
      <p role="status">{t('passwordUpdated')}</p>
      <button className="primary" onClick={() => go('dashboard')}>{t('continuePortal')}</button>
    </> : !canReset ? <>
      <p role="status">{t('resetLinkUnavailable')}</p>
      <button className="primary" onClick={() => go('forgot-password')}>{t('requestNewResetLink')}</button>
      <button className="text-btn" onClick={() => go('login')}>{t('backLogin')}</button>
    </> : <>
      <p>{t('passwordMinLength')}</p>
      <form onSubmit={setPassword}>
        <label htmlFor="new-password">{t('newPassword')}<input id="new-password" name="password" type="password" required minLength={8} autoComplete="new-password" /></label>
        <label htmlFor="confirm-password">{t('confirmNewPassword')}<input id="confirm-password" name="confirmPassword" type="password" required minLength={8} autoComplete="new-password" /></label>
        {error && <p className="error" role="alert">{t(error)}</p>}
        <button className="primary" disabled={busy}>{t(busy ? 'loading' : 'updatePassword')}</button>
      </form>
      <button className="text-btn" disabled={busy} onClick={() => void returnToSignIn()}>{t('backLogin')}</button>
      {cancelFailed && <p className="error" role="alert">{t('actionError')}</p>}
    </>}
  </AuthFrame>
}



