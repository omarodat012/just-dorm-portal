import { GuardianApprovals } from './GuardianApprovals'
import { newId } from '../lib/newId'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { BadgeCheck, Check, ShieldCheck } from 'lucide-react'
import { Dialog } from '../components/UI'
import { dormIdFor } from '../config/appConfig'
import { actionError } from '../lib/dormData'
import { usePortal, type ReviewDecision } from '../state'
import { userRoles, type UserProfile, type UserRole } from '../types/dorm'

function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function run(action: () => Promise<void>) {
    if (busy) return false
    setError('')
    setBusy(true)
    try { await action(); return true }
    catch (error) { setError(actionError(error)); return false }
    finally { setBusy(false) }
  }
  return { busy, error, setError, run }
}

function Facts({ entries }: { entries: Array<[string, string | undefined]> }) {
  const { t } = useTranslation()
  return <dl className="facts">{entries.filter(([, value]) => value).map(([key, value]) =>
    <div key={key}><dt>{t(key)}</dt><dd><bdi>{value}</bdi></dd></div>)}</dl>
}

function personFacts(person: UserProfile): Array<[string, string | undefined]> {
  return [['studentNumber', person.studentNumber], ['room', person.room], ['floor', person.floor],
    ['dormId', person.dormId], ['phone', person.phone], ['email', person.email]]
}

export function Profile() {
  const { t } = useTranslation()
  const { profile, changes } = usePortal()
  const [editing, setEditing] = useState(false)
  const own = changes.filter(change => change.studentId === profile.id)
  return <><h1>{t('profile')}</h1>
    <section className="panel"><div className="panel-heading"><h2>{profile.name}</h2><span className="pill" data-status={profile.status}><BadgeCheck size={14} />{t('status.' + profile.status)}</span></div>
      <Facts entries={[[ 'role', t('roles.' + profile.role)], ...personFacts(profile)]} /></section>
    {profile.role === 'student' && <section className="panel">
      <div className="panel-heading"><h2>{t('roomChanges')}</h2>{!own.some(change => change.status === 'pending') &&
        <button className="text-btn" onClick={() => setEditing(true)}>{t('requestRoomId')}</button>}</div>
      {own.map(change => <div className="list-row" key={change.id}><bdi>{change.requestedDormId}</bdi><span className="pill" data-status={change.status}>{t('status.' + change.status)}</span></div>)}
      {!own.length && <p className="panel-message">{t('noChanges')}</p>}
    </section>}
    {editing && <RoomRequestForm close={() => setEditing(false)} />}
  </>
}

function RoomRequestForm({ close }: { close: () => void }) {
  const { t, i18n } = useTranslation()
  const { profile, requestRoom } = usePortal()
  const action = useAction()
  const [room, setRoom] = useState('')
  const [floor, setFloor] = useState(profile.floor ?? '')
  const name = profile.id === 'preview-student' && i18n.language === 'ar' ? 'Sara' : profile.name
  const nextId = dormIdFor(name, room)
  const unchanged = room.trim() === profile.room && Number(floor) === Number(profile.floor)
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const reason = String(new FormData(event.currentTarget).get('reason') ?? '').trim()
    if (!reason || !nextId || !floor || unchanged) { action.setError('requiredFields'); return }
    if (await action.run(() => requestRoom({
      id: newId(), studentId: profile.id, currentDormId: profile.dormId ?? '', currentRoom: profile.room ?? '',
      requestedFloor: String(Number(floor)), requestedRoom: room.trim(), requestedDormId: nextId, reason,
      status: 'pending', createdAt: new Date().toISOString(),
    }))) close()
  }
  return <Dialog title={t('requestRoomId')} close={close}><form onSubmit={submit}>
    <div className="field-row"><label>{t('newRoom')}<input required maxLength={40} value={room} onChange={e => setRoom(e.target.value)} /></label>
      <label>{t('requestedFloor')}<input required type="number" min="0" max="2147483647" value={floor} onChange={e => setFloor(e.target.value)} /></label></div>
    <label>{t('dormId')}<input readOnly dir="auto" value={nextId} /></label>
    <label>{t('reason')}<textarea name="reason" required maxLength={1000} rows={3} /></label>
    <p className="helper">{t('changeHint')}</p>
    {action.error && <p role="alert" className="error">{t(action.error)}</p>}
    <button className="primary" disabled={action.busy || !nextId || unchanged}>{t('submitRequest')}</button>
  </form></Dialog>
}

function ReviewActions({ busy, decide }: { busy: boolean; decide: (decision: ReviewDecision) => void }) {
  const { t } = useTranslation()
  return <div className="button-row">
    <button className="text-btn" disabled={busy} onClick={() => decide('rejected')}>{t('reject')}</button>
    <button className="primary" disabled={busy} onClick={() => decide('approved')}><Check size={15} />{t('approve')}</button>
  </div>
}

export function Approvals() {
  const {profile} = usePortal()
  return profile.role==='owner' ? <GuardianApprovals/> : <GeneralApprovals/>
}
function GeneralApprovals() {
  const { t } = useTranslation()
  const { registrations, changes, reviewAccount, reviewRoom } = usePortal()
  const [tab, setTab] = useState<'students' | 'rooms' | 'guardians'>('students')
  const action = useAction()
  const pendingStudents = registrations.filter(person => person.role === 'student' && person.status === 'pending')
  const pendingRooms = changes.filter(change => change.status === 'pending')
  return <><h1>{t('approvals')}</h1>
    <div className="segmented approval-tabs" role="group" aria-label={t('approvals')}>
      <button aria-pressed={tab === 'students'} onClick={() => { action.setError(''); setTab('students') }}>{t('pendingStudents')}</button>
      <button aria-pressed={tab === 'guardians'} onClick={()=>setTab('guardians')}>{t('guardian.approvals')}</button>
      <button aria-pressed={tab === 'rooms'} onClick={() => { action.setError(''); setTab('rooms') }}>{t('roomChanges')}</button>
    </div>
    {action.error && <p className="error" role="alert">{t(action.error)}</p>}
    {tab === 'guardians' ? <GuardianApprovals/> : tab === 'students' ? <section className="panel">
      {pendingStudents.map(person => <article key={person.id} className="approval-record">
        <div className="panel-heading"><h2>{person.name}</h2><ReviewActions busy={action.busy} decide={decision => void action.run(() => reviewAccount(person.id, decision))} /></div>
        <Facts entries={personFacts(person)} />
      </article>)}
      {!pendingStudents.length && <p className="panel-message">{t('noApprovals')}</p>}
    </section> : <section className="panel">
      {pendingRooms.map(change => <article key={change.id} className="approval-record">
        <div className="panel-heading"><h2><bdi>{registrations.find(person => person.id === change.studentId)?.name ?? change.currentDormId}</bdi></h2>
          <ReviewActions busy={action.busy} decide={decision => void action.run(() => reviewRoom(change.id, decision))} /></div>
        <Facts entries={[[ 'currentRoom', change.currentRoom], ['currentDormId', change.currentDormId],
          ['newRoom', change.requestedRoom], ['requestedFloor', change.requestedFloor], ['dormId', change.requestedDormId], ['reason', change.reason]]} />
      </article>)}
      {!pendingRooms.length && <p className="panel-message">{t('noChanges')}</p>}
    </section>}
  </>
}

export function Permissions() {
  const { t } = useTranslation()
  const { profile, registrations, reviewAccount } = usePortal()
  const [editing, setEditing] = useState<UserProfile>()
  const action = useAction()
  const people = registrations.filter(person => person.role !== 'student' && person.role!=='guardian' && person.status !== 'rejected')
  return <><h1>{t('permissions')}</h1>
    {action.error && <p role="alert" className="error">{t(action.error)}</p>}
    <section className="panel"><div className="panel-heading"><h2>{t('staffOwner')}</h2><ShieldCheck size={20} /></div>
      {people.map(person => <div key={person.id} className="list-row"><div>
        <b>{person.name}</b><small>{t('roles.' + person.role)} · <bdi>{person.email}</bdi></small>
        <span className="pill" data-status={person.status}>{t('status.' + person.status)}</span>
      </div><div className="button-row">
        {person.id !== profile.id && <button className="text-btn" onClick={() => setEditing(person)}>{t('editAccess')}</button>}
        {person.status === 'pending' && <ReviewActions busy={action.busy} decide={decision => void action.run(() => reviewAccount(person.id, decision))} />}
      </div></div>)}
      {!people.length && <p className="panel-message">{t('noStaff')}</p>}
    </section>
    <section className="panel"><div className="panel-heading"><h2>{t('roleDirectory')}</h2></div>
      {userRoles.map(role => <div className="list-row" key={role}><div><b>{t('roles.' + role)}</b><small>{t('rights.' + role)}</small></div></div>)}
    </section>
    {editing && <EditAccess person={editing} close={() => setEditing(undefined)} />}
  </>
}

function EditAccess({ person, close }: { person: UserProfile; close: () => void }) {
  const { t } = useTranslation()
  const { updateStaff } = usePortal()
  const action = useAction()
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    let permissions: unknown
    try { permissions = JSON.parse(String(fields.get('permissions'))) } catch { /* Validated below. */ }
    if (!permissions || typeof permissions !== 'object' || Array.isArray(permissions)) {
      action.setError('permissionsError')
      return
    }
    const overrides = permissions as Record<string, unknown>
    if (await action.run(() => updateStaff(person.id, fields.get('role') as UserRole, overrides))) close()
  }
  return <Dialog title={t('editAccess')} close={close}><form onSubmit={submit}>
    <p>{person.name}</p><label>{t('role')}<select name="role" defaultValue={person.role}>
      {userRoles.filter(role => role !== 'student' && role!=='guardian').map(role => <option key={role} value={role}>{t('roles.' + role)}</option>)}
    </select></label>
    <label>{t('permissionData')}<textarea name="permissions" dir="ltr" rows={4} required defaultValue={JSON.stringify(person.permissions ?? {}, null, 2)} /></label>
    <p className="helper">{t('permissionHint')}</p>
    {action.error && <p role="alert" className="error">{t(action.error)}</p>}
    <button className="primary" disabled={action.busy}>{t('saveChanges')}</button>
  </form></Dialog>
}


