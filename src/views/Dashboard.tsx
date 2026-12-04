import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
  CalendarDays,
  CheckCheck,
  ChevronRight,
  ClipboardList,
  Clock3,
  DoorOpen,
  GraduationCap,
  NotebookPen,
  RefreshCw,
  ShieldCheck,
  WalletCards,
  Wrench,
} from 'lucide-react'
import { modulesFor } from '../config/servicesRegistry'
import { appConfig } from '../config/appConfig'
import { usePortal } from '../state'
import { EmptyOrders } from '../components/UI'
import { OrderRows } from './Modules'
import { billingStaff, expiryOf, readBilling, statusOf, todayAmman, type Payment } from '../lib/contracts'
import { countPendingApprovals, recentRequestActivity, type RequestActivity } from '../lib/dashboard'
import { readRequests, type ResidentRequest } from '../lib/residentRequests'
import { ammanMinute } from '../lib/maintenance'
import { maintenanceCategories } from '../config/maintenanceCategories'
import { languageOf } from '../i18n'
import type { MaintenanceOrder } from '../types/dorm'
import './workspaceOverview.css'

type Summary = {
  billing: Awaited<ReturnType<typeof readBilling>>
  requests: ResidentRequest[]
  requestActivity: RequestActivity[]
  approvals: number
}

export function Dashboard() {
  const { profile } = usePortal()
  const fullOverview = profile.role === 'student' || billingStaff.includes(profile.role)
  return (
    <>
      <Welcome />
      {fullOverview ? <ServiceOverview key={profile.id + profile.role} /> : <MaintenanceOverview />}
    </>
  )
}

function Welcome() {
  const { t, i18n } = useTranslation()
  const { profile } = usePortal()
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const timer = window.setInterval(() => setNow(new Date()), 30_000)
    return () => window.clearInterval(timer)
  }, [])
  const student = profile.role === 'student'
  return (
    <section className="welcome">
      <div className="hero-grid" aria-hidden="true">
        <div className="hero-emblem">
          <img src={appConfig.logo} alt="" />
        </div>
      </div>
      <div className="welcome-copy">
        <span className="hero-tag">
          <GraduationCap size={15} />
          {t(student ? 'residentWorkspace' : 'staffWorkspace')}
        </span>
        <h1>{t('welcome', { name: profile.name.split(' ')[0] })}</h1>
        <p>{t(student ? 'welcomeStudent' : 'welcomeStaff')}</p>
        <div className="hero-meta">
          <span>
            <CalendarDays />
            {new Intl.DateTimeFormat(i18n.language, {
              weekday: 'short',
              month: 'short',
              day: 'numeric',
              hour: '2-digit',
              minute: '2-digit',
              timeZone: appConfig.timeZone,
            }).format(now)}
          </span>
          <i />
          {student ? (
            <span>
              <DoorOpen />
              {t('roomWithNumber', { room: profile.room })} · {t('floorShort')} {profile.floor}
            </span>
          ) : (
            <span>
              <ShieldCheck />
              {t('roles.' + profile.role)}
            </span>
          )}
        </div>
      </div>
    </section>
  )
}

function ServiceOverview() {
  const { t, i18n } = useTranslation()
  const { profile, orders, ordersReady, registrations, changes, navigate } = usePortal()
  const staff = billingStaff.includes(profile.role)
  const [summary, setSummary] = useState<Summary>()
  const [failed, setFailed] = useState(false)
  const [version, refresh] = useState(0)
  useEffect(() => {
    let current = true
    setFailed(false)
    async function load() {
      const [billing, requests, approvals] = await Promise.all([
        readBilling(profile, [], staff ? undefined : profile.id, false),
        readRequests(profile),
        staff ? countPendingApprovals(profile, registrations, changes) : 0,
      ])
      const requestActivity = staff ? await recentRequestActivity(profile, requests) : []
      if (current) setSummary({ billing, requests, requestActivity, approvals })
    }
    load().catch(() => {
      if (current) setFailed(true)
    })
    return () => {
      current = false
    }
  }, [profile.id, profile.role, version])

  const today = todayAmman()
  const currentContract = summary?.billing.contracts[0]
  const pendingContracts = new Set(
    summary?.billing.payments
      .filter((p) => p.payment_status === 'pending_confirmation')
      .map((p) => p.contract_id),
  )
  const openOrders = orders.filter(
    (order) =>
      (staff || order.studentId === profile.id) &&
      (['pending', 'accepted', 'scheduled'].includes(order.status) ||
        (order.status === 'completed' && !order.studentId)),
  )
  const showCount = (value?: number) => value?.toLocaleString(i18n.language) ?? '—'
  const contractLabel = currentContract
    ? t('billing.' + statusOf(currentContract, pendingContracts.has(currentContract.id), today))
    : summary
      ? t('residents.noContract')
      : '—'
  const expiringOrPending = summary?.billing.contracts.filter(
    (contract) =>
      pendingContracts.has(contract.id) || expiryOf(contract.contract_end_date, today) === 'expiring_soon',
  ).length
  const cards = [
    {
      id: 'maintenance',
      icon: Wrench,
      color: 'green',
      label: 'overviewServices.activeMaintenance',
      value: showCount(ordersReady ? openOrders.length : undefined),
    },
    {
      id: 'personal_requests',
      icon: NotebookPen,
      color: 'blue',
      label: 'overviewServices.openRequests',
      value: showCount(
        summary?.requests.filter(
          (request) => request.status === 'pending' || request.status === 'in_progress',
        ).length,
      ),
    },
    {
      id: 'contracts',
      icon: WalletCards,
      color: 'completed',
      label: staff ? 'overviewServices.contractAttention' : 'billing.mine',
      value: staff ? showCount(expiringOrPending) : contractLabel,
      detail: staff ? undefined : currentContract?.next_payment_due_date,
    },
    ...(staff
      ? [
          {
            id: 'approvals',
            icon: ShieldCheck,
            color: 'amber',
            label: 'overviewServices.pendingApprovals',
            value: showCount(summary?.approvals),
          },
        ]
      : []),
  ]
  const shortcuts = modulesFor(profile.role).filter(
    (module) => module.serviceCard || module.id === 'residents',
  )
  return (
    <>
      <section className="overview">
        <div className="overview-heading">
          <h2>{t('overviewServices.title')}</h2>
          <button
            className="icon-btn"
            aria-label={t('residents.refresh')}
            onClick={() => refresh((n) => n + 1)}
          >
            <RefreshCw size={17} />
          </button>
        </div>
        {failed && (
          <p className="overview-error" role="alert">
            {t('connectionError')}
          </p>
        )}
        <div className="stats-grid service-overview">
          {cards.map(({ id, icon: Icon, color, label, value, detail }) => (
            <button className="stat-card overview-card" key={id} onClick={() => navigate(id)}>
              <span className={'icon-tile ' + color}>
                <Icon size={20} />
              </span>
              <span>
                <span className="stat-label">{t(label)}</span>
                <strong className="overview-value">{value}</strong>
                {detail && (
                  <small>
                    {t('billing.due')}{' '}
                    <time dateTime={detail} dir="ltr">
                      {detail}
                    </time>
                  </small>
                )}
              </span>
            </button>
          ))}
        </div>
      </section>
      <section className="overview">
        <h2>{t('quickActions')}</h2>
        <div className="service-grid overview-shortcuts">
          {shortcuts.map((module) => (
            <button key={module.id} className="service-card" onClick={() => navigate(module.id)}>
              <span className="icon-tile neutral">
                <module.icon size={19} />
              </span>
              <b>{t(module.labelKey)}</b>
              <ChevronRight className="chev" size={17} />
            </button>
          ))}
        </div>
      </section>
      {staff && (
        <RecentActivity orders={orders} ordersReady={ordersReady} summary={summary} failed={failed} />
      )}
    </>
  )
}

function RecentActivity({
  orders,
  ordersReady,
  summary,
  failed,
}: {
  orders: MaintenanceOrder[]
  ordersReady: boolean
  summary?: Summary
  failed: boolean
}) {
  const { t, i18n } = useTranslation()
  const { navigate } = usePortal()
  const lang = languageOf(i18n.language)
  const labels = {
    maintenance: 'maintenance',
    personal_requests: 'personalRequests.nav',
    contracts: 'billing.title',
  }
  const currencies = new Intl.NumberFormat(i18n.language, {
    style: 'currency',
    currency: 'JOD',
    maximumFractionDigits: 2,
    minimumFractionDigits: 2,
  })
  const contractDormIds = new Map(summary?.billing.contracts.map(contract => [contract.id, contract.dorm_id_snapshot]))
  function paymentEvents(payment: Payment) {
    const base = {
      service: 'contracts' as const,
      route: 'contracts',
      detail: [contractDormIds.get(payment.contract_id), t('billing.' + payment.payment_method), currencies.format(payment.amount_jod)]
        .filter(Boolean).join(' · '),
    }
    const received = {
      ...base,
      id: payment.id,
      at: payment.created_at,
      title: t('overviewServices.paymentRecorded'),
    }
    if (!payment.confirmed_at || payment.confirmed_at === payment.created_at) {
      return [{ ...received, title: t('billing.' + payment.payment_status) }]
    }
    return [
      received,
      {
        ...base,
        id: payment.id + '-confirmed',
        at: payment.confirmed_at,
        title: t('billing.' + payment.payment_status),
      },
    ]
  }
  const events = [
    ...orders.flatMap((order) =>
      order.timeline.map((event) => ({
        id: event.id,
        service: 'maintenance' as const,
        route: 'maintenance/' + order.id,
        at: event.occurredAt,
        title: maintenanceCategories[order.category][lang] + ' · ' + t('maintenanceEvent.' + event.action),
        detail: order.dormId ?? order.room ?? '',
      })),
    ),
    ...(summary?.requestActivity ?? []).map((event) => ({
      id: event.id,
      service: 'personal_requests' as const,
      route: 'personal_requests',
      at: event.occurred_at,
      title:
        t('personalRequests.categories.' + event.request.category) +
        ' · ' +
        t('personalRequests.status.' + event.status),
      detail: event.request.dorm_id_snapshot,
      confidential: event.request.privacy_level === 'confidential',
    })),
    ...(summary?.billing.payments ?? []).flatMap(paymentEvents),
  ]
    .sort((a, b) => Date.parse(b.at) - Date.parse(a.at) || a.id.localeCompare(b.id))
    .slice(0, 12)

  return (
    <section className="panel overview-feed">
      <div className="panel-heading">
        <h2>{t('overviewServices.recent')}</h2>
        <small>{t('residents.amman')}</small>
      </div>
      {events.length ? (
        <ol>
          {events.map((event) => (
            <li key={event.service + event.id}>
              <button onClick={() => navigate(event.route)} className="overview-event">
                <span className="pill activity-service" data-service={event.service}>
                  {t(labels[event.service])}
                </span>
                <span className="overview-event-body">
                  <b>{event.title}</b>
                  <small>
                    <bdi>{event.detail}</bdi>
                    {'confidential' in event && event.confidential && (
                      <> · {t('personalRequests.confidential')}</>
                    )}
                  </small>
                </span>
                <time dir="ltr" dateTime={event.at}>
                  {ammanMinute(event.at)}
                </time>
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="panel-message">
          {t(
            !ordersReady || (!summary && !failed)
              ? 'loading'
              : failed
                ? 'connectionError'
                : 'overviewServices.noActivity',
          )}
        </p>
      )}
    </section>
  )
}

function MaintenanceOverview() {
  const { t, i18n } = useTranslation()
  const { orders, navigate } = usePortal()
  const stats = [
    { label: 'totalOrders', value: orders.length, icon: ClipboardList, color: 'green' },
    {
      label: 'inProgress',
      value: orders.filter((order) => order.status === 'accepted' || order.status === 'scheduled').length,
      icon: Clock3,
      color: 'amber',
    },
    {
      label: 'completed',
      value: orders.filter((order) => order.status === 'completed' || order.status === 'closed').length,
      icon: CheckCheck,
      color: 'completed',
    },
  ]
  return (
    <>
      <section className="overview">
        <h2>{t('overview')}</h2>
        <div className="stats-grid">
          {stats.map(({ label, value, icon: Icon, color }) => (
            <div key={label} className="stat-card">
              <span className={'icon-tile ' + color}>
                <Icon size={21} />
              </span>
              <div>
                <div className="stat-value">{value.toLocaleString(i18n.language)}</div>
                <span className="stat-label">{t(label)}</span>
              </div>
            </div>
          ))}
        </div>
      </section>
      <section className="panel overview-feed">
        <div className="panel-heading">
          <h2>{t('recentOrders')}</h2>
          <button className="text-btn" onClick={() => navigate('maintenance')}>
            {t('viewAll')}
          </button>
        </div>
        {orders.length ? <OrderRows orders={orders.slice(0, 3)} /> : <EmptyOrders />}
      </section>
    </>
  )
}
