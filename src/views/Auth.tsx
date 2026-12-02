import { newId } from '../lib/newId'
import { useState, type FormEvent } from 'react'
import { ChevronLeft, Clock3, GraduationCap, ShieldCheck } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { AuthFrame } from '../components/AuthFrame'
import { dormIdFor } from '../config/appConfig'
import type { UserProfile } from '../types/dorm'
import { liveMode, supabase } from '../lib/supabase'

type AuthPage = 'login' | 'register' | 'pending' | 'rejected'
const publicStaffRoles = ['front_office', 'supervisor', 'housekeeping', 'technician'] as const
interface AuthProps {
  page: AuthPage
  go: (page: AuthPage) => void
  login: () => void
  pending: (profile: UserProfile) => void
  pendingName: string
  signedIn: boolean
  signOut: () => void
  signOutError: boolean
  refresh: () => void
}

export function Auth({ page, go, login, pending, pendingName, signedIn, signOut, signOutError, refresh }: AuthProps) {
  const { t } = useTranslation()
  const [staff, setStaff] = useState(false)
  const [name, setName] = useState('')
  const [room, setRoom] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setError('')
    const fields = new FormData(event.currentTarget)
    const get = (key: string) => String(fields.get(key) ?? '').trim()
    const password = String(fields.get('password') ?? '')
    if (page === 'register') {
      const requestedRole = get('requestedRole')
      const role = staff ? publicStaffRoles.find(candidate => candidate === requestedRole) : 'student'
      if (!role) { setError('invalidSignupRole'); return }
      if (!name.trim() || !get('phone') || (!staff && (!room.trim() || !get('studentNumber') || !get('floor')))) {
        setError('requiredFields')
        return
      }
      const profile: UserProfile = {
        id: newId(), name: name.trim(), status: 'pending',
        role, email: get('email'), phone: get('phone'),
        ...(!staff && { studentNumber: get('studentNumber'), floor: get('floor'),
          room: room.trim(), dormId: dormIdFor(name, room) }),
      }
      if (supabase) {
        setBusy(true)
        try {
          const { error } = await supabase.auth.signUp({
            email: profile.email, password,
            options: { data: { full_name: profile.name, phone: profile.phone, role: profile.role,
              university_id: profile.studentNumber, room_number: profile.room, floor_number: profile.floor } },
          })
          if (error) { setError('signupError'); return }
        } catch { setError('connectionError'); return }
        finally { setBusy(false) }
      }
      pending(profile)
    } else if (supabase) {
      setBusy(true)
      try {
        const { error } = await supabase.auth.signInWithPassword({ email: get('email'), password })
        if (error) setError(error.code === 'email_not_confirmed' ? 'confirmEmail' : 'signInError')
      } catch { setError('connectionError') }
      finally { setBusy(false) }
    } else if (get('email').toLowerCase() === 'sara@example.com' && password === 'DormPreview1') {
      login()
    } else setError('demoError')
  }
  return <AuthFrame>
    {page === 'pending' || page === 'rejected' ? <><span className="auth-icon"><Clock3 /></span><h1>{t(page === 'pending' ? 'pendingTitle' : 'rejectedTitle')}</h1>
      <p>{page === 'rejected' ? t('rejectedBody') : liveMode && !signedIn ? t('confirmEmail') : t('pendingBody', { name: pendingName })}</p>
      {!liveMode && <p className="helper">{t('registrationPreview')}</p>}
      {signedIn && page === 'pending' && <button className="primary" onClick={refresh}>{t('refreshStatus')}</button>}
      <button className={signedIn ? 'text-btn' : 'primary'} onClick={signedIn ? signOut : () => go('login')}>{t(signedIn ? 'signOut' : 'backLogin')}</button>
      {signOutError && <p role="alert">{t('actionError')}</p>}</> :
      <><span className="auth-icon">{page === 'login' ? <GraduationCap /> : <ShieldCheck />}</span><h1>{t(page === 'login' ? 'loginHeading' : 'createAccount')}</h1>
      <p>{t(page === 'login' ? liveMode ? 'liveLoginHint' : 'loginHint' : 'registerHint')}</p>
      <form onSubmit={submit}>
        {page === 'register' && <><fieldset><legend>{t('accountType')}</legend><div className="segmented">{['student','staff'].map((type, i) => <button type="button" key={type} aria-pressed={staff === Boolean(i)} onClick={() => setStaff(Boolean(i))}>{t(type === 'student' ? 'roles.student' : 'staffRegistration')}</button>)}</div></fieldset>
          {staff && <label>{t('requestedRole')}<select name="requestedRole" required>{publicStaffRoles.map(role => <option key={role} value={role}>{t('roles.' + role)}</option>)}</select></label>}
          <label>{t('fullName')}<input required maxLength={150} autoComplete="name" value={name} onChange={e => setName(e.target.value)} /></label></>}
        <label>{t('email')}<input type="email" name="email" required autoComplete="email" placeholder={!liveMode && page === 'login' ? 'sara@example.com' : undefined} /></label>
        <div>
          <div className="auth-password-heading">
            <label htmlFor="auth-password">{t('password')}</label>
            {page === 'login' && <a className="text-btn" href="#forgot-password">{t('forgotPasswordLink')}</a>}
          </div>
          <input id="auth-password" type="password" name="password" required minLength={page === 'register' ? 8 : undefined} autoComplete={page === 'login' ? 'current-password' : 'new-password'} />
        </div>
        {page === 'register' && <><label>{t('phone')}<input type="tel" name="phone" autoComplete="tel" required maxLength={50} /></label>
          {!staff && <><label>{t('studentNumber')}<input name="studentNumber" required maxLength={50} /></label><div className="field-row"><label>{t('floor')}<input name="floor" required type="number" min="0" max="2147483647" /></label><label>{t('room')}<input required maxLength={40} value={room} onChange={e => setRoom(e.target.value)} /></label></div>
          <label>{t('dormId')}<input readOnly dir="auto" value={dormIdFor(name, room)} placeholder={t('idPreview')} /></label></>}</>}
        {error && <p role="alert" className="error">{t(error)}</p>}
        <button className="primary" disabled={busy}>{t(busy ? 'loading' : page === 'login' ? 'signIn' : 'submitRegistration')}</button>
      </form>
      {!liveMode && page === 'login' && <p className="demo-note">{t('demoLogin')} <bdi>sara@example.com / DormPreview1</bdi></p>}
      <button className="text-btn" onClick={() => go(page === 'login' ? 'register' : 'login')}><ChevronLeft size={16} />{t(page === 'login' ? 'createAccount' : 'backLogin')}</button></>}
  </AuthFrame>
}



