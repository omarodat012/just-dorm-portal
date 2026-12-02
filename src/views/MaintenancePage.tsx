import { newId } from '../lib/newId'
import { useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { Camera, ClipboardList, Plus, Search, Star, ZoomIn } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Dialog, EmptyOrders } from '../components/UI'
import { categoryIds, maintenanceCategories } from '../config/maintenanceCategories'
import { languageOf } from '../i18n'
import { actionError, photoLink } from '../lib/dormData'
import { allowedAction, ammanMinute, ammanVisit } from '../lib/maintenance'
import { hasNativeCamera, takeMaintenancePhoto } from '../lib/nativeMobile'
import { compressMaintenancePhoto } from '../lib/maintenancePhoto'
import { usePortal } from '../state'
import type { IssueCategory, MaintenanceOrder, OrderStatus, StarRating } from '../types/dorm'

const statuses: OrderStatus[] = ['pending', 'accepted', 'scheduled', 'completed']

function usePhoto(photo: MaintenanceOrder['photo']) {
  const [result, setResult] = useState<{ photo: string; url?: string }>()
  const [local, setLocal] = useState<{ photo: File; url: string }>()
  useEffect(() => {
    if (!photo) return
    if (typeof photo !== 'string') {
      const url = URL.createObjectURL(photo)
      setLocal({ photo, url })
      return () => URL.revokeObjectURL(url)
    }
    let active = true
    void photoLink(photo).then(url => { if (active) setResult({ photo, url }) },
      () => { if (active) setResult({ photo }) })
    return () => { active = false }
  }, [photo])
  return { url: local && local.photo === photo ? local.url : result?.photo === photo ? result?.url : undefined,
    failed: Boolean(result && result.photo === photo && !result.url) }
}

function Assignment({ room, floor, dormId }: { room?: string; floor?: string; dormId?: string }) {
  const { t } = useTranslation()
  return <dl className="facts order-facts">
    <div><dt>{t('room')}</dt><dd><bdi>{room ?? '—'}</bdi></dd></div>
    <div><dt>{t('floor')}</dt><dd><bdi>{floor ?? '—'}</bdi></dd></div>
    <div><dt>{t('dormId')}</dt><dd><bdi>{dormId ?? '—'}</bdi></dd></div>
  </dl>
}

export function OrderForm({ close }: { close: () => void }) {
  const { t, i18n } = useTranslation()
  const { profile, submitOrder } = usePortal()
  const lang = languageOf(i18n.language)
  const [category, setCategory] = useState<IssueCategory | ''>('')
  const [description, setDescription] = useState('')
  const [photo, setPhoto] = useState<File>()
  const preview = usePhoto(photo)
  const [orderId] = useState(() => newId())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [cameraBusy, setCameraBusy] = useState(false)
  function selectPhoto(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget
    const selected = input.files?.[0]
    if (!selected) return
    setPhoto(selected)
    setError('')
    input.value = ''
  }
  async function capture() {
    if (cameraBusy || busy) return
    setCameraBusy(true)
    try {
      const captured = await takeMaintenancePhoto()
      if (captured) {
        setPhoto(captured)
        setError('')
      }
    } catch { setError('cameraUnavailable') }
    finally { setCameraBusy(false) }
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy || cameraBusy || profile.role !== 'student') return
    const issueDescription = description.trim()
    if (!issueDescription || !category) { setError('requiredFields'); return }
    setError('')
    setBusy(true)
    try {
      let attachment: File | undefined
      if (photo) {
        try { attachment = await compressMaintenancePhoto(photo) }
        catch { setError('imageError'); return }
      }
      const createdAt = new Date().toISOString()
      await submitOrder({
        id: orderId, studentId: profile.id, room: profile.room, floor: profile.floor, dormId: profile.dormId,
        category, description: issueDescription, photo: attachment, status: 'pending', createdAt: createdAt,
        timeline: [{ id: newId(), actorId: profile.id, actorName: profile.name, actorRole: 'student',
          occurredAt: createdAt, action: 'submitted', status: 'pending' }],
      })
      close()
    } catch (error) { setError(actionError(error)) }
    finally { setBusy(false) }
  }
  return <Dialog title={t('newOrder')} close={close} className="maintenance-dialog" explicitCloseOnly>
    <Assignment room={profile.room} floor={profile.floor} dormId={profile.dormId} />
    <form onSubmit={submit}>
      <label>{t('category')}<select required name="category" value={category} onChange={event => setCategory(event.target.value as IssueCategory)}>
        <option disabled value="">{t('chooseCategory')}</option>
        {categoryIds.map(id => <option key={id} value={id}>{maintenanceCategories[id][lang]}</option>)}
      </select></label>
      <label>{t('description')}<textarea required name="description" rows={4} maxLength={4000} placeholder={t('descriptionPlaceholder')}
        value={description} onChange={event => setDescription(event.target.value)} /></label>
      <div className="photo-inputs">
        <label>{t('photo')}<input type="file" accept="image/*" onChange={selectPhoto} /></label>
        {hasNativeCamera ? <button type="button" className="camera-input native-camera-button"
          disabled={cameraBusy || busy} onClick={() => void capture()}><Camera size={17} />{t('useCamera')}</button>
          : <label className="camera-input"><Camera size={17} />{t('useCamera')}<input type="file" accept="image/*" capture="environment"
            onChange={selectPhoto} /></label>}
      </div>
      {photo && <div className="photo-preview">
        {preview.url && <img src={preview.url} alt={t('attachment')} />}
        <bdi>{photo.name}</bdi><button type="button" className="text-btn" onClick={() => setPhoto(undefined)}>{t('removePhoto')}</button>
      </div>}
      {error && <p className="error" role="alert">{t(error)}</p>}
      <div className="order-form-actions">
        <button type="button" className="text-btn" onClick={close}>{t('cancel')}</button>
        <button type="submit" className="primary" disabled={busy || cameraBusy}>{t(busy ? 'loading' : 'submitOrder')}</button>
      </div>
    </form>
  </Dialog>
}

export function OrderRows({ orders }: { orders: MaintenanceOrder[] }) {
  const { t, i18n } = useTranslation()
  const { navigate } = usePortal()
  const lang = languageOf(i18n.language)
  return <div className="maintenance-rows">{orders.map(order => {
    const category = maintenanceCategories[order.category]
    return <button className="maintenance-row" key={order.id} onClick={() => navigate('maintenance/' + order.id)}>
      <span className="icon-tile green"><category.icon size={20} /></span>
      <span className="order-row-copy"><strong>{category[lang]}</strong><small>{order.dormId ? <bdi>{order.dormId}</bdi> : t('roomWithNumber', { room: order.room ?? '—' })} · <bdi>{ammanMinute(order.createdAt)}</bdi></small></span>
      <span className="pill" data-status={order.status}>{t('status.' + order.status)}</span>
    </button>
  })}</div>
}

export function Maintenance() {
  const { t, i18n } = useTranslation()
  const { profile, orders, newOrder, orderId, navigate } = usePortal()
  const [status, setStatus] = useState<OrderStatus | 'all'>('all')
  const [query, setQuery] = useState('')
  const search = query.trim().toLocaleLowerCase()
  const visible = profile.role === 'student' ? orders.filter(order => order.studentId === profile.id) : orders
  const matching = visible.filter(order => {
    const category = maintenanceCategories[order.category]
    return (status === 'all' || order.status === status) && [order.room, order.dormId, category.en, category.ar, order.category]
      .some(value => value?.toLocaleLowerCase().includes(search))
  })
  const selected = visible.find(order => order.id === orderId)
  const close = () => navigate('maintenance')
  return <>
    <div className="page-title"><h1>{t('maintenance')}</h1>{profile.role === 'student' &&
      <button className="primary" onClick={newOrder}><Plus size={17} />{t('newOrder')}</button>}</div>
    <section className="panel">
      <div className="panel-heading"><h2>{t('orderHistory')}</h2><ClipboardList size={20} /></div>
      <div className="maintenance-filters">
        <label className="order-search"><span>{t('searchOrders')}</span><span><Search size={17} /><input type="search" value={query}
          onChange={e => setQuery(e.target.value)} placeholder={t('searchPlaceholder')} /></span></label>
        <label>{t('filterStatus')}<select value={status} onChange={e => setStatus(e.target.value as typeof status)}>
          <option value="all">{t('allOrders')}</option>
          {statuses.map(value => <option key={value} value={value}>{t('status.' + value)}</option>)}
        </select></label>
      </div>
      {matching.length ? <OrderRows orders={matching} /> : visible.length ? <p className="panel-message">{t('noMatchingOrders')}</p> : <EmptyOrders />}
    </section>
    {selected ? <OrderDetail key={selected.id} order={selected} close={close} lang={languageOf(i18n.language)} />
      : orderId && <Dialog title={t('orderDetails')} close={close}><p className="helper">{t('orderUnavailable')}</p></Dialog>}
  </>
}

function OrderDetail({ order, close, lang }: { order: MaintenanceOrder; close: () => void; lang: 'ar' | 'en' }) {
  const { t } = useTranslation()
  const [zoom, setZoom] = useState(false)
  const photo = usePhoto(order.photo)
  const category = maintenanceCategories[order.category]
  const accepted = order.timeline.find(event => event.action === 'accepted')
  return <Dialog title={t(zoom ? 'attachment' : 'orderDetails')} close={zoom ? () => setZoom(false) : close} className="maintenance-dialog">
    {zoom && photo.url ? <img className="zoom-photo" src={photo.url} alt={t('attachment')} /> : <>
      <div className="order-detail-heading"><strong><category.icon size={20} />{category[lang]}</strong>
        <span className="pill" data-status={order.status}>{t('status.' + order.status)}</span></div>
      <Assignment room={order.room} floor={order.floor} dormId={order.dormId} />
      <p className="order-description" dir="auto">{order.description}</p>
      {photo.url && <button className="photo-zoom-button" onClick={() => setZoom(true)} aria-label={t('zoomPhoto')}>
        <img src={photo.url} alt={t('attachment')} /><ZoomIn size={18} /></button>}
      {photo.failed && <p role="status">{t('imageError')}</p>}
      {accepted && order.acceptedAt && <p className="order-meta">{t('acceptedBy')} <bdi>{accepted.actorName}</bdi> · <bdi>{ammanMinute(order.acceptedAt)}</bdi></p>}
      {order.scheduledFor && <p className="order-meta">{t('visitAmman')} <bdi>{ammanMinute(order.scheduledFor)}</bdi></p>}
      {order.rating && <div className="order-rating"><span aria-label={t('ratingOutOf', { rating: order.rating })}>{'★'.repeat(order.rating)}{'☆'.repeat(5 - order.rating)}</span>
        {order.feedback && <p dir="auto">{order.feedback}</p>}</div>}
      <OrderActions order={order} />
      <section className="timeline-section"><h3>{t('auditLog')}</h3><ol className="audit-timeline">
        {order.timeline.map(event => <li key={event.id}>
          <strong>{t('maintenanceEvent.' + event.action)}</strong>
          <time dateTime={event.occurredAt} dir="ltr">{ammanMinute(event.occurredAt)}</time>
          <small><bdi>{event.actorName}</bdi>{event.actorRole && <> · {t('roles.' + event.actorRole)}</>}</small>
          {event.note && <p dir="auto">{event.note}</p>}
        </li>)}
      </ol><p className="helper">{t('ammanTime')}</p></section>
    </>}
  </Dialog>
}

const stars: StarRating[] = [1, 2, 3, 4, 5]
function OrderActions({ order }: { order: MaintenanceOrder }) {
  const { t } = useTranslation()
  const { profile, transitionOrder } = usePortal()
  const action = allowedAction(order, profile)
  const [ratingOpen, setRatingOpen] = useState(false)
  const [rating, setRating] = useState<StarRating>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const visit = order.scheduledFor ? ammanMinute(order.scheduledFor).split(' ') : []
  async function run(command: Parameters<typeof transitionOrder>[1]) {
    if (busy) return
    setBusy(true)
    setError('')
    try { await transitionOrder(order, command) }
    catch (error) { setError(actionError(error)) }
    finally { setBusy(false) }
  }
  function schedule(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    const local = fields.get('date') + 'T' + fields.get('time')
    const instant = ammanVisit(local)
    if (!instant || Date.parse(instant) <= Date.now()) { setError('futureVisit'); return }
    void run({ kind: 'schedule', visit: local, note: String(fields.get('note') ?? '').trim() || undefined })
  }
  if (!action) return null
  return <section className="order-actions">
    {action === 'accept' && <button className="primary" disabled={busy} onClick={() => void run({ kind: 'accept' })}>{t('acceptOrder')}</button>}
    {action === 'schedule' && <form key={order.scheduledFor ?? 'initial'} onSubmit={schedule}>
      <h3>{t(order.status === 'scheduled' ? 'rescheduleVisit' : 'scheduleVisit')}</h3>
      <div className="field-row"><label>{t('visitDate')}<input name="date" type="date" required defaultValue={visit[0]} /></label>
        <label>{t('visitTime')}<input name="time" type="time" required defaultValue={visit[1]} /></label></div>
      <p className="helper">{t('ammanTime')}</p>
      <label>{t('technicianNote')}<textarea name="note" maxLength={1000} rows={2} defaultValue={order.progressNote} /></label>
      <button className="primary" disabled={busy}>{t(order.status === 'scheduled' ? 'rescheduleVisit' : 'scheduleVisit')}</button>
    </form>}
    {action === 'complete' && (!ratingOpen
      ? <button className="primary" onClick={() => setRatingOpen(true)}>{t('completeAndRate')}</button>
      : <form onSubmit={event => {
        event.preventDefault()
        if (rating) void run({ kind: 'complete', rating, feedback: String(new FormData(event.currentTarget).get('feedback') ?? '').trim() || undefined })
      }}>
        <fieldset><legend>{t('serviceRating')}</legend><div className="rating-options">
          {stars.map(value => <button type="button" key={value} aria-label={t('ratingOutOf', { rating: value })}
            aria-pressed={rating === value} onClick={() => setRating(value)}><Star fill={rating && value <= rating ? 'currentColor' : 'none'} size={23} /></button>)}
        </div></fieldset>
        <label>{t('optionalFeedback')}<textarea name="feedback" maxLength={2000} rows={3} /></label>
        <button className="primary" disabled={!rating || busy}>{t('completeAndRate')}</button>
      </form>)}
    {error && <p className="error" role="alert">{t(error)}</p>}
  </section>
}



