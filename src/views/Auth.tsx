import { newId } from '../lib/newId'
import { useState, type FormEvent } from 'react'
import { ChevronLeft, Clock3 } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { AuthFrame } from '../components/AuthFrame'
import { dormIdFor } from '../config/appConfig'
import { relationships, type UserProfile } from '../types/dorm'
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
  const [accountType, setAccountType] = useState('student')
  const staff = accountType === 'staff'
  const student = accountType === 'student'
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
      const role = staff ? publicStaffRoles.find(candidate => candidate === requestedRole) : student ? 'student' : 'guardian'
      const relationship = relationships.find(r=>r===get('relationship'))
      if (!role) { setError('invalidSignupRole'); return }
      if (!name.trim() || !get('phone') || (student && (!room.trim() || !get('studentNumber') || !get('floor'))) ||
        (role==='guardian' && (!relationship || !get('identifier')))) {
        setError('requiredFields')
        return
      }
      const profile: UserProfile = {
        id: newId(), name: name.trim(), status: 'pending', createdAt: new Date().toISOString(),
        role, email: get('email'), phone: get('phone'),
        ...(role==='guardian' && {relationship, requestedIdentifier:get('identifier')}),
        ...(student && { studentNumber: get('studentNumber'), floor: get('floor'),
          room: room.trim(), dormId: dormIdFor(name, room) }),
      }
      if (supabase) {
        setBusy(true)
        try {
          const { error } = await supabase.auth.signUp({
            email: profile.email, password,
            options: { data: { full_name: profile.name, phone: profile.phone, role: profile.role,
              university_id: profile.studentNumber, room_number: profile.room, floor_number: profile.floor,
              requested_student_identifier:profile.requestedIdentifier,relationship:profile.relationship } },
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
      <><h1>{t(page === 'login' ? 'loginHeading' : 'createAccount')}</h1>
      <p>{t(page === 'login' ? liveMode ? 'liveLoginHint' : 'loginHint' : 'registerHint')}</p>
      <form onSubmit={submit}>
        {page === 'register' && <><fieldset><legend>{t('accountType')}</legend><div className="segmented">{['student','guardian','staff'].map(type => <button type="button" key={type} aria-pressed={accountType === type} onClick={() => setAccountType(type)}>{t(type === 'staff' ? 'staffRegistration' : 'roles.'+type)}</button>)}</div></fieldset>
          {accountType==='guardian' && <><label>{t('guardian.relationship')}<select name="relationship" required>{relationships.map(r=><option key={r} value={r}>{t('guardian.'+r)}</option>)}</select></label>
            <label>{t('guardian.identifier')}<input name="identifier" required maxLength={320} dir="auto"/></label></>}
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
          {student && <><label>{t('studentNumber')}<input name="studentNumber" required maxLength={50} /></label><div className="field-row"><label>{t('floor')}<input name="floor" required type="number" min="0" max="2147483647" /></label><label>{t('room')}<input required maxLength={40} value={room} onChange={e => setRoom(e.target.value)} /></label></div>
          <label>{t('dormId')}<input readOnly dir="auto" value={dormIdFor(name, room)} placeholder={t('idPreview')} /></label></>}</>}
        {error && <p role="alert" className="error">{t(error)}</p>}
        <button className="primary" disabled={busy}>{t(busy ? 'loading' : page === 'login' ? 'signIn' : 'submitRegistration')}</button>
      </form>
      {!liveMode && page === 'login' && <p className="demo-note">{t('demoLogin')} <bdi>sara@example.com / DormPreview1</bdi></p>}
      <button className="text-btn" onClick={() => go(page === 'login' ? 'register' : 'login')}><ChevronLeft size={16} />{t(page === 'login' ? 'createAccount' : 'backLogin')}</button></>}
  </AuthFrame>
}



