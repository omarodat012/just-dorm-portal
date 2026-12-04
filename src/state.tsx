import { createContext, useContext } from 'react'
import type { AccountStatus, MaintenanceCommand, MaintenanceOrder, RoomChangeRequest, UserProfile, UserRole } from './types/dorm'

export const previewNames: Record<UserRole, [string, string]> = {
  guardian: ['Ahmad Khalil', 'أحمد خليل'],
  student: ['Sara Ahmad', 'سارة أحمد'],
  super_admin: ['Omar Ali', 'عمر علي'],
  owner: ['Lina Haddad', 'لينا حداد'],
  front_office: ['Noor Khalil', 'نور خليل'],
  supervisor: ['Maha Hassan', 'مها حسن'],
  housekeeping: ['Hala Saleh', 'هالة صالح'],
  technician: ['Ahmad Sami', 'أحمد سامي'],
}

export function previewProfile(role: UserRole, arabic: boolean): UserProfile {
  return {
    id: 'preview-' + role, role, status: 'approved', createdAt: '2025-09-14T09:00:00+03:00',
    name: previewNames[role][arabic ? 1 : 0],
    email: role === 'student' ? 'sara@example.com' : role + '@example.com',
    ...(role === 'guardian' && {linkedResidents:[{id:'preview-student', name:previewNames.student[arabic?1:0], dormId:'Sara-204', room:'204',floor:'2',relationship:'father' as const}]}),
    ...(role === 'student' ? { studentNumber: '202401204', room: '204', floor: '2', dormId: 'Sara-204' } : {}),
  }
}

interface PortalState {
  profile: UserProfile
  registrations: UserProfile[]
  orders: MaintenanceOrder[]
  ordersReady: boolean
  changes: RoomChangeRequest[]
  reviewAccount: (id: string, decision: ReviewDecision) => Promise<void>
  reviewGuardian: (linkId: string, decision: ReviewDecision, student?: UserProfile) => Promise<void>
  reviewRoom: (id: string, decision: ReviewDecision) => Promise<void>
  updateStaff: (id: string, role: UserRole, permissions?: Record<string, unknown>) => Promise<void>
  requestRoom: (request: RoomChangeRequest) => Promise<void>
  submitOrder: (order: MaintenanceOrder) => Promise<void>
  transitionOrder: (order: MaintenanceOrder, command: MaintenanceCommand) => Promise<void>
  orderId?: string
  navigate: (page: string) => void
  newOrder: () => void
}

export type ReviewDecision = Exclude<AccountStatus, 'pending'>

export const PortalContext = createContext<PortalState | null>(null)
export function usePortal() {
  const state = useContext(PortalContext)
  if (!state) throw new Error('Portal provider required')
  return state
}
