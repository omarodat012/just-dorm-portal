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

export function canSubmitOrder(role: UserRole) {
  return role === 'student' || role === 'supervisor'
}

export function allowedActions(order: MaintenanceOrder, actor: UserProfile): MaintenanceCommand['kind'][] {
  if (actor.status !== 'approved') return []
  const supervisorOrder = order.studentId === undefined
  if (order.status === 'pending') {
    const canAccept = supervisorOrder ? actor.role === 'technician' : ['front_office', 'supervisor'].includes(actor.role)
    return canAccept ? ['accept'] : []
  }
  if ((order.status === 'accepted' || order.status === 'scheduled') && actor.role === 'technician') {
    return supervisorOrder ? ['schedule', 'finishWork'] : ['schedule']
  }
  if (order.status === 'scheduled' && actor.role === 'student' && actor.id === order.studentId) return ['complete']
  if (order.status === 'completed' && supervisorOrder && actor.role === 'supervisor' && actor.id === order.submittedBy) return ['close']
  return []
}

export function advanceDemo(order: MaintenanceOrder, action: MaintenanceCommand, actor: UserProfile, eventId: string, now: string) {
  if (!allowedActions(order, actor).includes(action.kind)) return order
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
  } else if (action.kind === 'complete') {
    event = 'completed'
    updated = { ...order, status: event, rating: action.rating, feedback: action.feedback }
  } else if (action.kind === 'finishWork') {
    event = 'work_completed'
    updated = { ...order, status: 'completed' }
  } else {
    event = 'closed'
    updated = { ...order, status: 'closed' }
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
    body = order.studentId
      ? { en: `Room ${order.room} submitted a maintenance order.`, ar: `تم إرسال طلب صيانة من الغرفة ${order.room}.` }
      : { en: `A supervisor reported a maintenance issue at ${order.room} (floor ${order.floor}).`,
          ar: `أبلغت مشرفة السكن عن مشكلة صيانة في ${order.room} (الطابق ${order.floor}).` }
  } else if (event.action === 'accepted') {
    recipients = [order.submittedBy, ...staff.filter(role => role !== event.actorRole).map(role => 'preview-' + role)]
    title = { en: 'Order accepted', ar: 'تم استلام الطلب' }
    body = { en: `${event.actorName} accepted the maintenance order.`, ar: `استلم ${event.actorName} طلب الصيانة.` }
  } else if (event.action === 'scheduled' || event.action === 'rescheduled') {
    recipients = [order.submittedBy, ...staff.filter(role => role !== 'technician').map(role => 'preview-' + role)]
    title = event.action === 'scheduled' ? { en: 'Visit scheduled', ar: 'تم تحديد موعد الزيارة' } : { en: 'Visit rescheduled', ar: 'تم تغيير موعد الزيارة' }
    const visit = ammanMinute(order.scheduledFor!)
    body = { en: `Maintenance visit: ${visit} (Amman time).`, ar: `موعد الصيانة: ${visit} (بتوقيت عمّان).` }
  } else if (event.action === 'completed') {
    recipients = staff.filter(role => role !== 'housekeeping').map(role => 'preview-' + role)
    title = { en: 'Order completed', ar: 'تم إكمال الطلب' }
    body = { en: 'The student confirmed completion and rated the service.', ar: 'أكدت الطالبة إكمال الصيانة وقيّمت الخدمة.' }
  } else if (event.action === 'work_completed') {
    recipients = [order.submittedBy, ...staff.map(role => 'preview-' + role)]
    title = { en: 'Maintenance work completed', ar: 'تم إنجاز أعمال الصيانة' }
    body = { en: 'The technician completed the work. The submitting supervisor can now close the order.',
      ar: 'أنهى فني الصيانة العمل. يمكن للمشرفة التي أرسلت الطلب إغلاقه الآن.' }
  } else {
    recipients = staff.map(role => 'preview-' + role)
    title = { en: 'Order closed', ar: 'تم إغلاق الطلب' }
    body = { en: 'The supervisor closed the maintenance order.', ar: 'أغلقت مشرفة السكن طلب الصيانة.' }
  }
  return [...new Set(recipients)].filter(id => id !== event.actorId)
    .map(userId => ({ id: event.id + userId, userId, orderId: order.id, title, body, isRead: false, createdAt: event.occurredAt }))
}

