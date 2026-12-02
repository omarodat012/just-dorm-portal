export type EmailLanguage = 'ar' | 'en'
export type BilingualText = Record<EmailLanguage, string>

interface EmailLink {
  label: string
  href: string
}

interface DetailRow {
  label: string
  value: string | number | null
  direction?: 'auto' | 'ltr' | 'rtl'
}

interface EmailSection {
  heading: string
  details?: readonly DetailRow[]
  reference?: EmailLink & { id: string }
  callout?: { title?: string; text: string }
  note?: string
  cta: EmailLink
  secondary?: EmailLink
  footer?: string
}

const portalTitle = 'Helen House | هيلين هاوس'
const font = 'Arial, Tahoma, sans-serif'
const table = 'role="presentation" cellpadding="0" cellspacing="0" border="0"'
const notice: BilingualText = {
  ar: 'هذا إشعار آلي من هيلين هاوس.',
  en: 'This is an automated message from Helen House.',
}
const amman = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Asia/Amman', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

export function displayEmailValue(value: string | number | null) {
  return value ?? '—'
}

export function escapeEmailHtml(value: string | number | null) {
  return String(displayEmailValue(value)).replace(/[&<>"']/g, character =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
}

export function formatAmmanMinute(date: string | Date) {
  const parts = Object.fromEntries(amman.formatToParts(new Date(date)).map(({ type, value }) => [type, value]))
  return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}`
}

export function portalEmailLink(portal: URL, route: string) {
  const link = new URL(portal)
  link.hash = route
  return link.href
}

function renderSection(lang: EmailLanguage, section: EmailSection) {
  const dir = lang === 'ar' ? 'rtl' : 'ltr'
  const align = lang === 'ar' ? 'right' : 'left'
  const { heading, details = [], reference, callout, note, cta, secondary, footer } = section
  const rows = details.map(({ label, value, direction }) => `
                  <tr>
                    <th scope="row" width="38%" align="${align}" valign="top" style="padding:10px 12px;border-bottom:1px solid #E8DDCF;font-family:${font};font-size:13px;line-height:19px;color:#6E6155;">${escapeEmailHtml(label)}</th>
                    <td align="${align}" valign="top" style="padding:10px 12px;border-bottom:1px solid #E8DDCF;font-family:${font};font-size:14px;line-height:20px;font-weight:bold;color:#231C16;word-break:break-word;"><span dir="${direction ?? dir}">${escapeEmailHtml(value)}</span></td>
                  </tr>`).join('')
  const referenceRow = reference ? `
                <tr><td colspan="2" align="${align}" style="padding:10px 12px;font-family:${font};font-size:13px;line-height:20px;color:#6E6155;">
                  <strong>${escapeEmailHtml(reference.label)}</strong><br>
                  <a href="${escapeEmailHtml(reference.href)}" dir="ltr" style="color:#79552F;font-weight:bold;text-decoration:underline;word-break:break-all;">${escapeEmailHtml(reference.id)}</a>
                </td></tr>` : ''
  const detailsCard = rows || referenceRow ? `
            <tr><td>
              <table cellpadding="0" cellspacing="0" border="0" width="100%" aria-label="${escapeEmailHtml(heading)}" bgcolor="#FAF7F2" style="width:100%;border:1px solid #E4D6C4;border-radius:9px;">${rows}${referenceRow}
              </table>
            </td></tr>` : ''
  const calloutCard = callout ? `
            <tr><td align="${align}" style="padding-top:12px;">
              <table ${table} width="100%" bgcolor="#F3ECE2" style="width:100%;border:1px solid #E4D6C4;border-radius:9px;">
                <tr><td align="${align}" style="padding:12px;font-family:${font};font-size:14px;line-height:22px;color:#31261E;">
                  ${callout.title ? `<h3 style="margin:0 0 4px;font-size:14px;line-height:20px;color:#72502E;">${escapeEmailHtml(callout.title)}</h3>\n                  ` : ''}${callout.text.split(/\r\n|\r|\n/)
    .map(line => `<p dir="auto" style="margin:0;word-break:break-word;">${escapeEmailHtml(line) || '&nbsp;'}</p>`).join('\n                  ')}
                </td></tr>
              </table>
            </td></tr>` : ''
  const noteCard = note ? `
            <tr><td align="${align}" style="padding-top:12px;">
              <table ${table} width="100%" bgcolor="#FAF7F2" style="width:100%;border:1px solid #E4D6C4;border-radius:8px;">
                <tr><td align="${align}" style="padding:10px 12px;font-family:${font};font-size:13px;line-height:20px;color:#6E5134;">${escapeEmailHtml(note)}</td></tr>
              </table>
            </td></tr>` : ''
  const secondaryRow = secondary ? `
            <tr><td align="${align}" style="padding-top:10px;font-family:${font};font-size:13px;line-height:20px;">
              <a href="${escapeEmailHtml(secondary.href)}" style="color:#79552F;text-decoration:underline;">${escapeEmailHtml(secondary.label)}</a>
            </td></tr>` : ''
  return {
    html: `
          <table ${table} width="100%" lang="${lang}" dir="${dir}" style="width:100%;">
            <tr><td align="${align}" style="padding-bottom:12px;font-family:${font};color:#231C16;">
              <h2 style="margin:0;font-size:21px;line-height:28px;">${escapeEmailHtml(heading)}</h2>
            </td></tr>${detailsCard}${calloutCard}${noteCard}
            <tr><td align="${align}" style="padding-top:16px;">
              <table ${table} align="${align}"><tr><td bgcolor="#9E7647" align="center" style="background-color:#9E7647;background-image:linear-gradient(135deg,#F8DFC1 0%,#E2B887 50%,#9E7647 100%);border:1px solid #9E7647;border-radius:8px;mso-padding-alt:12px 20px;">
                <a href="${escapeEmailHtml(cta.href)}" style="display:inline-block;padding:12px 20px;font-family:${font};font-size:14px;line-height:20px;font-weight:bold;color:#12100E;text-decoration:none;mso-padding-alt:0;">${escapeEmailHtml(cta.label)}</a>
              </td></tr></table>
            </td></tr>${secondaryRow}
          </table>`,
    footer: footer ? `${escapeEmailHtml(footer)}<br>${notice[lang]}` : notice[lang],
    text: [
      heading, ...details.map(row => `${row.label}: ${displayEmailValue(row.value)}`),
      reference && `${reference.label}: ${reference.id}`, callout?.title, callout?.text, note,
      `${cta.label}: ${cta.href}`, reference?.href, secondary && `${secondary.label}: ${secondary.href}`,
      footer, notice[lang],
    ].filter(line => line !== undefined).join('\n'),
  }
}

export function buildEmailLayout(title: BilingualText, sections: Record<EmailLanguage, EmailSection>) {
  const subject = `${title.en} • ${title.ar}`
  const ar = renderSection('ar', sections.ar)
  const en = renderSection('en', sections.en)
  return {
    subject,
    html: `<!doctype html>
<html lang="ar">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>${portalTitle} – ${escapeEmailHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#FAF7F2;font-family:${font};">
  <table ${table} width="100%" bgcolor="#FAF7F2" style="width:100%;">
    <tr><td align="center" style="padding:24px 12px;">
      <!--[if mso]><table role="presentation" width="600" align="center" cellpadding="0" cellspacing="0" border="0"><tr><td><![endif]-->
      <table ${table} width="100%" bgcolor="#ffffff" align="center" style="width:100%;max-width:600px;border:1px solid #E4D6C4;border-radius:14px;">
        <tr><td align="center" bgcolor="#1B1714" style="padding:28px 16px 24px;background-color:#1B1714;background-image:linear-gradient(115deg,#1B1714,#392C20);border-bottom:3px solid #9E7647;border-radius:13px 13px 0 0;font-family:${font};color:#F7F3EE;">
          <h1 dir="ltr" style="margin:0 0 4px;font-size:29px;line-height:38px;font-weight:normal;color:#F8DFC1;">
            <span lang="en" style="font-family:Georgia,'Times New Roman',serif;">Helen House</span> <span style="color:#E2B887;">·</span> <span lang="ar" dir="rtl">هيلين هاوس</span>
          </h1>
          <p dir="ltr" style="margin:0 0 16px;font-size:13px;line-height:20px;color:#F7F3EE;"><span lang="en">Student Residence Portal</span> · <span lang="ar" dir="rtl">بوابة سكن الطالبات</span></p>
          <table ${table} align="center">
            <tr><td align="center" bgcolor="#F8DFC1" style="padding:5px 11px;border-radius:16px;font-family:${font};font-size:12px;line-height:18px;font-weight:bold;color:#38291A;">
              <span lang="en" dir="ltr">${escapeEmailHtml(title.en)}</span> • <span lang="ar" dir="rtl">${escapeEmailHtml(title.ar)}</span>
            </td></tr>
          </table>
        </td></tr>
        <tr><td style="padding:20px 16px;">${ar.html}
        </td></tr>
        <tr><td style="padding:20px 16px;border-top:1px solid #E4D6C4;">${en.html}
        </td></tr>
        <tr><td bgcolor="#F3ECE2" style="padding:16px;border-top:1px solid #E4D6C4;border-radius:0 0 13px 13px;font-family:${font};font-size:12px;line-height:18px;color:#6E6155;">
          <p lang="ar" dir="rtl" style="margin:0 0 8px;text-align:right;">${ar.footer}</p>
          <p lang="en" dir="ltr" style="margin:0;text-align:left;">${en.footer}</p>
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
