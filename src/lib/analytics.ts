import type {
  IssueCategory,
  MaintenanceOrder,
  OrderStatus,
  OrderTimelineEvent,
  UserProfile,
} from '../types/dorm'
import { expiryOf, readBilling, statusOf, type BillingData, type Payment } from './contracts'
import { ammanMinute } from './maintenance'
import { readPages } from './readPages'
import { readRequests, type ResidentRequest } from './residentRequests'
import { liveMode, supabase } from './supabase'

export interface AuditRow {
  order: MaintenanceOrder
  event: OrderTimelineEvent
}

function average(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : undefined
}

export function maintenanceReport(orders: MaintenanceOrder[]) {
  const statusCounts: Record<OrderStatus, number> = {
    pending: 0,
    accepted: 0,
    scheduled: 0,
    completed: 0,
    closed: 0,
  }
  const categories = new Map<IssueCategory, number>()
  const audit: AuditRow[] = []
  const acceptMinutes: number[] = []
  const completionMinutes: number[] = []
  const ratingValues: number[] = []
  const ratings: Array<{ order: MaintenanceOrder; date: string }> = []

  for (const order of orders) {
    statusCounts[order.status]++
    categories.set(order.category, (categories.get(order.category) ?? 0) + 1)
    for (const event of order.timeline) audit.push({ order, event })

    const submitted = order.timeline.find((event) => event.action === 'submitted')
    const accepted = order.timeline.find((event) => event.action === 'accepted')
    const completed = order.timeline.find(
      (event) => event.action === 'completed' || event.action === 'work_completed',
    )
    if (submitted && accepted) addDuration(acceptMinutes, submitted.occurredAt, accepted.occurredAt)
    const resolved = order.timeline.find((event) => event.action === 'closed') ?? completed
    if (resolved)
      addDuration(completionMinutes, submitted?.occurredAt ?? order.createdAt, resolved.occurredAt)
    if (order.rating != null) {
      ratingValues.push(order.rating)
      ratings.push({ order, date: completed?.occurredAt ?? order.createdAt })
    }
  }

  const completed = statusCounts.completed + statusCounts.closed
  return {
    total: orders.length,
    active: orders.length - completed,
    completed,
    averageRating: average(ratingValues),
    averageAccept: average(acceptMinutes),
    averageCompletion: average(completionMinutes),
    statusCounts,
    categories: [...categories].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
    ratings: ratings.sort((a, b) => Date.parse(b.date) - Date.parse(a.date)),
    audit: audit.sort(
      (a, b) =>
        Date.parse(b.event.occurredAt) - Date.parse(a.event.occurredAt) ||
        b.event.occurredAt.localeCompare(a.event.occurredAt) ||
        b.event.id.localeCompare(a.event.id),
    ),
  }
}

function addDuration(values: number[], start: string, end: string) {
  const minutes = (Date.parse(end) - Date.parse(start)) / 60_000
  if (Number.isFinite(minutes) && minutes >= 0) values.push(minutes)
}

export function encodeReportCsv(rows: readonly (readonly (string | number)[])[]) {
  const cell = (value: string | number) => {
    const text = String(value)
    const formula = typeof value === 'string' && /^[\s\uFEFF]*[=+\-@\t\r\n]/u.test(text)
    return '"' + (formula ? "'" : '') + text.replaceAll('"', '""') + '"'
  }
  return '\uFEFF' + rows.map((row) => row.map(cell).join(',')).join('\r\n') + '\r\n'
}

export type ReportRange = 7 | 30 | 90 | 'all'
const dayMs = 86_400_000
const dayOf = (timestamp: string) => ammanMinute(timestamp).slice(0, 10)
const dayNumber = (date: string) => Date.parse(date) / dayMs
const dayString = (day: number) => new Date(day * dayMs).toISOString().slice(0, 10)

export function reportPeriod(range: ReportRange, today: string) {
  const start = range === 'all' ? undefined : dayString(dayNumber(today) - range + 1)
  return {
    start,
    today,
    includes(timestamp: string | null | undefined) {
      if (!timestamp) return false
      const date = dayOf(timestamp)
      return (!start || date >= start) && date <= today
    },
  }
}

export async function readExecutiveData(actor: UserProfile, preview: UserProfile[]) {
  if (actor.status !== 'approved' || (actor.role !== 'owner' && actor.role !== 'super_admin'))
    throw new Error('Forbidden')
  const links = liveMode
    ? readPages<{ guardian_id: string }>((start, end) =>
        supabase!
          .from('guardian_student_links')
          .select(
            'guardian_id,guardian:profiles!guardian_student_links_guardian_id_fkey!inner(id),student:profiles!guardian_student_links_student_id_fkey!inner(id)',
          )
          .eq('status', 'approved')
          .eq('guardian.role', 'guardian')
          .eq('guardian.status', 'approved')
          .eq('student.role', 'student')
          .eq('student.status', 'approved')
          .order('id')
          .range(start, end),
      )
    : preview
        .filter(
          (person) =>
            person.role === 'guardian' &&
            person.status === 'approved' &&
            person.linkedResidents?.some((link) =>
              preview.some(
                (resident) =>
                  resident.id === link.id && resident.role === 'student' && resident.status === 'approved',
              ),
            ),
        )
        .map((person) => ({ guardian_id: person.id }))
  const [billing, requests, guardians] = await Promise.all([
    readBilling(actor, preview),
    readRequests(actor),
    links,
  ])
  return { billing, requests, guardians: new Set(guardians.map((link) => link.guardian_id)).size }
}

export const isRevenue = (payment: Payment) =>
  payment.payment_status === 'completed' &&
  payment.gateway_provider === 'manual' &&
  (payment.payment_method === 'cash' || payment.payment_method === 'cliq')
export const isSimulated = (payment: Payment) => payment.gateway_provider === 'stripe_test_mode'
export const paidBy = (payment: Payment) =>
  payment.guardian_relationship
    ? 'guardian'
    : payment.paid_by_user_id && payment.paid_by_user_id !== payment.student_id
      ? 'other'
      : 'student'

export function countsBy<T, K extends string>(items: T[], key: (item: T) => K) {
  const counts = new Map<K, number>()
  for (const item of items) {
    const name = key(item)
    counts.set(name, (counts.get(name) ?? 0) + 1)
  }
  return [...counts].sort(([a, x], [b, y]) => y - x || a.localeCompare(b, undefined, { numeric: true }))
}

export function executiveReport(
  allOrders: MaintenanceOrder[],
  requests: ResidentRequest[],
  billing: BillingData,
  period: ReturnType<typeof reportPeriod>,
) {
  const orders = allOrders.filter((order) => period.includes(order.createdAt))
  const scopedRequests = requests.filter((request) => period.includes(request.created_at))
  const payments = billing.payments.filter(
    (payment) => period.includes(payment.created_at) || period.includes(payment.confirmed_at),
  )
  const revenue = payments.filter((payment) => isRevenue(payment) && period.includes(payment.confirmed_at))
  const simulated = payments.filter(
    (payment) =>
      isSimulated(payment) && payment.payment_status === 'completed' && period.includes(payment.confirmed_at),
  )
  const pending = billing.payments.filter((payment) => payment.payment_status === 'pending_confirmation')
  const pendingIds = new Set(pending.map((payment) => payment.contract_id))
  const contractsById = new Map(billing.contracts.map((contract) => [contract.id, contract]))
  const renewals = revenue.filter((payment) => {
    const contract = contractsById.get(payment.contract_id)
    // The creation RPC writes the initial contract and payment in the same transaction.
    return !contract?.created_at || Date.parse(contract.created_at) !== Date.parse(payment.created_at)
  })
  const contractHealth = billing.contracts.map((contract) => ({
    contract,
    expiry: expiryOf(contract.contract_end_date, period.today),
    status: statusOf(contract, pendingIds.has(contract.id), period.today),
  }))
  const openOrders = orders.filter((order) => order.status !== 'completed' && order.status !== 'closed')
  const openRequests = scopedRequests.filter(
    (request) => request.status === 'pending' || request.status === 'in_progress',
  )
  const maintenance = maintenanceReport(orders)
  const fullMaintenance = period.start ? maintenanceReport(allOrders) : maintenance
  return {
    orders,
    requests: scopedRequests,
    payments,
    revenue,
    simulated,
    pending,
    contractHealth,
    maintenance,
    audit: fullMaintenance.audit.filter((row) => period.includes(row.event.occurredAt)),
    ratings: fullMaintenance.ratings.filter((row) => period.includes(row.date)),
    paidTotal: sumJod(revenue),
    paidByMethod: {
      cash: sumJod(revenue.filter((payment) => payment.payment_method === 'cash')),
      cliq: sumJod(revenue.filter((payment) => payment.payment_method === 'cliq')),
    },
    payerSplit: countsBy(revenue, paidBy),
    floors: countsBy(orders, (order) => order.floor ?? ''),
    requestCategories: countsBy(scopedRequests, (request) => request.category),
    closedRequests: scopedRequests.filter((request) => request.status === 'completed').length,
    confidential: scopedRequests.filter((request) => request.privacy_level === 'confidential').length,
    oldestOrders: openOrders.sort((a, b) => Date.parse(a.createdAt) - Date.parse(b.createdAt)).slice(0, 3),
    oldestRequests: openRequests
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
      .slice(0, 3),
    openRequestCount: openRequests.length,
    expiring: contractHealth
      .filter((item) => item.expiry === 'expiring_soon')
      .sort((a, b) => a.contract.contract_end_date.localeCompare(b.contract.contract_end_date))
      .slice(0, 4),
    trend: volumeTrend(
      [
        orders.map((order) => order.createdAt),
        scopedRequests.map((request) => request.created_at),
        renewals.map((payment) => payment.confirmed_at!),
      ],
      period,
    ),
  }
}

function sumJod(payments: Payment[]) {
  return payments.reduce((total, payment) => total + Math.round(payment.amount_jod * 100), 0) / 100
}

function volumeTrend(series: string[][], period: ReturnType<typeof reportPeriod>) {
  const dates = series.map((values) => values.map(dayOf))
  if (dates.every((values) => values.length === 0)) return []
  const earliest = dates.reduce(
    (first, values) => values.reduce((min, date) => (date < min ? date : min), first),
    period.today,
  )
  const groups = new Map<string, { end: string; values: number[] }>()
  if (period.start) {
    const finish = dayNumber(period.today)
    // Daily resolution keeps the 7-day view readable. The 30- and 90-day views use weekly buckets.
    const step = finish - dayNumber(period.start) < 7 ? 1 : 7
    const first = dayNumber(period.start)
    for (let day = first; day <= finish; day += step) {
      groups.set(dayString(day), { end: dayString(Math.min(day + step - 1, finish)), values: [0, 0, 0] })
    }
    dates.forEach((items, index) =>
      items.forEach((date) => {
        groups.get(dayString(first + Math.floor((dayNumber(date) - first) / step) * step))!.values[index]++
      }),
    )
  } else {
    const last = period.today.slice(0, 7)
    for (
      const month = new Date(earliest.slice(0, 7) + '-01T00:00:00Z');
      month.toISOString().slice(0, 7) <= last;
      month.setUTCMonth(month.getUTCMonth() + 1)
    ) {
      const key = month.toISOString().slice(0, 7)
      const end = new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 0))
        .toISOString()
        .slice(0, 10)
      groups.set(key, { end: end < period.today ? end : period.today, values: [0, 0, 0] })
    }
    dates.forEach((items, index) =>
      items.forEach((date) => {
        groups.get(date.slice(0, 7))!.values[index]++
      }),
    )
  }
  return [...groups].map(([key, group]) => ({ start: key.length === 7 ? key + '-01' : key, ...group }))
}

export function downloadReportCsv(filename: string, rows: readonly (readonly (string | number)[])[]) {
  const url = URL.createObjectURL(new Blob([encodeReportCsv(rows)], { type: 'text/csv;charset=utf-8' }))
  const link = document.createElement('a')
  link.href = url
  link.download = filename + '.csv'
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
