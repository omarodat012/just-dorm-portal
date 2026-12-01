import { Armchair, DoorClosed, Droplets, Ellipsis, Lightbulb, Snowflake, type LucideIcon } from 'lucide-react'
import { maintenanceCategoryLabels as labels } from '../../supabase/functions/_shared/maintenanceCategories'

export const maintenanceCategories = {
  plumbing: { ...labels.plumbing, icon: Droplets },
  electrical: { ...labels.electrical, icon: Lightbulb },
  climate: { ...labels.climate, icon: Snowflake },
  furniture: { ...labels.furniture, icon: Armchair },
  door_lock: { ...labels.door_lock, icon: DoorClosed },
  other: { ...labels.other, icon: Ellipsis },
} satisfies Record<keyof typeof labels, { en: string; ar: string; icon: LucideIcon }>

export const categoryIds = Object.keys(maintenanceCategories) as Array<keyof typeof maintenanceCategories>

