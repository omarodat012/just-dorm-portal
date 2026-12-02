import { buildEmailLayout, formatAmmanMinute, portalEmailLink } from './emailLayout.ts'

interface NamedRecipient {
  name: string
  portal: URL
}

export function buildAccountApprovedEmail({ name, portal, uniqueDormId }: NamedRecipient & {
  uniqueDormId?: string | null
}) {
  const href = portalEmailLink(portal, 'dashboard')
  return buildEmailLayout({ en: 'Account Approved', ar: 'تمت الموافقة على حسابك' }, {
    ar: {
      heading: 'حسابك جاهز للاستخدام',
      details: [
        { label: 'الاسم', value: name, direction: 'auto' },
        ...(uniqueDormId ? [{ label: 'معرّف السكن', value: uniqueDormId, direction: 'ltr' as const }] : []),
      ],
      callout: { text: 'وافقت إدارة السكن على حسابك. يمكنك الآن تسجيل الدخول إلى بوابة سكن التكنو.' },
      cta: { label: 'الدخول إلى البوابة', href },
    },
    en: {
      heading: 'Your account is ready',
      details: [
        { label: 'Name', value: name, direction: 'auto' },
        ...(uniqueDormId ? [{ label: 'Dorm ID', value: uniqueDormId, direction: 'ltr' as const }] : []),
      ],
      callout: { text: 'Dorm administration approved your account. You can now sign in to JUST Dorm Portal.' },
      cta: { label: 'Sign In to the Portal', href },
    },
  })
}

export function buildMaintenanceScheduledEmail({ portal, orderId, scheduledFor, roomNumber, floorNumber }: {
  portal: URL
  orderId: string
  scheduledFor: string | Date
  roomNumber: string
  floorNumber: string | number
}) {
  const timestamp = formatAmmanMinute(scheduledFor)
  const href = portalEmailLink(portal, 'maintenance/' + orderId)
  const roomAndFloor = `${roomNumber} / ${floorNumber}`
  return buildEmailLayout({ en: 'Technician Scheduled Visit', ar: 'تم تحديد موعد الصيانة' }, {
    ar: {
      heading: 'موعد زيارة فني الصيانة',
      details: [
        { label: 'الموعد (بتوقيت عمّان)', value: timestamp, direction: 'ltr' },
        { label: 'الغرفة / الطابق', value: roomAndFloor, direction: 'ltr' },
      ],
      reference: { label: 'معرّف الطلب', id: orderId, href },
      callout: { text: 'حدّد فني الصيانة موعد الزيارة. يمكنك متابعة تفاصيل الزيارة من صفحة الطلب في البوابة.' },
      cta: { label: 'فتح الطلب في البوابة', href },
    },
    en: {
      heading: 'Maintenance visit details',
      details: [
        { label: 'Visit (Amman time)', value: timestamp, direction: 'ltr' },
        { label: 'Room / Floor', value: roomAndFloor, direction: 'ltr' },
      ],
      reference: { label: 'Order ID', id: orderId, href },
      callout: { text: 'The technician scheduled your visit. You can follow the visit details on the order page in the portal.' },
      cta: { label: 'Open Order in Portal', href },
    },
  })
}

export function buildRoomChangeApprovedEmail({ name, portal, roomNumber, floorNumber, uniqueDormId }: NamedRecipient & {
  roomNumber: string
  floorNumber: string | number
  uniqueDormId: string
}) {
  const href = portalEmailLink(portal, 'profile')
  const roomAndFloor = `${roomNumber} / ${floorNumber}`
  return buildEmailLayout({ en: 'Room & Unique ID Updated', ar: 'تمت الموافقة على تغيير الغرفة' }, {
    ar: {
      heading: 'بيانات السكن الجديدة',
      details: [
        { label: 'الاسم', value: name, direction: 'auto' },
        { label: 'الغرفة / الطابق الجديدان', value: roomAndFloor, direction: 'ltr' },
        { label: 'معرّف السكن الجديد', value: uniqueDormId, direction: 'ltr' },
      ],
      callout: { text: 'وافقت إدارة السكن على طلب تغيير غرفتك. تظهر الغرفة ومعرّف السكن المحدّثان في ملفك الشخصي.' },
      cta: { label: 'عرض ملفي الشخصي', href },
    },
    en: {
      heading: 'Your updated room details',
      details: [
        { label: 'Name', value: name, direction: 'auto' },
        { label: 'New room / Floor', value: roomAndFloor, direction: 'ltr' },
        { label: 'New Dorm ID', value: uniqueDormId, direction: 'ltr' },
      ],
      callout: { text: 'Dorm administration approved your room change request. Your profile shows your updated room and Dorm ID.' },
      cta: { label: 'View My Profile', href },
    },
  })
}
