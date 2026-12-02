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

const portalTitle = 'JUST Dorm Portal | بوابة سكن التكنو'
const font = 'Arial, Tahoma, sans-serif'
const table = 'role="presentation" cellpadding="0" cellspacing="0" border="0"'
const notice: BilingualText = {
  ar: 'هذا إشعار آلي من بوابة سكن التكنو.',
  en: 'This is an automated message from JUST Dorm Portal.',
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
                    <th scope="row" width="38%" align="${align}" valign="top" style="padding:10px 12px;border-bottom:1px solid #e9e1f6;font-family:${font};font-size:13px;line-height:19px;color:#625475;">${escapeEmailHtml(label)}</th>
                    <td align="${align}" valign="top" style="padding:10px 12px;border-bottom:1px solid #e9e1f6;font-family:${font};font-size:14px;line-height:20px;font-weight:bold;color:#211833;word-break:break-word;"><span dir="${direction ?? dir}">${escapeEmailHtml(value)}</span></td>
                  </tr>`).join('')
  const referenceRow = reference ? `
                <tr><td colspan="2" align="${align}" style="padding:10px 12px;font-family:${font};font-size:13px;line-height:20px;color:#625475;">
                  <strong>${escapeEmailHtml(reference.label)}</strong><br>
                  <a href="${escapeEmailHtml(reference.href)}" dir="ltr" style="color:#5b21b6;font-weight:bold;text-decoration:underline;word-break:break-all;">${escapeEmailHtml(reference.id)}</a>
                </td></tr>` : ''
  const detailsCard = rows || referenceRow ? `
            <tr><td>
              <table cellpadding="0" cellspacing="0" border="0" width="100%" aria-label="${escapeEmailHtml(heading)}" bgcolor="#fcfaff" style="width:100%;border:1px solid #e6d9f7;border-radius:9px;">${rows}${referenceRow}
              </table>
            </td></tr>` : ''
  const calloutCard = callout ? `
            <tr><td align="${align}" style="padding-top:12px;">
              <table ${table} width="100%" bgcolor="#f1eaff" style="width:100%;border:1px solid #e5d7fa;border-radius:9px;">
                <tr><td align="${align}" style="padding:12px;font-family:${font};font-size:14px;line-height:22px;color:#32204f;">
                  ${callout.title ? `<h3 style="margin:0 0 4px;font-size:14px;line-height:20px;color:#4c1d95;">${escapeEmailHtml(callout.title)}</h3>\n                  ` : ''}${callout.text.split(/\r\n|\r|\n/)
    .map(line => `<p dir="auto" style="margin:0;word-break:break-word;">${escapeEmailHtml(line) || '&nbsp;'}</p>`).join('\n                  ')}
                </td></tr>
              </table>
            </td></tr>` : ''
  const noteCard = note ? `
            <tr><td align="${align}" style="padding-top:12px;">
              <table ${table} width="100%" bgcolor="#faf7ff" style="width:100%;border:1px solid #e6d9f7;border-radius:8px;">
                <tr><td align="${align}" style="padding:10px 12px;font-family:${font};font-size:13px;line-height:20px;color:#55338a;">${escapeEmailHtml(note)}</td></tr>
              </table>
            </td></tr>` : ''
  const secondaryRow = secondary ? `
            <tr><td align="${align}" style="padding-top:10px;font-family:${font};font-size:13px;line-height:20px;">
              <a href="${escapeEmailHtml(secondary.href)}" style="color:#5b21b6;text-decoration:underline;">${escapeEmailHtml(secondary.label)}</a>
            </td></tr>` : ''
  return {
    html: `
          <table ${table} width="100%" lang="${lang}" dir="${dir}" style="width:100%;">
            <tr><td align="${align}" style="padding-bottom:12px;font-family:${font};color:#26144b;">
              <h2 style="margin:0;font-size:21px;line-height:28px;">${escapeEmailHtml(heading)}</h2>
            </td></tr>${detailsCard}${calloutCard}${noteCard}
            <tr><td align="${align}" style="padding-top:16px;">
              <table ${table} align="${align}"><tr><td bgcolor="#7c3aed" align="center" style="border-radius:8px;mso-padding-alt:11px 18px;">
                <a href="${escapeEmailHtml(cta.href)}" style="display:inline-block;padding:11px 18px;font-family:${font};font-size:14px;line-height:20px;font-weight:bold;color:#ffffff;text-decoration:none;mso-padding-alt:0;">${escapeEmailHtml(cta.label)}</a>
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
              <span lang="en" dir="ltr">${escapeEmailHtml(title.en)}</span> • <span lang="ar" dir="rtl">${escapeEmailHtml(title.ar)}</span>
            </td></tr>
          </table>
        </td></tr>
        <tr><td style="padding:20px 16px;">${ar.html}
        </td></tr>
        <tr><td style="padding:20px 16px;border-top:1px solid #e6dff1;">${en.html}
        </td></tr>
        <tr><td bgcolor="#f7f3fc" style="padding:16px;border-top:1px solid #e6dff1;border-radius:0 0 13px 13px;font-family:${font};font-size:12px;line-height:18px;color:#625475;">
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
