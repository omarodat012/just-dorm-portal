import type { ComponentType } from 'react'
import type { LucideIcon } from 'lucide-react'
import type { maintenanceCategories } from '../config/maintenanceCategories'

export const userRoles = ['super_admin', 'owner', 'front_office', 'supervisor', 'housekeeping', 'technician', 'student','guardian'] as const
export const relationships = ['father','mother','brother','sister','other'] as const
export type Relationship = typeof relationships[number]
export interface LinkedResident {
  id: string; name: string; dormId: string; room: string; floor: string; relationship: Relationship
}
export type UserRole = typeof userRoles[number]
export type AccountStatus = 'pending' | 'approved' | 'rejected'
export type Language = 'ar' | 'en'
export const orderStatuses = ['pending', 'accepted', 'scheduled', 'completed', 'closed'] as const
export type OrderStatus = typeof orderStatuses[number]
export type IssueCategory = keyof typeof maintenanceCategories
export type MaintenanceAction = 'submitted' | 'accepted' | 'scheduled' | 'rescheduled' | 'completed' | 'work_completed' | 'closed'
export type StarRating = 1 | 2 | 3 | 4 | 5
export type MaintenanceCommand =
  | { kind: 'accept' }
  | { kind: 'schedule'; visit: string; note?: string }
  | { kind: 'complete'; rating: StarRating; feedback?: string }
  | { kind: 'finishWork' }
  | { kind: 'close' }

export interface UserProfile {
  linkedResidents?: LinkedResident[]
  requestedIdentifier?: string
  relationship?: Relationship
  id: string
  name: string
  role: UserRole
  status: AccountStatus
  email: string
  createdAt?: string
  phone?: string
  studentNumber?: string
  floor?: string
  room?: string
  dormId?: string
  permissions?: Record<string, unknown>
}

export interface OrderTimelineEvent {
  id: string
  status: OrderStatus
  actorId: string
  actorName: string
  actorRole?: UserRole
  action: MaintenanceAction
  occurredAt: string
  note?: string
}

export interface MaintenanceOrder {
  id: string
  submittedBy: string
  studentId?: string
  room?: string
  floor?: string
  dormId?: string
  category: IssueCategory
  description: string
  photo?: File | string
  status: OrderStatus
  createdAt: string
  acceptedBy?: string
  acceptedAt?: string
  scheduledFor?: string
  progressNote?: string
  rating?: StarRating
  feedback?: string
  timeline: OrderTimelineEvent[]
}

export interface PortalNotification {
  id: string
  userId: string
  orderId: string
  title: Record<Language, string>
  body: Record<Language, string>
  isRead: boolean
  createdAt: string
}

export interface RoomChangeRequest {
  id: string
  studentId: string
  currentDormId: string
  currentRoom: string
  requestedFloor: string
  requestedRoom: string
  requestedDormId: string
  reason: string
  status: AccountStatus
  createdAt: string
  reviewedBy?: string
  reviewedAt?: string
}

export interface DormServiceModule {
  id: string
  labelKey: string
  icon: LucideIcon
  group: 'workspace' | 'account'
  roles: readonly UserRole[]
  state: 'active' | 'planned'
  serviceCard?: boolean
  view?: ComponentType
}
