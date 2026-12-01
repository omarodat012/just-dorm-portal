import { appConfig } from '../config/appConfig'
import type { MaintenanceAction, MaintenanceCommand, MaintenanceOrder, PortalNotification, UserProfile, UserRole } from '../types/dorm'

const amman = new Intl.DateTimeFormat('en-CA', {
  timeZone: appConfig.timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

export function ammanMinute(value: string | Date) {
  const parts = Object.fromEntries(amman.formatToParts(new Date(value)).map(({ type, value }) => [type, value]))
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`
}

export function ammanVisit(value: string) {
  const target = Date.parse(value + ':00Z')
  if (!Number.isFinite(target)) return null
  let instant = target
  for (let attempt = 0; attempt < 3; attempt++) {
    const local = Date.parse(ammanMinute(new Date(instant)).replace(' ', 'T') + ':00Z')
    if (target === local) return new Date(instant).toISOString()
    instant += target - local
  }
  return null
}

export function allowedAction(order: MaintenanceOrder, actor: UserProfile): MaintenanceCommand['kind'] | undefined {
  if (order.status === 'pending' && ['front_office', 'supervisor'].includes(actor.role)) return 'accept'
  if ((order.status === 'accepted' || order.status === 'scheduled') && actor.role === 'technician') return 'schedule'
  if (order.status === 'scheduled' && actor.role === 'student' && actor.id === order.studentId) return 'complete'
}

export function advanceDemo(order: MaintenanceOrder, action: MaintenanceCommand, actor: UserProfile, eventId: string, now: string) {
  if (allowedAction(order, actor) !== action.kind) return order
  let updated: MaintenanceOrder
  let event: MaintenanceAction
  let note: string | undefined
  if (action.kind === 'accept') {
    event = 'accepted'
    updated = { ...order, status: event, acceptedBy: actor.id, acceptedAt: now }
  } else if (action.kind === 'schedule') {
    event = order.status === 'scheduled' ? 'rescheduled' : 'scheduled'
    note = action.note
    const visit = ammanVisit(action.visit)
    if (!visit || visit <= now || (visit === order.scheduledFor && note === order.progressNote)) return order
    updated = { ...order, status: 'scheduled', scheduledFor: visit, progressNote: note }
  } else {
    event = 'completed'
    updated = { ...order, status: event, rating: action.rating, feedback: action.feedback }
  }
  return { ...updated, timeline: [...order.timeline, { id: eventId, action: event,
    status: updated.status, actorId: actor.id, actorName: actor.name, actorRole: actor.role, occurredAt: now, note }] }
}

export function demoNotifications(order: MaintenanceOrder): PortalNotification[] {
  const event = order.timeline.at(-1)!
  const staff: UserRole[] = ['front_office', 'supervisor', 'housekeeping', 'technician']
  let recipients: string[]
  let title: PortalNotification['title']
  let body: PortalNotification['body']
  if (event.action === 'submitted') {
    recipients = staff.map(role => 'preview-' + role)
    title = { en: 'New maintenance order', ar: 'طلب صيانة جديد' }
    body = { en: `Room ${order.room} submitted a maintenance order.`, ar: `تم إرسال طلب صيانة من الغرفة ${order.room}.` }
  } else if (event.action === 'accepted') {
    recipients = [order.studentId, ...staff.filter(role => role !== event.actorRole).map(role => 'preview-' + role)]
    title = { en: 'Order accepted', ar: 'تم استلام الطلب' }
    body = { en: `${event.actorName} accepted the maintenance order.`, ar: `استلم ${event.actorName} طلب الصيانة.` }
  } else if (event.action === 'scheduled' || event.action === 'rescheduled') {
    recipients = [order.studentId, ...staff.filter(role => role !== 'technician').map(role => 'preview-' + role)]
    title = event.action === 'scheduled' ? { en: 'Visit scheduled', ar: 'تم تحديد موعد الزيارة' } : { en: 'Visit rescheduled', ar: 'تم تغيير موعد الزيارة' }
    const visit = ammanMinute(order.scheduledFor!)
    body = { en: `Maintenance visit: ${visit} (Amman time).`, ar: `موعد الصيانة: ${visit} (بتوقيت عمّان).` }
  } else {
    recipients = staff.filter(role => role !== 'housekeeping').map(role => 'preview-' + role)
    title = { en: 'Order completed', ar: 'تم إكمال الطلب' }
    body = { en: 'The student confirmed completion and rated the service.', ar: 'أكدت الطالبة إكمال الصيانة وقيّمت الخدمة.' }
  }
  return recipients.map(userId => ({ id: event.id + userId, userId, orderId: order.id, title, body, isRead: false, createdAt: event.occurredAt }))
}

