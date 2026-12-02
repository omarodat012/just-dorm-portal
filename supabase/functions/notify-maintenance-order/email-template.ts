import { maintenanceCategoryLabels as categories } from '../_shared/maintenanceCategories.ts'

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

const subject = 'New Maintenance Order • طلب صيانة جديد'
const portalTitle = 'JUST Dorm Portal | بوابة سكن التكنو'
const font = 'Arial, Tahoma, sans-serif'
const table = 'role="presentation" cellpadding="0" cellspacing="0" border="0"'
const amman = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Amman', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

const copy = {
  ar: {
    heading: 'تفاصيل الطلب', student: 'اسم الطالبة', dormId: 'معرّف السكن',
    room: 'الغرفة', floor: 'الطابق', category: 'فئة الصيانة', time: 'وقت الإرسال (عمّان)',
    orderId: 'معرّف الطلب', description: 'وصف المشكلة', cta: 'فتح الطلب في البوابة',
    photo: 'صورة مرفقة. سجّل الدخول إلى البوابة لعرضها.',
    accept: 'يرجى من فريق المكتب الأمامي أو مشرف السكن الضغط على «استلام الطلب» في البوابة.',
    notice: 'هذا إشعار آلي من بوابة سكن التكنو.',
  },
  en: {
    heading: 'Order details', student: 'Student name', dormId: 'Dorm ID',
    room: 'Room', floor: 'Floor', category: 'Maintenance category', time: 'Submitted (Amman time)',
    orderId: 'Order ID', description: 'Issue description', cta: 'Open Order in Portal',
    photo: 'Photo attached. Sign in to the portal to view it.',
    accept: 'Front Office or the Supervisor should click “Accept” in the portal.',
    notice: 'This is an automated message from JUST Dorm Portal.',
  },
}

function display(value: string | number | null) { return value ?? '—' }

function escapeHtml(value: string | number | null) {
  return String(display(value)).replace(/[&<>"']/g, character =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
}

function ammanMinute(date: string) {
  const parts = Object.fromEntries(amman.formatToParts(new Date(date)).map(({ type, value }) => [type, value]))
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`
}

export function renderOrder(order: MailOrder, name: string, portal: URL) {
  const category = Object.hasOwn(categories, order.category)
    ? categories[order.category as keyof typeof categories] : categories.other
  const timestamp = ammanMinute(order.created_at)
  const maintenanceLink = new URL(portal)
  maintenanceLink.hash = 'maintenance'
  const orderLink = new URL(maintenanceLink)
  orderLink.hash = 'maintenance/' + order.id
  const description = order.description.split(/\r\n|\r|\n/)
    .map(line => `<p dir="auto" style="margin:0;word-break:break-word;">${escapeHtml(line) || '&nbsp;'}</p>`).join('\n                  ')

  function section(lang: 'ar' | 'en') {
    const c = copy[lang]
    const dir = lang === 'ar' ? 'rtl' : 'ltr'
    const align = lang === 'ar' ? 'right' : 'left'
    const pairs = [
      { label: c.student, value: name, direction: 'auto' },
      { label: c.dormId, value: order.unique_dorm_id, direction: 'ltr' },
      { label: c.room + ' / ' + c.floor, value: `${display(order.room_number)} / ${display(order.floor_number)}`, direction: 'ltr' },
      { label: c.category, value: category[lang], direction: dir },
      { label: c.time, value: timestamp, direction: 'ltr' },
    ]
    const rows = pairs.map(({ label, value, direction }) => `
                  <tr>
                    <th scope="row" width="38%" align="${align}" valign="top" style="padding:10px 12px;border-bottom:1px solid #e9e1f6;font-family:${font};font-size:13px;line-height:19px;color:#625475;">${label}</th>
                    <td align="${align}" valign="top" style="padding:10px 12px;border-bottom:1px solid #e9e1f6;font-family:${font};font-size:14px;line-height:20px;font-weight:bold;color:#211833;word-break:break-word;"><span dir="${direction}">${escapeHtml(value)}</span></td>
                  </tr>`).join('')
    const photo = order.photo_url ? `
            <tr><td align="${align}" style="padding-top:12px;">
              <table ${table} width="100%" bgcolor="#faf7ff" style="width:100%;border:1px solid #e6d9f7;border-radius:8px;">
                <tr><td align="${align}" style="padding:10px 12px;font-family:${font};font-size:13px;line-height:20px;color:#55338a;">${c.photo}</td></tr>
              </table>
            </td></tr>` : ''
    return {
      html: `
          <table ${table} width="100%" lang="${lang}" dir="${dir}" style="width:100%;">
            <tr><td align="${align}" style="padding-bottom:12px;font-family:${font};color:#26144b;">
              <h2 style="margin:0;font-size:21px;line-height:28px;">${c.heading}</h2>
            </td></tr>
            <tr><td>
              <table cellpadding="0" cellspacing="0" border="0" width="100%" aria-label="${c.heading}" bgcolor="#fcfaff" style="width:100%;border:1px solid #e6d9f7;border-radius:9px;">${rows}
                <tr><td colspan="2" align="${align}" style="padding:10px 12px;font-family:${font};font-size:13px;line-height:20px;color:#625475;">
                  <strong>${c.orderId}</strong><br>
                  <a href="${escapeHtml(orderLink.href)}" dir="ltr" style="color:#5b21b6;font-weight:bold;text-decoration:underline;word-break:break-all;">${escapeHtml(order.id)}</a>
                </td></tr>
              </table>
            </td></tr>
            <tr><td align="${align}" style="padding-top:12px;">
              <table ${table} width="100%" bgcolor="#f1eaff" style="width:100%;border:1px solid #e5d7fa;border-radius:9px;">
                <tr><td align="${align}" style="padding:12px;font-family:${font};font-size:14px;line-height:22px;color:#32204f;">
                  <h3 style="margin:0 0 4px;font-size:14px;line-height:20px;color:#4c1d95;">${c.description}</h3>
                  ${description}
                </td></tr>
              </table>
            </td></tr>${photo}
            <tr><td align="${align}" style="padding-top:16px;">
              <table ${table} align="${align}"><tr><td bgcolor="#7c3aed" align="center" style="border-radius:8px;mso-padding-alt:11px 18px;">
                <a href="${escapeHtml(maintenanceLink.href)}" style="display:inline-block;padding:11px 18px;font-family:${font};font-size:14px;line-height:20px;font-weight:bold;color:#ffffff;text-decoration:none;mso-padding-alt:0;">${c.cta}</a>
              </td></tr></table>
            </td></tr>
          </table>`,
      text: [c.heading, ...pairs.map(({ label, value }) => `${label}: ${display(value)}`),
        `${c.orderId}: ${order.id}`, c.description, order.description,
        ...(order.photo_url ? [c.photo] : []), `${c.cta}: ${maintenanceLink.href}`, orderLink.href, c.accept, c.notice].join('\n'),
    }
  }

  const ar = section('ar')
  const en = section('en')
  return {
    subject,
    html: `<!doctype html>
<html lang="ar">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${portalTitle} – ${subject}</title>
</head>
<body style="margin:0;padding:0;background-color:#f5f2fb;font-family:${font};">
  <table ${table} width="100%" bgcolor="#f5f2fb" style="width:100%;">
    <tr><td align="center" style="padding:24px 12px;">
      <!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
      <table ${table} width="100%" bgcolor="#ffffff" align="center" style="width:100%;max-width:600px;border:1px solid #e6dff1;border-radius:14px;">
        <tr><td align="center" bgcolor="#1e1b4b" style="padding:26px 16px;background-color:#1e1b4b;background-image:linear-gradient(115deg,#1e1b4b,#6d28d9);border-radius:13px 13px 0 0;font-family:${font};color:#ffffff;">
          <h1 dir="ltr" style="margin:0 0 12px;font-size:23px;line-height:32px;color:#ffffff;">
            <span lang="en">JUST Dorm Portal</span> | <span lang="ar" dir="rtl">بوابة سكن التكنو</span>
          </h1>
          <table ${table} align="center">
            <tr><td align="center" bgcolor="#ede9fe" style="padding:5px 11px;border-radius:16px;font-family:${font};font-size:12px;line-height:18px;font-weight:bold;color:#431e78;">
              <span lang="en" dir="ltr">New Maintenance Order</span> • <span lang="ar" dir="rtl">طلب صيانة جديد</span>
            </td></tr>
          </table>
        </td></tr>
        <tr><td style="padding:20px 16px;">${ar.html}
        </td></tr>
        <tr><td style="padding:20px 16px;border-top:1px solid #e6dff1;">${en.html}
        </td></tr>
        <tr><td bgcolor="#f7f3fc" style="padding:16px;border-top:1px solid #e6dff1;border-radius:0 0 13px 13px;font-family:${font};font-size:12px;line-height:18px;color:#625475;">
          <p lang="ar" dir="rtl" style="margin:0 0 8px;text-align:right;">${copy.ar.accept}<br>${copy.ar.notice}</p>
          <p lang="en" dir="ltr" style="margin:0;text-align:left;">${copy.en.accept}<br>${copy.en.notice}</p>
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>
`,
    text: `${portalTitle}\n${subject}\n\n${ar.text}\n\n${en.text}`,
  }
}
