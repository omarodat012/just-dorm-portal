import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BadgeDollarSign, CalendarClock, ClipboardCheck, FileText, Plus, RefreshCw } from 'lucide-react'
import { previewProfile, usePortal } from '../state'
import { ammanMinute } from '../lib/maintenance'
import {
  billingStaff,
  contractStates,
  decidePayment,
  expiryOf,
  readBilling,
  statusOf,
  todayAmman,
  type BillingData,
  type Payment,
} from '../lib/contracts'
import { ManualContract, RenewContract } from './ContractForms'
import './contracts.css'

function Status({ value }: { value: string }) {
  const { t } = useTranslation()
  return (
    <span className="pill billing-status" data-status={value}>
      {t('billing.' + value)}
    </span>
  )
}

export function Contracts() {
  const { profile } = usePortal()
  if (profile.status !== 'approved' || (profile.role !== 'student' && profile.role!=='guardian' && !billingStaff.includes(profile.role)))
    return null
  return <BillingWorkspace key={profile.id + profile.role + (profile.linkedResidents??[]).map(r=>r.id).join(',')} />
}

function BillingWorkspace() {
  const { t, i18n } = useTranslation()
  const { profile, registrations } = usePortal()
  const staff = billingStaff.includes(profile.role)
  const [data, setData] = useState<BillingData>()
  const [version, setVersion] = useState(0)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState('')
  const [modal, setModal] = useState<'manual' | 'renew'>()
  const [selected, setSelected] = useState('')
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState('')
  const refresh = () => setVersion((n) => n + 1)
  useEffect(() => {
    let current = true
    setError('')
    const residents = [previewProfile('student', i18n.language === 'ar'), ...registrations]
    readBilling(profile, residents)
      .then((result) => {
        if (current) setData(result)
      })
      .catch(() => {
        if (current) setError('connectionError')
      })
    return () => {
      current = false
    }
  }, [version, profile.id, profile.role, i18n.language])
  const today = todayAmman()
  const formatter = new Intl.NumberFormat(i18n.language === 'ar' ? 'ar-JO' : 'en-JO', {
    style: 'currency',
    currency: 'JOD',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })
  const money = (amount: number) => formatter.format(amount)
  const date = (day: string) =>
    new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeZone: 'UTC' }).format(
      new Date(day + 'T00:00:00Z'),
    )
  const pending = data?.payments.filter((p) => p.payment_status === 'pending_confirmation') ?? []
  const pendingIds = new Set(pending.map((p) => p.contract_id))
  const latestReceipt = new Map<string, Payment>()
  for (const payment of data?.payments ?? []) {
    if (payment.payment_status !== 'completed' || !payment.confirmed_at) continue
    const last = latestReceipt.get(payment.contract_id)
    if (!last?.confirmed_at || payment.confirmed_at > last.confirmed_at)
      latestReceipt.set(payment.contract_id, payment)
  }
  function testReceipt(contractId: string) {
    return latestReceipt.get(contractId)?.gateway_provider === 'stripe_test_mode' ? (
      <small className="billing-test-label">{t('billing.simulated')}</small>
    ) : null
  }
  const guardian = profile.role === 'guardian'
  const linkedId = selected || profile.linkedResidents?.[0]?.id
  const own = guardian ? data?.contracts.find(c=>c.student_id===linkedId) : data?.contracts[0]
  const history = (data?.payments??[]).filter(p=>!guardian || p.student_id===linkedId)
  const visible = data?.contracts.filter((c) => {
    const name = data.residents.find((r) => r.id === c.student_id)?.full_name ?? c.student?.full_name
    return (
      (!filter || statusOf(c, pendingIds.has(c.id), today) === filter) &&
      [name, c.dorm_id_snapshot, c.room_number].some((value) =>
        value?.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()),
      )
    )
  })
  const closed = () => setModal(undefined)
  function saved() {
    closed()
    refresh()
  }
  async function decide(p: Payment, status: 'completed' | 'rejected') {
    if (busy) return
    setBusy(p.id)
    setError('')
    try {
      await decidePayment(profile, p.id, status)
      refresh()
    } catch {
      setError('actionError')
    } finally {
      setBusy('')
    }
  }
  function paymentRow(p: Payment, queue = false) {
    const contract = data?.contracts.find((c) => c.id === p.contract_id)
    return (
      <article className="billing-payment" key={p.id}>
        <div className="billing-line">
          <strong>{money(p.amount_jod)}</strong>
          <Status value={p.payment_status} />
        </div>
        {p.guardian_relationship && <span className="pill">{t('guardian.paid',{relationship:t('guardian.'+p.guardian_relationship)})}</span>}
        {queue && (
          <strong>
            {data?.residents.find((r) => r.id === p.student_id)?.full_name ?? contract?.student?.full_name} ·{' '}
            <bdi>{contract?.dorm_id_snapshot}</bdi>
          </strong>
        )}
        <p>
          {t('billing.' + p.payment_method)} · {t('billing.duration')} <bdi>{p.duration_months}</bdi>
        </p>
        {p.gateway_provider === 'stripe_test_mode' && (
          <p className="helper">
            {t('billing.test')} · <bdi>{p.gateway_transaction_id}</bdi>
          </p>
        )}
        {p.reference_note && <p dir="auto">{p.reference_note}</p>}
        <small>
          {t('billing.submitted')} <time dir="ltr">{ammanMinute(p.created_at)}</time>
        </small>
        {p.confirmed_at && (
          <small>
            {t('billing.processed')} <time dir="ltr">{ammanMinute(p.confirmed_at)}</time>
          </small>
        )}
        {queue && (
          <div className="button-row">
            <button className="primary" disabled={!!busy} onClick={() => void decide(p, 'completed')}>
              {t('approve')}
            </button>
            <button className="text-btn" disabled={!!busy} onClick={() => void decide(p, 'rejected')}>
              {t('reject')}
            </button>
          </div>
        )}
      </article>
    )
  }
  const facts = ['paid', 'last', 'duration', 'end', 'due']
  const kpis = data
    ? [
        {
          key: 'activeCount',
          value: data.contracts.filter((c) => c.contract_start_date <= today && c.contract_end_date >= today)
            .length,
          Icon: FileText,
        },
        {
          key: 'soonCount',
          value: data.contracts.filter((c) => expiryOf(c.contract_end_date, today) === 'expiring_soon')
            .length,
          Icon: CalendarClock,
        },
        { key: 'queue', value: pending.length, Icon: ClipboardCheck },
        {
          key: 'total',
          value: money(
            data.payments.reduce(
              (sum, p) =>
                sum +
                (p.payment_status === 'completed' && p.gateway_provider === 'manual'
                  ? Math.round(p.amount_jod * 100)
                  : 0),
              0,
            ) / 100,
          ),
          Icon: BadgeDollarSign,
        },
      ]
    : []
  return (
    <div className="billing-page">
      <div className="page-title">
        <h1>{t('billing.title')}</h1>
        <button className="icon-btn" aria-label={t('billing.refresh')} onClick={refresh}>
          <RefreshCw size={17} />
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {t(error)}
        </p>
      )}
      {!data && !error && <p role="status">{t('loading')}</p>}
      {data &&
        (staff ? (
          <>
            <div className="analytics-kpis">
              {kpis.map(({ key, value, Icon }) => (
                <div key={key} className="stat-card">
                  <span className="icon-tile green">
                    <Icon size={20} />
                  </span>
                  <div>
                    <span className="stat-label">{t('billing.' + key)}</span>
                    <strong className="stat-value">{value}</strong>
                  </div>
                </div>
              ))}
            </div>
            <section className="panel">
              <div className="panel-heading">
                <h2>{t('billing.contracts')}</h2>
                <button
                  className="primary"
                  disabled={!data.residents.length}
                  onClick={() => {
                    setSelected('')
                    setModal('manual')
                  }}
                >
                  <Plus size={16} />
                  {t('billing.manage')}
                </button>
              </div>
              <div className="billing-filters">
                <label>
                  {t('billing.search')}
                  <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} />
                </label>
                <label>
                  {t('filterStatus')}
                  <select value={filter} onChange={(e) => setFilter(e.target.value)}>
                    <option value="">{t('allOrders')}</option>
                    {contractStates.map((s) => (
                      <option key={s} value={s}>
                        {t('billing.' + s)}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              {!data.residents.length && <p className="panel-message">{t('billing.noResidents')}</p>}
              {visible?.length ? (
                <div className="audit-scroll" tabIndex={0} role="region" aria-label={t('billing.contracts')}>
                  <table className="audit-table">
                    <thead>
                      <tr>
                        {['student', 'id', 'room', 'paid', 'last', 'duration', 'due', 'status', 'manage'].map(
                          (k) => (
                            <th scope="col" key={k}>
                              {t('billing.' + k)}
                            </th>
                          ),
                        )}
                      </tr>
                    </thead>
                    <tbody>
                      {visible.map((c) => (
                        <tr key={c.id}>
                          <td>
                            {data.residents.find((r) => r.id === c.student_id)?.full_name ??
                              c.student?.full_name}
                          </td>
                          <td>
                            <bdi>{c.dorm_id_snapshot}</bdi>
                          </td>
                          <td>{c.room_number}</td>
                          <td>
                            {money(c.amount_paid_jod)}
                            {testReceipt(c.id)}
                          </td>
                          <td>
                            <bdi>{c.last_payment_date ? ammanMinute(c.last_payment_date) : '—'}</bdi>
                          </td>
                          <td>{c.duration_months}</td>
                          <td>{date(c.next_payment_due_date)}</td>
                          <td>
                            <Status value={statusOf(c, pendingIds.has(c.id), today)} />
                          </td>
                          <td>
                            <button
                              className="text-btn"
                              disabled={!data.residents.some((r) => r.id === c.student_id)}
                              onClick={() => {
                                setSelected(c.student_id)
                                setModal('manual')
                              }}
                            >
                              {t('billing.extend')}
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <p className="panel-message">{t('billing.noMatches')}</p>
              )}
            </section>
            <section className="panel">
              <div className="panel-heading">
                <h2>{t('billing.queue')}</h2>
              </div>
              {pending.length ? (
                pending.map((p) => paymentRow(p, true))
              ) : (
                <p className="panel-message">{t('billing.noPending')}</p>
              )}
            </section>
          </>
        ) : (
          <>
            <section className="panel">
              <div className="panel-heading">
                <h2>{t(guardian?'guardian.contract':'billing.mine')}</h2>
                {guardian && <label>{t('roles.student')}<select value={linkedId??''} onChange={e=>setSelected(e.target.value)}>{profile.linkedResidents?.map(s=><option key={s.id} value={s.id}>{s.name} · {s.dormId}</option>)}</select></label>}
                {own && <Status value={statusOf(own, pendingIds.has(own.id), today)} />}
              </div>
              {own ? (
                <>
                  <dl className="facts">
                    {[
                      money(own.amount_paid_jod),
                      own.last_payment_date ? ammanMinute(own.last_payment_date) : '—',
                      own.duration_months,
                      date(own.contract_end_date),
                      date(own.next_payment_due_date),
                    ].map((v, i) => (
                      <div key={facts[i]}>
                        <dt>{t('billing.' + facts[i])}</dt>
                        <dd>
                          <bdi>{v}</bdi>
                          {i === 0 && testReceipt(own.id)}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <div className="billing-renew">
                    <button
                      className="primary"
                      disabled={pendingIds.has(own.id)}
                      onClick={() => setModal('renew')}
                    >
                      {t('billing.renew')}
                    </button>
                    {pendingIds.has(own.id) && <small>{t('billing.awaiting')}</small>}
                  </div>
                </>
              ) : (
                <p className="panel-message">{t(guardian ? 'guardian.noContract' : 'billing.noContract')}</p>
              )}
            </section>
            <section className="panel">
              <div className="panel-heading">
                <h2>{t('billing.history')}</h2>
              </div>
              {history.length ? (
                history.map((p) => paymentRow(p))
              ) : (
                <p className="panel-message">{t('billing.noHistory')}</p>
              )}
            </section>
          </>
        ))}
      {data && staff && modal === 'manual' && (
        <ManualContract data={data} initial={selected} saved={saved} close={closed} />
      )}
      {own && !staff && modal === 'renew' && (
        <RenewContract contract={own} saved={saved} close={closed} money={money} />
      )}
    </div>
  )
}
