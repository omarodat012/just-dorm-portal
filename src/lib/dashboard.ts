import type { RoomChangeRequest, UserProfile } from '../types/dorm'
import { billingStaff } from './contracts'
import type { RequestCategory, RequestStatus, ResidentRequest } from './residentRequests'
import { liveMode, supabase } from './supabase'

export interface RequestActivity {
  id: string
  status: RequestStatus
  occurred_at: string
  request: {
    category: RequestCategory
    privacy_level: ResidentRequest['privacy_level']
    dorm_id_snapshot: string
  }
}

export async function recentRequestActivity(actor: UserProfile, requests: ResidentRequest[]) {
  if (actor.status !== 'approved' || !billingStaff.includes(actor.role)) return []
  if (!liveMode)
    return requests.map((request): RequestActivity => ({
      id: request.id,
      status: request.status,
      occurred_at: request.updated_at,
      request,
    }))
  const { data, error } = await supabase!
    .from('resident_request_timeline')
    .select('id,status,occurred_at,request:resident_requests!inner(category,privacy_level,dorm_id_snapshot)')
    .order('occurred_at', { ascending: false })
    .order('id')
    .limit(12)
    .returns<RequestActivity[]>()
  if (error) throw error
  return data
}

export async function countPendingApprovals(
  actor: UserProfile,
  people: UserProfile[],
  rooms: RoomChangeRequest[],
) {
  if (actor.status !== 'approved' || !billingStaff.includes(actor.role)) return 0
  const canReview = (person: UserProfile) =>
    person.role === 'guardian' ||
    (actor.role !== 'owner' && (actor.role === 'super_admin' || person.role === 'student'))
  if (!liveMode)
    return (
      people.filter((person) => person.status === 'pending' && canReview(person)).length +
      (actor.role === 'owner' ? 0 : rooms.filter((room) => room.status === 'pending').length)
    )

  const client = supabase!
  const options = { head: true, count: 'exact' } as const
  const guardians = client.from('guardian_student_links').select('id', options).eq('status', 'pending')
  const accounts = client.from('profiles').select('id', options).eq('status', 'pending')
  const roomChanges = client.from('room_change_requests').select('id', options).eq('status', 'pending')
  const queries = [guardians]
  if (actor.role !== 'owner') {
    queries.push(
      roomChanges,
      actor.role === 'super_admin' ? accounts.neq('role', 'guardian') : accounts.eq('role', 'student'),
    )
  }
  const results = await Promise.all(queries)
  return results.reduce((total, result) => {
    if (result.error) throw result.error
    return total + (result.count ?? 0)
  }, 0)
}
