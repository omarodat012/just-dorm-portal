import { Download } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { maintenanceCategories } from '../config/maintenanceCategories'
import { languageOf } from '../i18n'
import { downloadReportCsv, isSimulated, paidBy, type executiveReport } from '../lib/analytics'
import { ammanMinute } from '../lib/maintenance'

export function AnalyticsExports({
  report,
  start,
  today,
}: {
  report: ReturnType<typeof executiveReport>
  start?: string
  today: string
}) {
  const { t, i18n } = useTranslation()
  const language = languageOf(i18n.language)
  type Cell = string | number
  const date = (value: string | null | undefined) => (value ? ammanMinute(value) : '')
  function save(name: string, headers: string[], rows: Cell[][]) {
    downloadReportCsv('helen-house-' + name + '-' + (start ?? 'all') + '_' + today, [
      headers.map((key) => t(key)),
      ...rows,
    ])
  }
  function maintenance() {
    save(
      'maintenance-orders',
      [
        'orderId',
        'dormId',
        'room',
        'floor',
        'category',
        'filterStatus',
        'reports.created',
        'visitAmman',
        'serviceRating',
        'description',
        'auditFeedback',
      ],
      report.orders.map((order) => [
        order.id,
        order.dormId ?? '',
        order.room ?? '',
        order.floor ?? '',
        maintenanceCategories[order.category][language],
        t('status.' + order.status),
        date(order.createdAt),
        date(order.scheduledFor),
        order.rating ?? '',
        order.description,
        order.feedback ?? '',
      ]),
    )
  }
  function requests() {
    save(
      'personal-requests',
      [
        'reports.recordId',
        'dormId',
        'room',
        'floor',
        'category',
        'filterStatus',
        'reports.created',
        'reports.updated',
        'reports.confidential',
        'description',
        'personalRequests.staffResponse',
      ],
      report.requests.map((request) => [
        request.id,
        request.dorm_id_snapshot,
        request.room_number,
        request.floor,
        t('personalRequests.categories.' + request.category),
        t('personalRequests.status.' + request.status),
        date(request.created_at),
        date(request.updated_at),
        t('reports.' + request.privacy_level),
        request.description,
        request.staff_note ?? '',
      ]),
    )
  }
  function contracts() {
    const payments = report.payments
    const paymentContracts = new Set(payments.map((payment) => payment.contract_id))
    const contractsById = new Map(report.contractHealth.map((item) => [item.contract.id, item.contract]))
    const contractRows = report.contractHealth.filter(
      ({ contract }) => !start || contract.contract_end_date >= start || paymentContracts.has(contract.id),
    )
    save(
      'contracts-payments',
      [
        'reports.recordType',
        'reports.recordId',
        'reports.contractId',
        'dormId',
        'filterStatus',
        'billing.start',
        'billing.end',
        'billing.due',
        'billing.duration',
        'reports.amountJod',
        'billing.method',
        'reports.payer',
        'reports.created',
        'reports.confirmed',
        'reports.paymentMode',
        'billing.reference',
      ],
      [
        ...contractRows.map(({ contract, status }) => [
          t('reports.contractRecord'),
          contract.id,
          contract.id,
          contract.dorm_id_snapshot,
          t('billing.' + status),
          contract.contract_start_date,
          contract.contract_end_date,
          contract.next_payment_due_date,
          contract.duration_months,
          contract.amount_paid_jod,
          '',
          '',
          date(contract.created_at),
          '',
          '',
          '',
        ]),
        ...payments.map((payment) => [
          t('reports.paymentRecord'),
          payment.id,
          payment.contract_id,
          contractsById.get(payment.contract_id)?.dorm_id_snapshot ?? '',
          t('billing.' + payment.payment_status),
          '',
          '',
          '',
          payment.duration_months,
          payment.amount_jod,
          t('billing.' + payment.payment_method),
          payment.guardian_relationship
            ? t('guardian.paid', { relationship: t('guardian.' + payment.guardian_relationship) })
            : t('reports.payers.' + paidBy(payment)),
          date(payment.created_at),
          date(payment.confirmed_at),
          t(isSimulated(payment) ? 'billing.simulated' : 'reports.manual'),
          payment.reference_note ?? '',
        ]),
      ],
    )
  }
  return (
    <section className="panel report-exports">
      <div className="panel-heading">
        <h2>{t('reports.exports')}</h2>
        <Download size={18} />
      </div>
      <div className="report-export-actions">
        <button className="text-btn" onClick={maintenance}>
          <Download size={16} />
          {t('maintenance')}
        </button>
        <button className="text-btn" onClick={requests}>
          <Download size={16} />
          {t('personalRequests.nav')}
        </button>
        <button className="text-btn" onClick={contracts}>
          <Download size={16} />
          {t('billing.title')}
        </button>
      </div>
    </section>
  )
}
