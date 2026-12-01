import { Wrench, BadgeCheck, ShieldCheck, ChartNoAxesCombined, ContactRound, WashingMachine, CalendarDays } from 'lucide-react'
import type { DormServiceModule, UserRole } from '../types/dorm'
import { userRoles } from '../types/dorm'
import { Maintenance, Profile, Approvals, Permissions, Analytics } from '../views/Modules'

export const servicesRegistry: DormServiceModule[] = [
  { id: 'maintenance', labelKey: 'maintenance', icon: Wrench, roles: userRoles, group: 'workspace', state: 'active', serviceCard: true, view: Maintenance },
  { id: 'approvals', labelKey: 'approvals', icon: BadgeCheck, roles: ['super_admin', 'supervisor', 'front_office'], group: 'workspace', state: 'active', view: Approvals },
  { id: 'users_permissions', labelKey: 'permissions', icon: ShieldCheck, roles: ['super_admin'], group: 'workspace', state: 'active', view: Permissions },
  { id: 'analytics', labelKey: 'analytics', icon: ChartNoAxesCombined, roles: ['owner', 'super_admin'], group: 'workspace', state: 'active', view: Analytics },
  { id: 'profile', labelKey: 'profile', icon: ContactRound, roles: userRoles, group: 'account', state: 'active', view: Profile },
  { id: 'laundry', labelKey: 'laundry', icon: WashingMachine, roles: userRoles, group: 'workspace', state: 'planned', serviceCard: true },
  { id: 'facilities', labelKey: 'facilities', icon: CalendarDays, roles: userRoles, group: 'workspace', state: 'planned', serviceCard: true },
]

export function modulesFor(role: UserRole, state: DormServiceModule['state'] = 'active') {
  return servicesRegistry.filter(module => module.state === state && module.roles.includes(role))
}
