import { Star } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { maintenanceCategories } from '../config/maintenanceCategories'
import { languageOf } from '../i18n'
import type { executiveReport } from '../lib/analytics'
import { ammanMinute } from '../lib/maintenance'
import { usePortal } from '../state'

export function AnalyticsInsights({ report }: { report: ReturnType<typeof executiveReport> }) {
  const { t, i18n } = useTranslation()
  const { navigate } = usePortal()
  const lang = languageOf(i18n.language)
  const count = new Intl.NumberFormat(lang).format
  const hottestFloor = report.floors.find(([floor]) => floor)
  const topCategory = report.maintenance.categories[0]
  const allClear =
    !hottestFloor &&
    !topCategory &&
    !report.expiring.length &&
    !report.oldestOrders.length &&
    !report.oldestRequests.length

  return (
    <div className="analytics-charts">
      <section className="panel">
        <div className="panel-heading">
          <h2>{t('reports.attention')}</h2>
        </div>
        {allClear ? (
          <p className="panel-message">{t('reports.noAttention')}</p>
        ) : (
          <div className="report-attention">
            {(hottestFloor || topCategory) && (
              <div>
                <h3>{t('reports.hotspots')}</h3>
                <ul>
                  {hottestFloor && (
                    <li>
                      {t('reports.floorLabel', { floor: hottestFloor[0] })} · {count(hottestFloor[1])}
                    </li>
                  )}
                  {topCategory && (
                    <li>
                      {maintenanceCategories[topCategory[0]][lang]} · {count(topCategory[1])}
                    </li>
                  )}
                </ul>
              </div>
            )}
            {report.oldestOrders.length > 0 && (
              <div>
                <h3>{t('reports.oldestOrders')}</h3>
                <ul>
                  {report.oldestOrders.map((order) => (
                    <li key={order.id}>
                      <button className="text-btn" onClick={() => navigate('maintenance/' + order.id)}>
                        {maintenanceCategories[order.category][lang]} ·{' '}
                        <bdi>{order.dormId ?? order.room ?? '—'}</bdi>
                      </button>
                      <time dateTime={order.createdAt} dir="ltr">
                        {ammanMinute(order.createdAt)}
                      </time>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {report.oldestRequests.length > 0 && (
              <div>
                <h3>{t('reports.oldestRequests')}</h3>
                <ul>
                  {report.oldestRequests.map((request) => (
                    <li key={request.id}>
                      <span>
                        {t('personalRequests.categories.' + request.category)} ·{' '}
                        <bdi>{request.dorm_id_snapshot}</bdi>
                      </span>
                      <time dateTime={request.created_at} dir="ltr">
                        {ammanMinute(request.created_at)}
                      </time>
                    </li>
                  ))}
                </ul>
                <button className="text-btn" onClick={() => navigate('personal_requests')}>
                  {t('personalRequests.nav')}
                </button>
              </div>
            )}
            {report.expiring.length > 0 && (
              <div>
                <h3>{t('reports.expiringFirst')}</h3>
                <ul>
                  {report.expiring.map(({ contract }) => (
                    <li key={contract.id}>
                      <span>
                        {contract.student?.full_name} <bdi>{contract.dorm_id_snapshot}</bdi>
                      </span>
                      <time dateTime={contract.contract_end_date} dir="ltr">
                        {contract.contract_end_date}
                      </time>
                    </li>
                  ))}
                </ul>
                <button className="text-btn" onClick={() => navigate('contracts')}>
                  {t('billing.title')}
                </button>
              </div>
            )}
          </div>
        )}
      </section>

      <section className="panel">
        <div className="panel-heading">
          <h2>{t('recentRatings')}</h2>
          <Star size={18} />
        </div>
        {report.ratings.length ? (
          <ul className="ratings-feed">
            {report.ratings.slice(0, 6).map(({ order, date }) => (
              <li key={order.id}>
                <div className="rating-row">
                  <button className="text-btn" onClick={() => navigate('maintenance/' + order.id)}>
                    {maintenanceCategories[order.category][lang]} ·{' '}
                    <bdi>{order.dormId ?? order.room ?? '—'}</bdi>
                  </button>
                  <span className="rating-stars" aria-label={t('ratingOutOf', { rating: order.rating })}>
                    {'★'.repeat(order.rating!)}
                    {'☆'.repeat(5 - order.rating!)}
                  </span>
                </div>
                {order.feedback && <p dir="auto">{order.feedback}</p>}
                <time dateTime={date} dir="ltr">
                  {ammanMinute(date)}
                </time>
              </li>
            ))}
          </ul>
        ) : (
          <p className="panel-message">{t('noRatings')}</p>
        )}
      </section>
    </div>
  )
}
