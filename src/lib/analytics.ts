import type { IssueCategory, MaintenanceOrder, OrderStatus, OrderTimelineEvent } from '../types/dorm'

export const analyticsStatuses: OrderStatus[] = ['pending', 'accepted', 'scheduled', 'completed']

export interface AuditRow { order: MaintenanceOrder; event: OrderTimelineEvent }

function average(values: number[]) {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : undefined
}

export function maintenanceReport(orders: MaintenanceOrder[]) {
  const statusCounts: Record<OrderStatus, number> = { pending: 0, accepted: 0, scheduled: 0, completed: 0 }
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

    const submitted = order.timeline.find(event => event.action === 'submitted')
    const accepted = order.timeline.find(event => event.action === 'accepted')
    const completed = order.timeline.find(event => event.action === 'completed')
    if (submitted && accepted) addDuration(acceptMinutes, submitted.occurredAt, accepted.occurredAt)
    if (submitted && completed) addDuration(completionMinutes, submitted.occurredAt, completed.occurredAt)
    if (order.rating != null) {
      ratingValues.push(order.rating)
      ratings.push({ order, date: completed?.occurredAt ?? order.createdAt })
    }
  }

  return {
    total: orders.length, active: orders.length - statusCounts.completed, completed: statusCounts.completed,
    averageRating: average(ratingValues), averageAccept: average(acceptMinutes), averageCompletion: average(completionMinutes),
    statusCounts, categories: [...categories].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])),
    ratings: ratings.sort((a, b) => Date.parse(b.date) - Date.parse(a.date)),
    audit: audit.sort((a, b) => Date.parse(b.event.occurredAt) - Date.parse(a.event.occurredAt)
      || b.event.occurredAt.localeCompare(a.event.occurredAt) || b.event.id.localeCompare(a.event.id)),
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
  return '\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n') + '\r\n'
}

