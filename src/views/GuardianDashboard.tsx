import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { usePortal } from '../state'
import { readBilling, statusOf, todayAmman } from '../lib/contracts'
import { readRequests } from '../lib/residentRequests'

export function GuardianDashboard() {
  const { profile, orders, navigate } = usePortal()
  const { t } = useTranslation()
  const [summary, setSummary] = useState<{
    billing: Awaited<ReturnType<typeof readBilling>>
    requests: Awaited<ReturnType<typeof readRequests>>
  }>()
  const [failed, setFailed] = useState(false),
    [revision, setRevision] = useState(0)
  const links = profile.linkedResidents ?? []
  const ids = links.map((s) => s.id).join(',')
  useEffect(() => {
    let active = true
    setSummary(undefined)
    setFailed(false)
    Promise.all([readBilling(profile, []), readRequests(profile)])
      .then(([billing, requests]) => {
        if (active) setSummary({ billing, requests })
      })
      .catch(() => {
        if (active) setFailed(true)
      })
    return () => {
      active = false
    }
  }, [profile.id, ids, revision])
  const cutoff = Date.now() - 30 * 86400000
  return (
    <div className="billing-page">
      <div className="page-title">
        <h1>{t('guardian.overview')}</h1>
        <button className="text-btn" onClick={() => setRevision((n) => n + 1)}>
          {t('refreshStatus')}
        </button>
      </div>
      {failed && <p role="alert">{t('connectionError')}</p>}
      {!links.length && <p className="panel-message">{t('guardian.noLinks')}</p>}
      {links.map((s) => {
        const c = summary?.billing.contracts.find((r) => r.student_id === s.id)
        const pending = summary?.billing.payments.some(
          (p) => p.contract_id === c?.id && p.payment_status === 'pending_confirmation',
        )
        return (
          <section className="panel" key={s.id}>
            <div className="panel-heading">
              <h2>{s.name}</h2>
              <span className="pill">
                <bdi>{s.dormId}</bdi>
              </span>
            </div>
            <dl className="facts">
              <div>
                <dt>{t('room')}</dt>
                <dd>{s.room}</dd>
              </div>
              <div>
                <dt>{t('floor')}</dt>
                <dd>{s.floor}</dd>
              </div>
              <div>
                <dt>{t('guardian.contract')}</dt>
                <dd>
                  {c
                    ? t('billing.' + statusOf(c, !!pending, todayAmman()))
                    : summary
                      ? t('guardian.noContract')
                      : '—'}
                </dd>
              </div>
              <div>
                <dt>{t('billing.due')}</dt>
                <dd>
                  <bdi>{c?.next_payment_due_date ?? '—'}</bdi>
                </dd>
              </div>
              <div>
                <dt>{t('guardian.orders30')}</dt>
                <dd>
                  {orders.filter((o) => o.studentId === s.id && Date.parse(o.createdAt) >= cutoff).length}
                </dd>
              </div>
              <div>
                <dt>{t('guardian.requests30')}</dt>
                <dd>
                  {summary?.requests.filter(
                    (r) => r.student_id === s.id && Date.parse(r.created_at) >= cutoff,
                  ).length ?? '—'}
                </dd>
              </div>
            </dl>
          </section>
        )
      })}
      <div className="button-row guardian-shortcuts">
        {[
          ['contracts', 'billing.title'],
          ['maintenance', 'maintenance'],
          ['personal_requests', 'personalRequests.nav'],
        ].map(([route, key]) => (
          <button key={route} className="text-btn" onClick={() => navigate(route)}>
            {t(key)}
          </button>
        ))}
      </div>
    </div>
  )
}
