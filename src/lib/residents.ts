import type { AccountStatus, Relationship, UserProfile } from '../types/dorm'
import { billingStaff, readBilling } from './contracts'
import { readPages } from './readPages'
import { liveMode, supabase } from './supabase'

interface ResidentRecord {
  id: string
  full_name: string
  email: string
  unique_dorm_id: string | null
  room_number: string
  floor_number: number
  status: AccountStatus
  created_at: string
}

export interface GuardianLink {
  id: string
  student_id: string
  relationship: Relationship
  status: AccountStatus
  guardian: { full_name: string; email: string } | null
}

function requireStaff(actor: UserProfile) {
  if (actor.status !== 'approved' || !billingStaff.includes(actor.role)) throw new Error('Forbidden')
}

export async function readDirectory(actor: UserProfile, preview: UserProfile[]) {
  requireStaff(actor)
  if (!liveMode) {
    const { contracts } = await readBilling(actor, preview)
    return {
      students: preview.filter((person) => person.role === 'student'),
      contracts,
      linkedIds: new Set(
        preview
          .filter((person) => person.role === 'guardian' && person.status === 'approved')
          .flatMap((person) => person.linkedResidents?.map((link) => link.id) ?? []),
      ),
    }
  }

  const client = supabase!
  const [students, contracts, links] = await Promise.all([
    readPages<ResidentRecord>((start, end) =>
      client
        .from('profiles')
        .select('id,full_name,email,unique_dorm_id,room_number,floor_number,status,created_at')
        .eq('role', 'student')
        .order('id')
        .range(start, end)
        .returns<ResidentRecord[]>(),
    ),
    readPages<{ student_id: string; contract_end_date: string }>((start, end) =>
      client
        .from('student_contracts')
        .select('student_id,contract_end_date')
        .order('student_id')
        .range(start, end),
    ),
    readPages<{ student_id: string }>((start, end) =>
      client
        .from('guardian_student_links')
        .select('student_id')
        .eq('status', 'approved')
        .order('id')
        .range(start, end),
    ),
  ])
  return {
    students: students.map((row): UserProfile => ({
      id: row.id,
      role: 'student',
      name: row.full_name,
      email: row.email,
      dormId: row.unique_dorm_id ?? undefined,
      room: row.room_number,
      floor: String(row.floor_number),
      status: row.status,
      createdAt: row.created_at,
    })),
    contracts,
    linkedIds: new Set(links.map((link) => link.student_id)),
  }
}

export async function readResidentGuardians(actor: UserProfile, studentId: string, preview: UserProfile[]) {
  requireStaff(actor)
  if (!liveMode)
    return preview
      .filter((person) => person.role === 'guardian')
      .flatMap((person) =>
        (person.linkedResidents ?? [])
          .filter((link) => link.id === studentId)
          .map((link): GuardianLink => ({
            id: person.id,
            student_id: studentId,
            relationship: link.relationship,
            status: person.status,
            guardian: { full_name: person.name, email: person.email },
          })),
      )
  return readPages<GuardianLink>((start, end) =>
    supabase!
      .from('guardian_student_links')
      .select(
        'id,student_id,relationship,status,guardian:profiles!guardian_student_links_guardian_id_fkey(full_name,email)',
      )
      .eq('student_id', studentId)
      .order('created_at')
      .order('id')
      .range(start, end)
      .returns<GuardianLink[]>(),
  )
}
