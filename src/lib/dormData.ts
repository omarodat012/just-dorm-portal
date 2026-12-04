import type { AccountStatus, MaintenanceCommand, MaintenanceOrder, OrderTimelineEvent, PortalNotification, RoomChangeRequest, UserProfile, UserRole } from '../types/dorm'
import { supabase } from './supabase'

type Result<T> = { data: T | null; error: unknown }
function unwrap<T>({ data, error }: Result<T>) {
  if (error) throw error
  return data as T
}
const client = () => supabase!
type DbProfile = {
  id: string; full_name: string; role: UserRole; status: AccountStatus; email: string
  phone: string | null; university_id: string | null; floor_number: number | null
  room_number: string | null; unique_dorm_id: string | null; permissions: UserProfile['permissions']
}
function profile(row: DbProfile): UserProfile {
  return { id: row.id, name: row.full_name, role: row.role, email: row.email, status: row.status,
    phone: row.phone ?? undefined, studentNumber: row.university_id ?? undefined,
    floor: row.floor_number == null ? undefined : String(row.floor_number), room: row.room_number ?? undefined,
    dormId: row.unique_dorm_id ?? undefined, permissions: row.permissions }
}
export class ProfileReadError extends Error {
  constructor(readonly status: number) {
    super('Unable to read the dorm profile')
  }
  get retryable() {
    return this.status === 0 || this.status === 408 || this.status === 429 || this.status >= 500
  }
}
export async function readProfile(id: string) {
  const result = await client().from('profiles').select('*').eq('id', id).single<DbProfile>()
  if (result.error) throw new ProfileReadError(result.status)
  const actor = profile(result.data)
  if (actor.role === 'guardian' && actor.status === 'approved') {
    const linked = await client().rpc('guardian_residents')
    if (linked.error) throw linked.error
    actor.linkedResidents = linked.data
  }
  return actor
}
export async function readData(actor: UserProfile) {
  const reviewer = ['super_admin', 'supervisor', 'front_office'].includes(actor.role)
  const [people, rooms, orders, notifications, unread] = await Promise.all([
    reviewer ? client().from('profiles').select('*').order('created_at').returns<DbProfile[]>() : [],
    reviewer || actor.role === 'student' ? client().from('room_change_requests').select('*').order('created_at', { ascending: false }) : [],
    readOrders(),
    client().from('notifications').select('*').eq('user_id', actor.id).order('created_at', { ascending: false }).order('id').limit(50),
    client().from('notifications').select('id', { count: 'exact', head: true }).eq('user_id', actor.id).eq('is_read', false),
  ])
  if (unread.error) throw unread.error
  return {
    people: (Array.isArray(people) ? people : unwrap(people)).map(profile),
    rooms: (Array.isArray(rooms) ? rooms : unwrap(rooms)).map((r): RoomChangeRequest => ({
      id: r.id, studentId: r.student_id, currentDormId: r.current_unique_id, currentRoom: r.current_room,
      requestedFloor: String(r.requested_floor), requestedRoom: r.requested_room, requestedDormId: r.requested_unique_id,
      reason: r.reason, status: r.status, createdAt: r.created_at, reviewedBy: r.reviewed_by, reviewedAt: r.reviewed_at,
    })),
    notifications: unwrap(notifications).map((n): PortalNotification => ({
      id: n.id, userId: n.user_id, orderId: n.order_id, isRead: n.is_read, createdAt: n.created_at,
      title: { en: n.title_en, ar: n.title_ar }, body: { en: n.body_en, ar: n.body_ar },
    })),
    unread: unread.count ?? 0,
    orders,
  }
}

type DbEvent = {
  id: string; actor_id: string; actor_name: string; actor_role?: UserRole; action: OrderTimelineEvent['action'];
  status: MaintenanceOrder['status']; occurred_at: string; note?: string
}
async function readOrders() {
  const orders: MaintenanceOrder[] = []
  const limit = 250
  for (let offset = 0; ; offset += limit) {
    const rows = unwrap(await client().from('maintenance_orders').select('*, order_timeline(*)')
      .order('created_at', { ascending: false }).order('id').range(offset, offset + limit - 1))
    orders.push(...rows.map((o): MaintenanceOrder => ({
      id: o.id, submittedBy: o.submitted_by ?? o.student_id, studentId: o.student_id ?? undefined,
      room: o.room_number ?? undefined, floor: o.floor_number == null ? undefined : String(o.floor_number),
      dormId: o.unique_dorm_id, category: o.category, description: o.description, photo: o.photo_url ?? undefined,
      status: o.status, createdAt: o.created_at, scheduledFor: o.scheduled_for, progressNote: o.progress_note,
      acceptedBy: o.accepted_by, acceptedAt: o.accepted_at,
      rating: o.rating, feedback: o.feedback,
      timeline: (o.order_timeline as DbEvent[]).map(e => ({
        id: e.id, actorId: e.actor_id, actorName: e.actor_name, status: e.status, occurredAt: e.occurred_at, note: e.note,
        actorRole: e.actor_role, action: e.action,
      })).sort((a, b) => a.occurredAt.localeCompare(b.occurredAt) || a.id.localeCompare(b.id)),
    })))
    if (rows.length < limit) return orders
  }
}
export async function rpc(name: string, args: Record<string, unknown>) {
  unwrap(await client().rpc(name, args))
}
export async function submitOrder(order: MaintenanceOrder) {
  const bucket = client().storage.from('maintenance-photos')
  let path: string | undefined
  if (order.photo instanceof File) {
    path = order.submittedBy + '/' + order.id
    const uploaded = await bucket.upload(path, order.photo)
    if (uploaded.error && !(await bucket.exists(path)).data) throw uploaded.error
  }
  try {
    const args = { new_order_id: order.id, issue_category: order.category,
      issue_description: order.description, attachment_path: path ?? null }
    if (order.studentId) await rpc('submit_maintenance_order', args)
    else await rpc('submit_supervisor_maintenance_order', {
      ...args, issue_floor: Number(order.floor), issue_location: order.room,
    })
  } catch (error) {
    if (path) await bucket.remove([path]).catch(() => undefined)
    throw error
  }
}
export function transitionOrder(id: string, command: MaintenanceCommand) {
  if (command.kind === 'accept') return rpc('accept_maintenance_order', { order_id: id })
  if (command.kind === 'schedule') return rpc('schedule_maintenance_order', {
    order_id: id, visit_local: command.visit, technician_note: command.note ?? null,
  })
  if (command.kind === 'finishWork') return rpc('finish_supervisor_maintenance_order', { order_id: id })
  if (command.kind === 'close') return rpc('close_supervisor_maintenance_order', { order_id: id })
  return rpc('complete_maintenance_order', { order_id: id, stars: command.rating, student_feedback: command.feedback ?? null })
}
export async function readNotifications(userId: string, id?: string) {
  const update = client().from('notifications').update({ is_read: true }).eq('user_id', userId).eq('is_read', false)
  unwrap(await (id ? update.eq('id', id) : update))
}
export async function photoLink(path: string) {
  return unwrap(await client().storage.from('maintenance-photos').createSignedUrl(path, 60)).signedUrl
}
export function actionError(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === '23505' ? 'conflictError' : 'actionError'
}

