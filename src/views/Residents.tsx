import { useEffect, useState, type ReactNode } from 'react'
import { ContactRound, NotebookPen, RefreshCw, Users, WalletCards, Wrench } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Dialog } from '../components/UI'
import { maintenanceCategories } from '../config/maintenanceCategories'
import { languageOf } from '../i18n'
import { billingStaff, expiryOf, readBilling, statusOf, todayAmman, type BillingData } from '../lib/contracts'
import { ammanMinute } from '../lib/maintenance'
import { readRequests } from '../lib/residentRequests'
import { readDirectory, readResidentGuardians } from '../lib/residents'
import { previewProfile, usePortal } from '../state'
import type { UserProfile } from '../types/dorm'
import './workspaceOverview.css'

const tabs = [
  { id: 'profile', icon: ContactRound },
  { id: 'maintenance', icon: Wrench },
  { id: 'contracts', icon: WalletCards },
  { id: 'requests', icon: NotebookPen },
] as const
type Tab = (typeof tabs)[number]['id']

export function Residents() {
  const { profile } = usePortal()
  if (profile.status !== 'approved' || !billingStaff.includes(profile.role)) return null
  return <Directory key={profile.id + profile.role} />
}

function Directory() {
  const { t, i18n } = useTranslation()
  const { profile, registrations, changes } = usePortal()
  const [data, setData] = useState<Awaited<ReturnType<typeof readDirectory>>>()
  const [failed, setFailed] = useState(false)
  const [version, refresh] = useState(0)
  const [query, setQuery] = useState('')
  const [floor, setFloor] = useState('')
  const [contractFilter, setContractFilter] = useState('')
  const [selection, setSelection] = useState<{ student: UserProfile; tab: Tab }>()
  const language = languageOf(i18n.language)

  useEffect(() => {
    let current = true
    setFailed(false)
    const sample = previewProfile('student', language === 'ar')
    const lastRoom = changes
      .filter((change) => change.status === 'approved' && change.studentId === sample.id)
      .sort((a, b) => Date.parse(b.reviewedAt ?? b.createdAt) - Date.parse(a.reviewedAt ?? a.createdAt))[0]
    if (lastRoom)
      Object.assign(sample, {
        dormId: lastRoom.requestedDormId,
        floor: lastRoom.requestedFloor,
        room: lastRoom.requestedRoom,
      })
    readDirectory(profile, [sample, ...registrations])
      .then((result) => {
        if (current) setData(result)
      })
      .catch(() => {
        if (current) setFailed(true)
      })
    return () => {
      current = false
    }
  }, [profile.id, profile.role, language, version])

  const today = todayAmman()
  const endDates = new Map(
    data?.contracts.map((contract) => [contract.student_id, contract.contract_end_date]),
  )
  const floors = [
    ...new Set(data?.students.flatMap((student) => (student.floor ? [student.floor] : []))),
  ].sort((a, b) => Number(a) - Number(b))
  const search = query.trim().toLocaleLowerCase(language)
  const visible = data?.students
    .map((student) => {
      const end = endDates.get(student.id)
      return { student, status: end ? expiryOf(end, today) : 'noContract' }
    })
    .filter(
      ({ student, status }) =>
        (!floor || student.floor === floor) &&
        (!contractFilter || status === contractFilter) &&
        [student.name, student.dormId, student.room, student.email].some((value) =>
          value?.toLocaleLowerCase(language).includes(search),
        ),
    )
    .sort(
      (a, b) =>
        a.student.name.localeCompare(b.student.name, language) || a.student.id.localeCompare(b.student.id),
    )

  return (
    <div className="residents-page">
      <div className="page-title">
        <h1>{t('residents.title')}</h1>
        <button
          className="icon-btn"
          aria-label={t('residents.refresh')}
          onClick={() => refresh((n) => n + 1)}
        >
          <RefreshCw size={17} />
        </button>
      </div>
      <section className="panel residents-list">
        <div className="residents-filters">
          <label>
            {t('residents.search')}
            <input
              type="search"
              placeholder={t('residents.searchHint')}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <label>
            {t('floor')}
            <select value={floor} onChange={(event) => setFloor(event.target.value)}>
              <option value="">{t('residents.allFloors')}</option>
              {floors.map((item) => (
                <option key={item}>{item}</option>
              ))}
            </select>
          </label>
          <label>
            {t('guardian.contract')}
            <select value={contractFilter} onChange={(event) => setContractFilter(event.target.value)}>
              <option value="">{t('residents.allContracts')}</option>
              {['active', 'expiring_soon', 'expired', 'noContract'].map((status) => (
                <option key={status} value={status}>
                  {t(status === 'noContract' ? 'residents.noContract' : 'billing.' + status)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {failed && (
          <p className="panel-message" role="alert">
            {t('connectionError')}
          </p>
        )}
        {!failed && !visible && (
          <p className="panel-message" role="status">
            {t('loading')}
          </p>
        )}
        {visible?.length === 0 && <p className="panel-message">{t('residents.noMatches')}</p>}
        {visible?.map(({ student, status }) => (
          <article className="resident-entry" key={student.id}>
            <div className="resident-identity">
              <button
                className="text-btn resident-name"
                onClick={() => setSelection({ student, tab: 'profile' })}
              >
                <bdi>{student.name}</bdi>
              </button>
              <small>
                <bdi>{student.dormId ?? '—'}</bdi> · {t('roomWithNumber', { room: student.room ?? '—' })} ·{' '}
                {t('floor')} <bdi>{student.floor ?? '—'}</bdi>
              </small>
            </div>
            <div className="resident-badges">
              <ContractStatus status={status} />
              <span className={data?.linkedIds.has(student.id) ? 'pill' : 'helper'}>
                <Users size={15} />
                {t(data?.linkedIds.has(student.id) ? 'residents.guardianLinked' : 'residents.noGuardian')}
              </span>
            </div>
            <div className="resident-actions">
              {tabs.map(({ id, icon: Icon }) => (
                <button key={id} className="text-btn" onClick={() => setSelection({ student, tab: id })}>
                  <Icon size={16} />
                  {t(id === 'profile' ? 'residents.fullProfile' : 'residents.tabs.' + id)}
                </button>
              ))}
            </div>
          </article>
        ))}
      </section>
      {selection && (
        <ResidentDetail
          key={selection.student.id}
          student={selection.student}
          initialTab={selection.tab}
          close={() => setSelection(undefined)}
        />
      )}
    </div>
  )
}

function ContractStatus({ status }: { status: string }) {
  const { t } = useTranslation()
  return (
    <span className="pill billing-status" data-status={status}>
      {t(status === 'noContract' ? 'residents.noContract' : 'billing.' + status)}
    </span>
  )
}

function Facts({ entries }: { entries: Array<[string, ReactNode]> }) {
  const { t } = useTranslation()
  return (
    <dl className="facts resident-facts">
      {entries.map(([label, value]) => (
        <div key={label}>
          <dt>{t(label)}</dt>
          <dd>{value ?? '—'}</dd>
        </div>
      ))}
    </dl>
  )
}

function DateTime({ value }: { value?: string | null }) {
  return value ? (
    <time dir="ltr" dateTime={value}>
      {ammanMinute(value)}
    </time>
  ) : (
    <span>—</span>
  )
}

type Details = {
  guardians: Awaited<ReturnType<typeof readResidentGuardians>>
  billing: BillingData
  requests: Awaited<ReturnType<typeof readRequests>>
}

function ResidentDetail({
  student,
  initialTab,
  close,
}: {
  student: UserProfile
  initialTab: Tab
  close: () => void
}) {
  const { t, i18n } = useTranslation()
  const { profile, orders, ordersReady, registrations } = usePortal()
  const [tab, setTab] = useState(initialTab)
  const [details, setDetails] = useState<Details>()
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    let current = true
    Promise.all([
      readResidentGuardians(profile, student.id, registrations),
      readBilling(profile, [], student.id),
      readRequests(profile, student.id),
    ])
      .then(([guardians, billing, requests]) => {
        if (current) setDetails({ guardians, billing, requests })
      })
      .catch(() => {
        if (current) setFailed(true)
      })
    return () => {
      current = false
    }
  }, [profile.id, profile.role, student.id])

  const history = orders.filter((order) => order.studentId === student.id || order.submittedBy === student.id)
  const lang = languageOf(i18n.language)
  const date = (day: string) => (
    <time dateTime={day} dir="ltr">
      {day}
    </time>
  )
  const currency = new Intl.NumberFormat(i18n.language, {
    style: 'currency',
    currency: 'JOD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  const money = (amount: number) => <bdi>{currency.format(amount)}</bdi>
  const loading = (
    <p className="resident-feedback" role={failed ? 'alert' : 'status'}>
      {t(failed ? 'connectionError' : 'loading')}
    </p>
  )
  const contract = details?.billing.contracts[0]
  const payments = details?.billing.payments ?? []
  return (
    <Dialog title={student.name} close={close} className="resident-dialog">
      <nav className="segmented resident-tabs" aria-label={t('residents.profileSections')}>
        {tabs.map(({ id }) => (
          <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>
            {t('residents.tabs.' + id)}
          </button>
        ))}
      </nav>
      <div className="resident-tab">
        {tab === 'profile' && (
          <>
            <Facts
              entries={[
                ['fullName', <bdi>{student.name}</bdi>],
                ['email', <bdi>{student.email}</bdi>],
                ['dormId', student.dormId && <bdi>{student.dormId}</bdi>],
                ['room', student.room],
                ['floor', student.floor],
                [
                  'residents.accountStatus',
                  <span className="pill" data-status={student.status}>
                    {t('status.' + student.status)}
                  </span>,
                ],
                ['residents.joinDate', <DateTime value={student.createdAt} />],
              ]}
            />
            <h3>{t('residents.guardians')}</h3>
            {details ? (
              details.guardians.length ? (
                <ul className="resident-records">
                  {details.guardians.map((link) => (
                    <li key={link.id}>
                      <div className="resident-record-head">
                        <bdi>{link.guardian?.full_name ?? '—'}</bdi>
                        <span className="pill" data-status={link.status}>
                          {t('status.' + link.status)}
                        </span>
                      </div>
                      <p>
                        <bdi>{link.guardian?.email ?? '—'}</bdi> · {t('guardian.' + link.relationship)}
                      </p>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="resident-feedback">{t('residents.noGuardian')}</p>
              )
            ) : (
              loading
            )}
          </>
        )}
        {tab === 'maintenance' &&
          (history.length ? (
            <ul className="resident-records">
              {history.map((order) => (
                <li key={order.id}>
                  <div className="resident-record-head">
                    <strong>{maintenanceCategories[order.category][lang]}</strong>
                    <span className="pill" data-status={order.status}>
                      {t('status.' + order.status)}
                    </span>
                  </div>
                  <div className="resident-record-meta">
                    <DateTime value={order.createdAt} />
                    <span>
                      {order.rating ? t('ratingOutOf', { rating: order.rating }) : t('residents.unrated')}
                    </span>
                  </div>
                  <p className="resident-description" dir="auto">
                    {order.description}
                  </p>
                </li>
              ))}
            </ul>
          ) : (
            <p className="resident-feedback">{t(ordersReady ? 'noOrders' : 'loading')}</p>
          ))}
        {tab === 'contracts' &&
          (details ? (
            <>
              {contract ? (
                <Facts
                  entries={[
                    [
                      'billing.status',
                      <ContractStatus
                        status={statusOf(
                          contract,
                          payments.some(
                            (p) =>
                              p.contract_id === contract.id && p.payment_status === 'pending_confirmation',
                          ),
                          todayAmman(),
                        )}
                      />,
                    ],
                    ['billing.start', date(contract.contract_start_date)],
                    ['billing.end', date(contract.contract_end_date)],
                    ['billing.due', date(contract.next_payment_due_date)],
                    ['billing.amount', money(contract.amount_paid_jod)],
                    ['billing.duration', contract.duration_months.toLocaleString(i18n.language)],
                  ]}
                />
              ) : (
                <p className="resident-feedback">{t('residents.noContract')}</p>
              )}
              <h3>{t('residents.payments')}</h3>
              {payments.length ? (
                <ul className="resident-records">
                  {payments.map((payment) => (
                    <li key={payment.id}>
                      <div className="resident-record-head">
                        <strong>
                          {money(payment.amount_jod)} · {t('billing.' + payment.payment_method)}
                        </strong>
                        <ContractStatus status={payment.payment_status} />
                      </div>
                      <div className="resident-record-meta">
                        <DateTime value={payment.confirmed_at ?? payment.created_at} />
                        <span>
                          {payment.guardian_relationship
                            ? t('guardian.paid', {
                                relationship: t('guardian.' + payment.guardian_relationship),
                              })
                            : t(
                                payment.paid_by_user_id && payment.paid_by_user_id !== student.id
                                  ? 'residents.paidByOther'
                                  : 'residents.paidByStudent',
                              )}
                        </span>
                      </div>
                      {payment.gateway_provider === 'stripe_test_mode' && (
                        <small>{t('billing.simulated')}</small>
                      )}
                      {payment.reference_note && <p dir="auto">{payment.reference_note}</p>}
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="resident-feedback">{t('residents.noPayments')}</p>
              )}
            </>
          ) : (
            loading
          ))}
        {tab === 'requests' &&
          (details ? (
            details.requests.length ? (
              <ul className="resident-records">
                {details.requests.map((request) => (
                  <li key={request.id}>
                    <div className="resident-record-head">
                      <strong>{t('personalRequests.categories.' + request.category)}</strong>
                      <div className="resident-badges">
                        <span className="pill" data-status={request.status}>
                          {t('personalRequests.status.' + request.status)}
                        </span>
                        {request.privacy_level === 'confidential' && (
                          <span className="pill request-private">{t('personalRequests.confidential')}</span>
                        )}
                      </div>
                    </div>
                    <small>
                      {t('personalRequests.submitted')} <DateTime value={request.created_at} />
                    </small>
                    <p className="resident-description" dir="auto">
                      {request.description}
                    </p>
                    {request.staff_note && (
                      <p className="resident-note">
                        <b>{t('personalRequests.staffResponse')}</b> <bdi>{request.staff_note}</bdi>
                      </p>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="resident-feedback">{t('residents.noRequests')}</p>
            )
          ) : (
            loading
          ))}
      </div>
      <p className="resident-time-note">{t('residents.amman')}</p>
    </Dialog>
  )
}
