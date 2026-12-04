import type { UserProfile, UserRole } from '../types/dorm'
import { supabase, liveMode } from './supabase'
import { readPages } from './readPages'

export const requestCategories = ['room_cleaning', 'linens_towels', 'cleaning_supplies', 'hygiene_supplies', 'roommate_conflict', 'other_admin'] as const
export const requestStatuses = ['pending', 'in_progress', 'completed', 'rejected'] as const
export const requestReviewers: readonly UserRole[] = ['supervisor', 'front_office', 'super_admin', 'owner']
export type RequestCategory = typeof requestCategories[number]
export type RequestStatus = typeof requestStatuses[number]

export interface ResidentRequest {
  id: string
  student_id: string
  dorm_id_snapshot: string
  room_number: string
  floor: number
  category: RequestCategory
  description: string
  privacy_level: 'standard' | 'confidential'
  status: RequestStatus
  assigned_to: string | null
  staff_note: string | null
  created_at: string
  updated_at: string
  completed_at: string | null
}

// Preview data lasts for this page session and follows the same role and ownership rules.
const demo: ResidentRequest[] = []

export async function readRequests(actor: UserProfile, studentId?: string): Promise<ResidentRequest[]> {
  if (actor.status !== 'approved' || !(actor.role === 'student' || actor.role==='guardian' || requestReviewers.includes(actor.role))) return []
  if (!liveMode) return demo.filter(r => {
    if (studentId && r.student_id !== studentId) return false
    if (actor.role === 'guardian') {
      return r.privacy_level === 'standard' && actor.linkedResidents?.some(s => s.id === r.student_id)
    }
    return actor.role !== 'student' || r.student_id === actor.id
  })
  return readPages<ResidentRequest>((start, end) => {
    let query = supabase!.from('resident_requests').select('*')
    const target = actor.role === 'student' ? actor.id : studentId
    if (target) query = query.eq('student_id', target)
    return query.order('created_at', { ascending: false }).order('id').range(start, end).returns<ResidentRequest[]>()
  })
}

export async function createRequest(actor: UserProfile, id: string, category: RequestCategory, description: string) {
  if (actor.status !== 'approved' || actor.role !== 'student') throw new Error('Forbidden')
  if (liveMode) {
    const { error } = await supabase!.from('resident_requests').insert({ id, category, description })
    if (!error) return
    if (error.code === '23505') {
      const existing = await supabase!.from('resident_requests').select('id').eq('student_id', actor.id).eq('id', id).maybeSingle()
      if (existing.data) return
    }
    throw error
  }
  if (demo.some(r => r.id === id)) return
  const now = new Date().toISOString()
  demo.unshift({ id, student_id: actor.id, dorm_id_snapshot: actor.dormId!, room_number: actor.room!, floor: Number(actor.floor),
    category, description, privacy_level: category === 'roommate_conflict' ? 'confidential' : 'standard',
    status: 'pending', assigned_to: null, staff_note: null, created_at: now, updated_at: now, completed_at: null })
}

export async function reviewRequest(actor: UserProfile, request: ResidentRequest, status: RequestStatus, note: string) {
  if (actor.status !== 'approved' || !requestReviewers.includes(actor.role)) throw new Error('Forbidden')
  if (status !== request.status && status === 'pending') {
    throw new Error('Invalid transition')
  }
  const staff_note = note.trim() || null
  if (liveMode) {
    const { error } = await supabase!.from('resident_requests').update({ status, staff_note })
      .eq('id', request.id).eq('updated_at', request.updated_at).select('id').single()
    if (error) throw error
  } else {
    const index = demo.indexOf(request)
    if (index < 0) throw new Error('Request changed')
    const now = new Date().toISOString()
    demo[index] = { ...request, status, staff_note, assigned_to: request.assigned_to ?? actor.id, updated_at: now,
      completed_at: status === 'completed' ? request.completed_at ?? now : null }
  }
}
