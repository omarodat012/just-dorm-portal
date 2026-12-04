import { useEffect, useMemo, useState } from 'react'
import { ClipboardList, Download, NotebookPen, RefreshCw, Users, WalletCards, Wrench } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { maintenanceCategories } from '../config/maintenanceCategories'
import { languageOf } from '../i18n'
import {
  downloadReportCsv,
  executiveReport,
  readExecutiveData,
  reportPeriod,
  type ReportRange,
} from '../lib/analytics'
import { contractStates, todayAmman } from '../lib/contracts'
import { ammanMinute } from '../lib/maintenance'
import { previewProfile, usePortal } from '../state'
import { orderStatuses, userRoles, type MaintenanceAction } from '../types/dorm'
import { Bars, VolumeChart } from './AnalyticsCharts'
import { AnalyticsExports } from './AnalyticsExports'
import { AnalyticsInsights } from './AnalyticsInsights'

const actions: MaintenanceAction[] = [
  'submitted',
  'accepted',
  'scheduled',
  'rescheduled',
  'completed',
  'work_completed',
  'closed',
]
const pageSize = 20
const ranges: ReportRange[] = [7, 30, 90, 'all']
const contractTones = { active: 'teal', expiring_soon: 'amber', expired: 'rose', pending_renewal: 'blue' }

export function Analytics() {
  const { profile } = usePortal()
  if (profile.status !== 'approved' || (profile.role !== 'owner' && profile.role !== 'super_admin'))
    return null
  return <ExecutiveAnalytics key={profile.id + profile.role} />
}

function ExecutiveAnalytics() {
  const { t } = useTranslation()
  const { profile, ordersReady, registrations } = usePortal()
  const [range, setRange] = useState<ReportRange>(30)
  const [data, setData] = useState<Awaited<ReturnType<typeof readExecutiveData>>>()
  const [error, setError] = useState(false)
  const [version, refresh] = useState(0)
  useEffect(() => {
    let current = true
    setError(false)
    readExecutiveData(profile, [previewProfile('student', false), ...registrations])
      .then((result) => {
        if (current) setData(result)
      })
      .catch(() => {
        if (current) setError(true)
      })
    return () => {
      current = false
    }
  }, [profile.id, profile.role, version])

  return (
    <div className="analytics-page">
      <div className="page-title report-title">
        <h1>{t('analytics')}</h1>
        <button
          className="icon-btn"
          aria-label={t('residents.refresh')}
          onClick={() => refresh((n) => n + 1)}
        >
          <RefreshCw size={17} />
        </button>
      </div>
      <div className="report-range">
        <label htmlFor="report-period">{t('reports.period')}</label>
        <select
          id="report-period"
          value={range}
          onChange={(event) =>
            setRange(event.target.value === 'all' ? 'all' : (Number(event.target.value) as ReportRange))
          }
        >
          {ranges.map((value) => (
            <option value={value} key={value}>
              {t('reports.range.' + value)}
            </option>
          ))}
        </select>
        <small>{t('reports.scope')}</small>
      </div>
      {error && (
        <p className="panel panel-message" role="alert">
          {t('connectionError')}
        </p>
      )}
      {data && ordersReady ? (
        <ReportContent data={data} range={range} />
      ) : (
        !error && (
          <p className="panel panel-message" role="status">
            {t('loading')}
          </p>
        )
      )}
    </div>
  )
}

function ReportContent({
  data,
  range,
}: {
  data: Awaited<ReturnType<typeof readExecutiveData>>
  range: ReportRange
}) {
  const { t, i18n } = useTranslation()
  const { orders } = usePortal()
  const lang = languageOf(i18n.language)
  const today = todayAmman()
  const period = useMemo(() => reportPeriod(range, today), [range, today])
  const report = useMemo(
    () => executiveReport(orders, data.requests, data.billing, period),
    [orders, data, period],
  )
  const integer = new Intl.NumberFormat(lang).format
  const decimal = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format
  const money = new Intl.NumberFormat(lang, {
    style: 'currency',
    currency: 'JOD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format
  const duration = (minutes?: number) => {
    if (minutes == null) return '—'
    const value = Math.round(minutes)
    return t('durationHours', { hours: integer(Math.floor(value / 60)), minutes: integer(value % 60) })
  }
  const { maintenance } = report
  const health = (status: string) => report.contractHealth.filter((item) => item.expiry === status).length
  const rating =
    maintenance.averageRating == null
      ? '—'
      : t('ratingFraction', { rating: decimal(maintenance.averageRating) })
  const completion = report.requests.length
    ? new Intl.NumberFormat(lang, { style: 'percent', maximumFractionDigits: 1 }).format(
        report.closedRequests / report.requests.length,
      )
    : '—'
  const kpis = [
    {
      icon: WalletCards,
      title: t('reports.revenue'),
      value: money(report.paidTotal),
      tone: 'bronze',
      facts: [
        [t('reports.pending'), integer(report.pending.length)],
        [t('reports.testTransactions'), integer(report.simulated.length)],
      ],
    },
    {
      icon: ClipboardList,
      title: t('reports.contractHealth'),
      value: integer(report.contractHealth.length),
      tone: 'teal',
      facts: [
        [t('billing.active'), integer(health('active'))],
        [t('billing.expiring_soon'), integer(health('expiring_soon'))],
        [t('billing.expired'), integer(health('expired'))],
      ],
    },
    {
      icon: Wrench,
      title: t('reports.maintenance'),
      value: integer(maintenance.total),
      tone: 'bronze',
      facts: [
        [t('activeOrders'), integer(maintenance.active)],
        [t('reports.completedClosed'), integer(maintenance.completed)],
        [t('reports.resolution'), duration(maintenance.averageCompletion)],
        [t('averageRating'), rating],
        [
          t('averageAccept'),
          maintenance.averageAccept == null
            ? '—'
            : t('durationMinutes', { minutes: integer(Math.round(maintenance.averageAccept)) }),
        ],
      ],
    },
    {
      icon: NotebookPen,
      title: t('reports.requests'),
      value: integer(report.requests.length),
      tone: 'blue',
      facts: [
        [t('reports.open'), integer(report.openRequestCount)],
        [t('completed'), integer(report.closedRequests)],
        [t('reports.confidential'), integer(report.confidential)],
      ],
    },
    {
      icon: Users,
      title: t('reports.adoption'),
      value: integer(data.billing.residents.length),
      tone: 'teal',
      facts: [
        [t('reports.approvedStudents'), integer(data.billing.residents.length)],
        [t('reports.linkedGuardians'), integer(data.guardians)],
      ],
    },
  ]
  const statusRows = contractStates.map((status) => ({
    label: t('billing.' + status),
    tone: contractTones[status],
    count: report.contractHealth.filter((item) => item.status === status).length,
  }))
  return (
    <>
      <section className="executive-strip" aria-label={t('reports.metrics')}>
        {kpis.map(({ icon: Icon, title, value, tone, facts }) => (
          <article key={title} className="panel executive-kpi">
            <h2>
              <Icon size={18} data-tone={tone} />
              {title}
            </h2>
            <strong>
              <bdi>{value}</bdi>
            </strong>
            <dl>
              {facts.map(([label, text]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>
                    <bdi>{text}</bdi>
                  </dd>
                </div>
              ))}
            </dl>
          </article>
        ))}
      </section>
      <VolumeChart
        key={range}
        groups={report.trend}
        monthly={range === 'all'}
        series={[t('maintenance'), t('personalRequests.nav'), t('reports.renewals')]}
      />
      <div className="analytics-charts">
        <Bars
          title={t('reports.paymentMethods')}
          rows={[
            { label: t('billing.cash'), count: report.paidByMethod.cash, tone: 'bronze' },
            { label: t('billing.cliq'), count: report.paidByMethod.cliq, tone: 'teal' },
          ]}
          format={money}
          stacked
        />
        <Bars
          title={t('reports.payerSplit')}
          rows={(['student', 'guardian', 'other'] as const)
            .map((payer, index) => ({
              label: t('reports.payers.' + payer),
              tone: ['bronze', 'blue', 'amber'][index],
              count: report.payerSplit.find(([key]) => key === payer)?.[1] ?? 0,
            }))
            .filter((row, index) => index < 2 || row.count > 0)}
          format={integer}
          stacked
        />
      </div>
      <div className="analytics-charts">
        <Bars
          title={t('ordersByStatus')}
          rows={orderStatuses.map((status, index) => ({
            label: t('status.' + status),
            count: maintenance.statusCounts[status],
            tone: ['amber', 'teal', 'blue', 'green', 'muted'][index],
          }))}
          format={integer}
        />
        <Bars
          title={t('topCategories')}
          rows={maintenance.categories.map(([id, count]) => ({
            label: maintenanceCategories[id][lang],
            count,
            tone: 'bronze',
          }))}
          format={integer}
        />
        <Bars
          title={t('reports.floorHotspots')}
          rows={report.floors.map(([floor, count]) => ({
            label: floor ? t('reports.floorLabel', { floor }) : t('reports.unknownFloor'),
            count,
            tone: 'teal',
          }))}
          format={integer}
        />
        <Bars
          title={t('reports.requestCategories', { rate: completion })}
          rows={report.requestCategories.map(([category, count]) => ({
            label: t('personalRequests.categories.' + category),
            count,
            tone: category === 'roommate_conflict' ? 'rose' : 'blue',
          }))}
          format={integer}
        />
        <Bars title={t('reports.contractDistribution')} rows={statusRows} format={integer} stacked />
      </div>
      <AnalyticsInsights report={report} />
      <AnalyticsExports report={report} start={period.start} today={today} />
      <AuditTable rows={report.audit} />
    </>
  )
}

function AuditTable({ rows }: { rows: ReturnType<typeof executiveReport>['audit'] }) {
  const { t, i18n } = useTranslation()
  const { navigate } = usePortal()
  const lang = languageOf(i18n.language)
  const number = new Intl.NumberFormat(lang)
  const [query, setQuery] = useState('')
  const [action, setAction] = useState('')
  const [role, setRole] = useState('')
  const [page, setPage] = useState(0)
  const search = query.trim().toLocaleLowerCase(lang)
  const filtered = rows.filter(
    ({ event, order }) =>
      (!action || event.action === action) &&
      (!role || event.actorRole === role) &&
      (!search ||
        [
          event.actorName,
          event.note,
          order.id,
          order.room,
          order.dormId,
          ammanMinute(event.occurredAt),
          t('maintenanceEvent.' + event.action),
          event.actorRole && t('roles.' + event.actorRole),
        ].some((value) => value?.toLocaleLowerCase(lang).includes(search))),
  )
  const lastPage = Math.max(0, Math.ceil(filtered.length / pageSize) - 1)
  const current = Math.min(page, lastPage)
  const visible = filtered.slice(current * pageSize, (current + 1) * pageSize)
  const fields = [
    'auditTimestamp',
    'orderId',
    'maintenanceLocation',
    'dormId',
    'auditAction',
    'auditActor',
    'role',
    'auditNote',
  ]
  function exportCsv() {
    const header = [...fields, 'category', 'filterStatus', 'serviceRating', 'auditFeedback'].map((key) =>
      t(key),
    )
    const records = filtered.map(({ event, order }) => [
      ammanMinute(event.occurredAt),
      order.id,
      order.room ?? '',
      order.dormId ?? '',
      t('maintenanceEvent.' + event.action),
      event.actorName,
      event.actorRole ? t('roles.' + event.actorRole) : '',
      event.note ?? '',
      maintenanceCategories[order.category][lang],
      t('status.' + order.status),
      order.rating ?? '',
      order.feedback ?? '',
    ])
    downloadReportCsv('helen-house-maintenance-audit-' + todayAmman(), [header, ...records])
  }

  return (
    <section className="panel audit-panel">
      <div className="panel-heading">
        <div>
          <h2>{t('auditLog')}</h2>
          <small className="helper">{t('ammanTime')}</small>
        </div>
        <button className="primary" disabled={!filtered.length} onClick={exportCsv}>
          <Download size={16} />
          {t('exportCsv')}
        </button>
      </div>
      <div className="analytics-filters">
        <label>
          {t('auditSearch')}
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value)
              setPage(0)
            }}
          />
        </label>
        <label>
          {t('auditAction')}
          <select
            value={action}
            onChange={(e) => {
              setAction(e.target.value)
              setPage(0)
            }}
          >
            <option value="">{t('allOrders')}</option>
            {actions.map((value) => (
              <option key={value} value={value}>
                {t('maintenanceEvent.' + value)}
              </option>
            ))}
          </select>
        </label>
        <label>
          {t('role')}
          <select
            value={role}
            onChange={(e) => {
              setRole(e.target.value)
              setPage(0)
            }}
          >
            <option value="">{t('allOrders')}</option>
            {userRoles.map((value) => (
              <option key={value} value={value}>
                {t('roles.' + value)}
              </option>
            ))}
          </select>
        </label>
      </div>
      {visible.length ? (
        <>
          <div className="audit-scroll" tabIndex={0} role="region" aria-label={t('auditLog')}>
            <table className="audit-table">
              <thead>
                <tr>
                  {fields.map((key) => (
                    <th key={key} scope="col">
                      {t(key)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visible.map(({ order, event }) => (
                  <tr key={event.id}>
                    <td>
                      <time dir="ltr" dateTime={event.occurredAt}>
                        {ammanMinute(event.occurredAt)}
                      </time>
                    </td>
                    <td>
                      <button
                        className="text-btn audit-id"
                        dir="ltr"
                        onClick={() => navigate('maintenance/' + order.id)}
                      >
                        {order.id}
                      </button>
                    </td>
                    <td>
                      <bdi>{order.room ?? '—'}</bdi>
                    </td>
                    <td>
                      <bdi>{order.dormId ?? '—'}</bdi>
                    </td>
                    <td>{t('maintenanceEvent.' + event.action)}</td>
                    <td>
                      <bdi>{event.actorName}</bdi>
                    </td>
                    <td>{event.actorRole ? t('roles.' + event.actorRole) : '—'}</td>
                    <td dir="auto">{event.note ?? '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="audit-pagination">
            <button className="text-btn" disabled={current === 0} onClick={() => setPage(current - 1)}>
              {t('previousPage')}
            </button>
            <span>
              {t('auditPage', {
                page: number.format(current + 1),
                pages: number.format(lastPage + 1),
                total: number.format(filtered.length),
              })}
            </span>
            <button className="text-btn" disabled={current === lastPage} onClick={() => setPage(current + 1)}>
              {t('nextPage')}
            </button>
          </div>
        </>
      ) : (
        <p className="panel-message">{t(rows.length ? 'noMatchingAudit' : 'noEvents')}</p>
      )}
    </section>
  )
}
