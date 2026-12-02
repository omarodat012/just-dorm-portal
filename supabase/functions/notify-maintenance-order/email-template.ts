import { maintenanceCategoryLabels as categories } from '../_shared/maintenanceCategories.ts'
import {
  buildEmailLayout, displayEmailValue, formatAmmanMinute, portalEmailLink, type EmailLanguage,
} from '../_shared/emailLayout.ts'

export interface MailOrder {
  id: string
  room_number: string | null
  floor_number: number | null
  unique_dorm_id: string | null
  category: string
  description: string
  created_at: string
  photo_url: string | null
}

const copy = {
  ar: {
    heading: 'تفاصيل الطلب', student: 'اسم الطالبة', supervisor: 'اسم المشرفة', dormId: 'معرّف السكن',
    room: 'الغرفة', location: 'الموقع', floor: 'الطابق', category: 'فئة الصيانة', time: 'وقت الإرسال (عمّان)',
    orderId: 'معرّف الطلب', description: 'وصف المشكلة', cta: 'فتح الطلب في البوابة',
    photo: 'صورة مرفقة. سجّل الدخول إلى البوابة لعرضها.',
    accept: 'يرجى من فريق المكتب الأمامي أو مشرف السكن الضغط على «استلام الطلب» في البوابة.',
    technicianAccept: 'يرجى من فني الصيانة الضغط على «استلام الطلب» في البوابة.',
  },
  en: {
    heading: 'Order details', student: 'Student name', supervisor: 'Supervisor name', dormId: 'Dorm ID',
    room: 'Room', location: 'Location', floor: 'Floor', category: 'Maintenance category', time: 'Submitted (Amman time)',
    orderId: 'Order ID', description: 'Issue description', cta: 'Open Order in Portal',
    photo: 'Photo attached. Sign in to the portal to view it.',
    accept: 'Front Office or the Supervisor should click “Accept” in the portal.',
    technicianAccept: 'The Maintenance Technician should click “Accept” in the portal.',
  },
}

export function renderOrder(order: MailOrder, name: string, portal: URL, supervisorOrder = false) {
  const category = Object.hasOwn(categories, order.category)
    ? categories[order.category as keyof typeof categories] : categories.other
  const timestamp = formatAmmanMinute(order.created_at)
  const maintenanceLink = portalEmailLink(portal, 'maintenance')
  const orderLink = portalEmailLink(portal, 'maintenance/' + order.id)
  const roomAndFloor = `${displayEmailValue(order.room_number)} / ${displayEmailValue(order.floor_number)}`

  function section(lang: EmailLanguage) {
    const c = copy[lang]
    return {
      heading: c.heading,
      details: [
        { label: supervisorOrder ? c.supervisor : c.student, value: name, direction: 'auto' },
        ...(!supervisorOrder ? [{ label: c.dormId, value: order.unique_dorm_id, direction: 'ltr' as const }] : []),
        { label: (supervisorOrder ? c.location : c.room) + ' / ' + c.floor,
          value: roomAndFloor, direction: supervisorOrder ? 'auto' : 'ltr' },
        { label: c.category, value: category[lang] },
        { label: c.time, value: timestamp, direction: 'ltr' },
      ] as const,
      reference: { label: c.orderId, href: orderLink, id: order.id },
      callout: { title: c.description, text: order.description },
      note: order.photo_url ? c.photo : undefined,
      cta: { label: c.cta, href: maintenanceLink },
      footer: supervisorOrder ? c.technicianAccept : c.accept,
    }
  }

  return buildEmailLayout(
    { en: 'New Maintenance Order', ar: 'طلب صيانة جديد' },
    { ar: section('ar'), en: section('en') },
  )
}
