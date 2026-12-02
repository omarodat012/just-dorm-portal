import { useMemo, useState } from 'react'
import { Activity, CheckCheck, ClipboardList, Clock, Download, Star, Timer } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { maintenanceCategories } from '../config/maintenanceCategories'
import { languageOf } from '../i18n'
import { encodeReportCsv, maintenanceReport } from '../lib/analytics'
import { ammanMinute } from '../lib/maintenance'
import { usePortal } from '../state'
import { orderStatuses, userRoles, type MaintenanceAction, type UserRole } from '../types/dorm'

const actions: MaintenanceAction[] = ['submitted', 'accepted', 'scheduled', 'rescheduled', 'completed', 'work_completed', 'closed']
const pageSize = 20

export function Analytics() {
  const { t, i18n } = useTranslation()
  const { orders, navigate } = usePortal()
  const lang = languageOf(i18n.language)
  const report = useMemo(() => maintenanceReport(orders), [orders])
  const integer = new Intl.NumberFormat(lang)
  const decimal = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 })
  const knownValue = (value: number | undefined, format: (value: number) => string) =>
    value === undefined ? '—' : format(value)
  const kpis = [
    { title: 'totalOrders', value: integer.format(report.total), icon: ClipboardList, color: 'green' },
    { title: 'activeOrders', value: integer.format(report.active), icon: Activity, color: 'amber' },
    { title: 'completed', value: integer.format(report.completed), icon: CheckCheck, color: 'completed' },
    { title: 'averageRating', value: knownValue(report.averageRating, rating => t('ratingFraction', { rating: decimal.format(rating) })), icon: Star, color: 'amber' },
    { title: 'averageAccept', value: knownValue(report.averageAccept, minutes => t('durationMinutes', { minutes: integer.format(Math.round(minutes)) })), icon: Timer, color: 'green' },
    { title: 'averageCompletion', value: knownValue(report.averageCompletion, minutes => {
      const duration = Math.round(minutes)
      return t('durationHours', { hours: integer.format(Math.floor(duration / 60)), minutes: integer.format(duration % 60) })
    }), icon: Clock, color: 'blue' },
  ]

  return <div className="analytics-page">
    <div className="page-title"><h1>{t('analytics')}</h1></div>
    <div className="analytics-kpis">{kpis.map(({ title, value, icon: Icon, color }) => <div className="stat-card" key={title}>
      <span className={'icon-tile ' + color}><Icon size={20} /></span><div><span className="stat-label">{t(title)}</span>
        <strong className="stat-value">{value}</strong></div>
    </div>)}</div>

    <div className="analytics-charts">
      <Breakdown title={t('ordersByStatus')} rows={orderStatuses.map(status => ({
        label: t('status.' + status), count: report.statusCounts[status], status,
      }))} maximum={report.total} />
      <Breakdown title={t('topCategories')} rows={report.categories.map(([id, count]) => ({
        label: maintenanceCategories[id][lang], count,
      }))} maximum={report.categories[0]?.[1] ?? 0} />
    </div>

    <section className="panel"><div className="panel-heading"><h2>{t('recentRatings')}</h2><Star size={18} /></div>
      {report.ratings.length ? <ul className="ratings-feed">{report.ratings.slice(0, 6).map(({ order, date }) => <li key={order.id}>
        <div className="rating-row"><button className="text-btn" onClick={() => navigate('maintenance/' + order.id)}>
          {maintenanceCategories[order.category][lang]} · <bdi>{order.dormId ?? order.room ?? '—'}</bdi></button>
          <span className="rating-stars" aria-label={t('ratingOutOf', { rating: order.rating })}>{'★'.repeat(order.rating!)}{'☆'.repeat(5 - order.rating!)}</span></div>
        {order.feedback && <p dir="auto">{order.feedback}</p>}
        <time dateTime={date} dir="ltr">{ammanMinute(date)}</time>
      </li>)}</ul> : <p className="panel-message">{t('noRatings')}</p>}
    </section>

    <AuditTable rows={report.audit} />
  </div>
}

type BreakdownRow = { label: string; count: number; status?: string }
function Breakdown({ title, rows, maximum }: { title: string; rows: BreakdownRow[]; maximum: number }) {
  const { t, i18n } = useTranslation()
  const number = new Intl.NumberFormat(i18n.language)
  return <section className="panel"><div className="panel-heading"><h2>{title}</h2></div>
    {rows.length ? <ul className="analytics-bars">{rows.map(row => <li key={row.label}>
      <div><span>{row.label}</span><strong>{number.format(row.count)}</strong></div>
      <div className="chart-track" aria-hidden="true"><span data-status={row.status} style={{ inlineSize: (maximum ? row.count / maximum * 100 : 0) + '%' }} /></div>
    </li>)}</ul> : <p className="panel-message">{t('noOrders')}</p>}
  </section>
}

function AuditTable({ rows }: { rows: ReturnType<typeof maintenanceReport>['audit'] }) {
  const { t, i18n } = useTranslation()
  const { navigate } = usePortal()
  const lang = languageOf(i18n.language)
  const number = new Intl.NumberFormat(lang)
  const [query, setQuery] = useState('')
  const [action, setAction] = useState('')
  const [role, setRole] = useState('')
  const [page, setPage] = useState(0)
  const search = query.trim().toLocaleLowerCase(lang)
  const filtered = rows.filter(({ event, order }) =>
    (!action || event.action === action) && (!role || event.actorRole === role) &&
    (!search || [event.actorName, event.note, order.id, order.room, order.dormId, ammanMinute(event.occurredAt),
      t('maintenanceEvent.' + event.action), event.actorRole && t('roles.' + event.actorRole)]
      .some(value => value?.toLocaleLowerCase(lang).includes(search))))
  const lastPage = Math.max(0, Math.ceil(filtered.length / pageSize) - 1)
  const current = Math.min(page, lastPage)
  const visible = filtered.slice(current * pageSize, (current + 1) * pageSize)
  const fields = ['auditTimestamp', 'orderId', 'maintenanceLocation', 'dormId', 'auditAction', 'auditActor', 'role', 'auditNote']
  function exportCsv() {
    const header = [...fields, 'category', 'filterStatus', 'serviceRating', 'auditFeedback'].map(key => t(key))
    const records = filtered.map(({ event, order }) => [
      ammanMinute(event.occurredAt), order.id, order.room ?? '', order.dormId ?? '',
      t('maintenanceEvent.' + event.action), event.actorName, event.actorRole ? t('roles.' + event.actorRole) : '',
      event.note ?? '', maintenanceCategories[order.category][lang], t('status.' + order.status), order.rating ?? '', order.feedback ?? '',
    ])
    const url = URL.createObjectURL(new Blob([encodeReportCsv([header, ...records])], { type: 'text/csv;charset=utf-8' }))
    const link = document.createElement('a')
    link.href = url
    link.download = 'helen-house-maintenance-' + ammanMinute(new Date()).slice(0, 10) + '.csv'
    document.body.append(link)
    link.click()
    link.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  return <section className="panel audit-panel">
    <div className="panel-heading"><div><h2>{t('auditLog')}</h2><small className="helper">{t('ammanTime')}</small></div>
      <button className="primary" disabled={!filtered.length} onClick={exportCsv}><Download size={16} />{t('exportCsv')}</button></div>
    <div className="analytics-filters">
      <label>{t('auditSearch')}<input type="search" value={query} onChange={e => { setQuery(e.target.value); setPage(0) }} /></label>
      <label>{t('auditAction')}<select value={action} onChange={e => { setAction(e.target.value); setPage(0) }}>
        <option value="">{t('allOrders')}</option>
        {actions.map(value => <option key={value} value={value}>{t('maintenanceEvent.' + value)}</option>)}
      </select></label>
      <label>{t('role')}<select value={role} onChange={e => { setRole(e.target.value as UserRole); setPage(0) }}>
        <option value="">{t('allOrders')}</option>
        {userRoles.map(value => <option key={value} value={value}>{t('roles.' + value)}</option>)}
      </select></label>
    </div>
    {visible.length ? <><div className="audit-scroll" tabIndex={0} role="region" aria-label={t('auditLog')}>
      <table className="audit-table"><thead><tr>{fields.map(key => <th key={key} scope="col">{t(key)}</th>)}</tr></thead>
        <tbody>{visible.map(({ order, event }) => <tr key={event.id}>
          <td><time dir="ltr" dateTime={event.occurredAt}>{ammanMinute(event.occurredAt)}</time></td>
          <td><button className="text-btn audit-id" dir="ltr" onClick={() => navigate('maintenance/' + order.id)}>{order.id}</button></td>
          <td><bdi>{order.room ?? '—'}</bdi></td><td><bdi>{order.dormId ?? '—'}</bdi></td>
          <td>{t('maintenanceEvent.' + event.action)}</td><td><bdi>{event.actorName}</bdi></td>
          <td>{event.actorRole ? t('roles.' + event.actorRole) : '—'}</td><td dir="auto">{event.note ?? '—'}</td>
        </tr>)}</tbody>
      </table>
    </div><div className="audit-pagination">
      <button className="text-btn" disabled={current === 0} onClick={() => setPage(current - 1)}>{t('previousPage')}</button>
      <span>{t('auditPage', { page: number.format(current + 1), pages: number.format(lastPage + 1), total: number.format(filtered.length) })}</span>
      <button className="text-btn" disabled={current === lastPage} onClick={() => setPage(current + 1)}>{t('nextPage')}</button>
    </div></> : <p className="panel-message">{t(rows.length ? 'noMatchingAudit' : 'noEvents')}</p>}
  </section>
}

