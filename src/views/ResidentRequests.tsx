import { useEffect, useState, type FormEvent } from 'react'
import { LockKeyhole, Plus, RefreshCw } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Dialog } from '../components/UI'
import { ammanMinute } from '../lib/maintenance'
import { newId } from '../lib/newId'
import {
  createRequest, readRequests, requestCategories, requestReviewers, requestStatuses, reviewRequest,
  type RequestCategory, type RequestStatus, type ResidentRequest,
} from '../lib/residentRequests'
import { usePortal } from '../state'
import './residentRequests.css'

function PrivacyBadge() {
  const { t } = useTranslation()
  return <span className="pill request-private"><LockKeyhole size={14} />{t('personalRequests.confidential')}</span>
}

function NewRequest({ close, saved }: { close: () => void; saved: () => void }) {
  const { profile } = usePortal()
  const { t } = useTranslation()
  const [id] = useState(newId)
  const [category, setCategory] = useState<RequestCategory | ''>('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    const description = String(new FormData(event.currentTarget).get('description') ?? '').trim()
    if (!description || !category) { setError('requiredFields'); return }
    setBusy(true)
    setError('')
    try { await createRequest(profile, id, category, description); saved() }
    catch { setError('actionError') }
    finally { setBusy(false) }
  }
  return <Dialog title={t('personalRequests.new')} close={() => { if (!busy) close() }} explicitCloseOnly>
    <form onSubmit={submit} className="resident-form">
      <label>{t('category')}<select required value={category} onChange={e => setCategory(e.target.value as RequestCategory)}>
        <option value="" disabled>{t('chooseCategory')}</option>
        {requestCategories.map(item => <option key={item} value={item}>{t('personalRequests.categories.' + item)}</option>)}
      </select></label>
      {category === 'roommate_conflict' && <div className="privacy-info"><PrivacyBadge /><p>{t('personalRequests.privacyHint')}</p></div>}
      <label>{t('description')}<textarea dir="auto" name="description" rows={4} maxLength={4000} required /></label>
      {error && <p role="alert" className="error">{t(error)}</p>}
      <div className="button-row"><button className="text-btn" type="button" disabled={busy} onClick={close}>{t('cancel')}</button>
        <button className="primary" disabled={busy}>{t('personalRequests.submit')}</button></div>
    </form>
  </Dialog>
}

function Review({ request, refresh }: { request: ResidentRequest; refresh: () => void }) {
  const { profile } = usePortal()
  const { t } = useTranslation()
  const [note, setNote] = useState(request.staff_note ?? '')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  async function update(status: RequestStatus) {
    if (busy) return
    setBusy(true)
    setFailed(false)
    try { await reviewRequest(profile, request, status, note); refresh() }
    catch { setFailed(true) }
    finally { setBusy(false) }
  }
  return <details className="request-review"><summary>{t('personalRequests.review')}</summary>
    <label>{t('personalRequests.response')}<textarea dir="auto" rows={2} maxLength={2000} value={note} onChange={e => setNote(e.target.value)} /></label>
    <div className="button-row">
      {requestStatuses.filter(status => status !== 'pending' && status !== request.status).map(status =>
        <button type="button" className={status === 'rejected' ? 'text-btn' : 'primary'} key={status} disabled={busy}
          onClick={() => void update(status)}>{t('personalRequests.actions.' + status)}</button>)}
      {note.trim() !== (request.staff_note ?? '') && <button type="button" className="text-btn" disabled={busy}
        onClick={() => void update(request.status)}>{t('personalRequests.saveNote')}</button>}
    </div>
    {failed && <p className="error" role="alert">{t('actionError')}</p>}
  </details>
}

function RequestList() {
  const { profile } = usePortal()
  const { t } = useTranslation()
  const staff = requestReviewers.includes(profile.role)
  const [rows, setRows] = useState<ResidentRequest[]>()
  const [revision, setRevision] = useState(0)
  const [failed, setFailed] = useState(false)
  const [formOpen, setFormOpen] = useState(false)
  const [status, setStatus] = useState('')
  const [category, setCategory] = useState('')
  const refresh = () => setRevision(n => n + 1)
  useEffect(() => {
    let current = true
    setFailed(false)
    readRequests(profile).then(items => { if (current) setRows(items) })
      .catch(() => { if (current) setFailed(true) })
    return () => { current = false }
  }, [profile.id, profile.role, profile.status, revision])
  const matching = rows?.filter(r => (!status || r.status === status) && (!category || r.category === category))
  return <>
    <div className="page-title resident-title"><h1>{t('personalRequests.title')}</h1>
      {profile.role==='student' && <button className="primary" onClick={() => setFormOpen(true)}><Plus size={17} />{t('personalRequests.new')}</button>}
    </div>
    <section className="panel"><div className="panel-heading"><h2>{t(staff ? 'personalRequests.queue' : profile.role === 'guardian' ? 'guardian.requests' : 'personalRequests.mine')}</h2>
      <button className="icon-btn" aria-label={t('personalRequests.refresh')} onClick={refresh}><RefreshCw size={17} /></button></div>
      {staff && <div className="resident-filters">
        <label>{t('filterStatus')}<select value={status} onChange={e => setStatus(e.target.value)}>
          <option value="">{t('allOrders')}</option>{requestStatuses.map(s => <option key={s} value={s}>{t('personalRequests.status.' + s)}</option>)}
        </select></label>
        <label>{t('category')}<select value={category} onChange={e => setCategory(e.target.value)}>
          <option value="">{t('allOrders')}</option>{requestCategories.map(c => <option key={c} value={c}>{t('personalRequests.categories.' + c)}</option>)}
        </select></label>
      </div>}
      {failed ? <p className="panel-message error" role="alert">{t('connectionError')}</p> : !matching ? <p className="panel-message" role="status">{t('loading')}</p>
        : !matching.length ? <p className="panel-message">{t(rows?.length ? 'personalRequests.noMatches' : 'personalRequests.empty')}</p>
        : matching.map(r => <article className="resident-record" key={r.id} data-private={r.privacy_level === 'confidential'}>
          <div className="resident-heading"><h3>{t('personalRequests.categories.' + r.category)}</h3>
            <span className="pill" data-status={r.status}>{t('personalRequests.status.' + r.status)}</span>
            {r.privacy_level === 'confidential' && <PrivacyBadge />}</div>
          {profile.role!=='student' && <p className="helper"><bdi>{r.dorm_id_snapshot}</bdi> · {t('roomWithNumber', { room: r.room_number })} · {t('floor')} {r.floor}</p>}
          <p dir="auto" className="resident-prose">{r.description}</p>
          {r.staff_note && <div className="resident-response"><strong>{t('personalRequests.staffResponse')}</strong><p dir="auto">{r.staff_note}</p></div>}
          <p className="helper">{t('personalRequests.submitted')} <time dir="ltr" dateTime={r.created_at}>{ammanMinute(r.created_at)}</time>
            {r.updated_at !== r.created_at && <> · {t('personalRequests.updated')} <time dir="ltr" dateTime={r.updated_at}>{ammanMinute(r.updated_at)}</time></>}</p>
          {staff && <Review key={r.updated_at} request={r} refresh={refresh} />}
        </article>)}
    </section>
    {formOpen && <NewRequest close={() => setFormOpen(false)} saved={() => { setFormOpen(false); refresh() }} />}
  </>
}

export function ResidentRequests() {
  const { profile } = usePortal()
  if (profile.status !== 'approved' || !(profile.role === 'student' || profile.role==='guardian' || requestReviewers.includes(profile.role))) return null
  return <RequestList key={profile.id + profile.role + (profile.linkedResidents??[]).map(r=>r.id).join(',')} />
}
