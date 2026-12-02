import { buildEmailLayout, escapeEmailHtml, type BilingualText } from '../functions/_shared/emailLayout.ts'
import {
  buildAccountApprovedEmail, buildMaintenanceScheduledEmail, buildRoomChangeApprovedEmail,
} from '../functions/_shared/operationalEmails.ts'
import { renderOrder } from '../functions/notify-maintenance-order/email-template.ts'

const authVariables = {
  confirmation: '{{ .ConfirmationURL }}',
  email: '{{ .Email }}',
  site: '{{ .SiteURL }}',
}

const authTemplates = [
  {
    file: 'confirm-signup', dashboard: 'Confirm signup', type: 'signup',
    title: { en: 'Confirm Your Email', ar: 'تأكيد البريد الإلكتروني' },
    body: {
      ar: 'أكّدي بريدك الإلكتروني لإكمال التسجيل. بعد التأكيد، ستراجع إدارة السكن حسابك قبل تفعيله.',
      en: 'Confirm your email address to finish signing up. Dorm administration will then review your account for approval.',
    },
    cta: { ar: 'تأكيد البريد الإلكتروني', en: 'Confirm Email Address' },
    footer: {
      ar: 'يمكنك تجاهل هذه الرسالة إذا لم تسجّلي في هيلين هاوس.',
      en: 'You can ignore this email if you did not sign up for Helen House.',
    },
  },
  {
    file: 'reset-password', dashboard: 'Reset password', type: 'recovery',
    title: { en: 'Reset Your Password', ar: 'إعادة تعيين كلمة المرور' },
    body: {
      ar: 'تلقّينا طلبًا لإعادة تعيين كلمة مرور حسابك. استخدمي الرابط أدناه لاختيار كلمة مرور جديدة.',
      en: 'We received a request to reset your password. Use the link below to choose a new password.',
    },
    cta: { ar: 'إعادة تعيين كلمة المرور', en: 'Reset Password' },
    footer: {
      ar: 'إذا لم تطلبي إعادة تعيين كلمة المرور، يمكنك تجاهل هذه الرسالة.',
      en: 'If you did not request a password reset, you can ignore this email.',
    },
  },
  {
    file: 'change-email', dashboard: 'Change email address', type: 'email_change',
    title: { en: 'Confirm Email Address Change', ar: 'تأكيد تغيير البريد الإلكتروني' },
    body: {
      ar: 'تلقّينا طلبًا لتغيير البريد الإلكتروني لحسابك. استخدمي الرابط أدناه لتأكيد الطلب إذا كنتِ قد قدّمته.',
      en: 'We received a request to change your account email address. Use the link below to confirm the change if you requested it.',
    },
    cta: { ar: 'تأكيد تغيير البريد الإلكتروني', en: 'Confirm Email Change' },
    footer: {
      ar: 'إذا لم تطلبي تغيير البريد الإلكتروني، يمكنك تجاهل هذه الرسالة.',
      en: 'If you did not request an email address change, you can ignore this email.',
    },
  },
]

function renderAuthTemplate(template: typeof authTemplates[number]) {
  const emailLabel: BilingualText = { ar: 'البريد الإلكتروني للحساب', en: 'Account email' }
  const portalLabel: BilingualText = { ar: 'الانتقال إلى هيلين هاوس', en: 'Visit Helen House' }
  function section(lang: keyof BilingualText) {
    return {
      heading: template.title[lang],
      details: [{ label: emailLabel[lang], value: authVariables.email, direction: 'ltr' as const }],
      callout: { text: template.body[lang] },
      cta: { label: template.cta[lang], href: authVariables.confirmation },
      secondary: { label: portalLabel[lang], href: authVariables.site },
      footer: template.footer[lang],
    }
  }
  return buildEmailLayout(template.title, { ar: section('ar'), en: section('en') })
}

const portal = new URL('https://dorm.example.com/')
const name = 'سارة أحمد النجّار · Sara Ahmad Al-Najjar'
const orderId = '6aaf23d9-c7dc-4bbf-9f40-8747256d2fce'
const authEmails = authTemplates.map(template => ({ ...template, ...renderAuthTemplate(template) }))
const previews = authEmails.map(({ file, dashboard, title, type, html }) => {
  const confirmation = new URL('https://auth.example.com/auth/v1/verify')
  confirmation.search = new URLSearchParams({ token: 'preview-only', type, redirect_to: portal.href }).toString()
  return {
    id: file, label: dashboard, ar: title.ar,
    html: html.replaceAll(authVariables.confirmation, escapeEmailHtml(confirmation.href))
      .replaceAll(authVariables.email, 'sara.najjar@example.com')
      .replaceAll(authVariables.site, escapeEmailHtml(portal.href)),
  }
})

const newOrder = renderOrder({
  id: orderId,
  room_number: '204',
  floor_number: 2,
  unique_dorm_id: 'Sara-204',
  category: 'plumbing',
  created_at: '2026-12-02T12:42:00Z',
  description: 'يتسرّب الماء من وصلة خرطوم الدش في حمّام الغرفة، وتتجمّع المياه قرب الباب بعد الاستخدام.\nWater is leaking from the shower hose connection and pooling near the bathroom door after use.',
  photo_url: 'internal/sample-attachment.jpg',
}, name, portal)

previews.push(
  { id: 'new-maintenance-order', label: 'New maintenance order', ar: 'طلب صيانة جديد', html: newOrder.html },
  {
    id: 'maintenance-scheduled', label: 'Maintenance scheduled', ar: 'تم تحديد موعد الصيانة',
    html: buildMaintenanceScheduledEmail({
      portal, orderId, scheduledFor: '2026-12-03T07:30:00Z', roomNumber: '204', floorNumber: 2,
    }).html,
  },
  {
    id: 'account-approved', label: 'Account approved', ar: 'تمت الموافقة على حسابك',
    html: buildAccountApprovedEmail({ portal, name, uniqueDormId: 'Sara-204' }).html,
  },
  {
    id: 'room-change-approved', label: 'Room change approved', ar: 'تمت الموافقة على تغيير الغرفة',
    html: buildRoomChangeApprovedEmail({ portal, name, roomNumber: '312', floorNumber: 3, uniqueDormId: 'Sara-312' }).html,
  },
)

const readme = `# Helen House Auth email templates

Enable [custom SMTP](https://supabase.com/docs/guides/auth/auth-smtp) using your Resend credentials and a verified sender address. In the Supabase Dashboard, open **Authentication → Emails**, select the matching template, paste the bilingual subject exactly as shown, and paste the full HTML file into **Body**. Save each template.

| Dashboard template | HTML file | Subject |
| --- | --- | --- |
${authEmails.map(email => `| ${email.dashboard} | [\`${email.file}.html\`](${email.file}.html) | ${email.subject} |`).join('\n')}

The buttons use Supabase’s \`{{ .ConfirmationURL }}\` to preserve the Auth verification and recovery flows. \`{{ .Email }}\` identifies the account and \`{{ .SiteURL }}\` is the link back to the portal. With secure email change enabled, Supabase sends confirmation messages to both the current and new addresses. Enable **Confirm email** in the email Auth provider to send confirmations on signup. [Supabase Auth email template reference](https://supabase.com/docs/guides/auth/auth-email-templates)

Open [the seven-template preview gallery](../preview-all.html) locally. From the repository root, regenerate the Auth HTML and previews after editing their source:

\`\`\`sh
npx deno run --allow-write=supabase/email-templates,supabase/functions/notify-maintenance-order/email-preview.html supabase/email-templates/generate.ts
\`\`\`
`

const gallery = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="theme-color" content="#12100E">
  <title>Helen House — Email previews</title>
  <style>
    :root { color-scheme: light; font: 16px/1.5 Arial, Tahoma, sans-serif; color: #231C16; background: #FAF7F2; }
    body { margin: 0; }
    main { max-width: 920px; margin: 0 auto; padding: 36px 16px 60px; }
    header { padding: 26px clamp(18px, 5vw, 36px); border-radius: 16px; border-bottom: 3px solid #9E7647; color: #F8DFC1; background: #1B1714 linear-gradient(115deg,#1B1714,#392C20); }
    h1 { margin: 0; font: normal clamp(26px, 5vw, 38px)/1.25 Georgia, 'Times New Roman', serif; }
    header p { margin: 8px 0 0; color: #E2B887; }
    nav { margin: 20px 0; display: flex; flex-wrap: wrap; gap: 8px; }
    nav a { padding: 6px 12px; border: 1px solid #DCCCB9; border-radius: 20px; background: #fff; color: #79552F; font-size: .875rem; font-weight: bold; text-decoration: none; }
    nav a:hover { background: #F8DFC1; }
    :focus-visible { outline: 2px solid #9E7647; outline-offset: 3px; }
    details { margin: 12px 0; overflow: hidden; border: 1px solid #E4D6C4; border-radius: 12px; background: #fff; }
    summary { padding: 14px 18px; cursor: pointer; font-weight: bold; }
    summary:focus-visible { outline-offset: -4px; }
    summary span { display: inline-block; margin-inline-start: 6px; font-weight: normal; color: #6E6155; }
    iframe { display: block; width: 100%; height: 1100px; border: 0; border-top: 1px solid #E4D6C4; background: #FAF7F2; }
    @media (prefers-color-scheme: dark) {
      :root { color-scheme: dark; color: #F7F3EE; background: #12100E; }
      details, nav a { background: #1B1714; border-color: rgba(226,184,135,.25); }
      nav a { color: #E2B887; }
      nav a:hover { background: #241F1B; }
      summary span { color: #B5A798; }
    }
  </style>
</head>
<body>
<main>
  <header>
    <h1>Helen House email previews</h1>
    <p>Seven bilingual emails rendered with sample data.</p>
  </header>
  <nav aria-label="Jump to an email preview">
    ${previews.map(({ id, label }) => `<a href="#${id}">${escapeEmailHtml(label)}</a>`).join('\n    ')}
  </nav>
  ${previews.map(({ id, label, ar, html }) => `<details id="${id}" open>
    <summary>${escapeEmailHtml(label)} <span lang="ar" dir="rtl">${escapeEmailHtml(ar)}</span></summary>
    <iframe title="${escapeEmailHtml(label)} email preview" sandbox="allow-same-origin" srcdoc="${escapeEmailHtml(html)}"></iframe>
  </details>`).join('\n  ')}
</main>
<script>
  const frames = document.querySelectorAll('iframe');
  function resize(frame) {
    const body = frame.contentDocument?.body;
    const height = body && Math.ceil(body.getBoundingClientRect().height);
    if (height) frame.style.height = height + 'px';
  }
  function keepSampleLinksInPreview(event) {
    if (event.target.closest('a')) event.preventDefault();
  }
  for (const frame of frames) {
    const observer = new ResizeObserver(() => resize(frame));
    function preparePreview() {
      observer.disconnect();
      const body = frame.contentDocument?.body;
      if (body) observer.observe(body);
      resize(frame);
      frame.contentDocument?.addEventListener('click', keepSampleLinksInPreview);
    }
    frame.addEventListener('load', preparePreview);
    frame.closest('details').addEventListener('toggle', () => resize(frame));
    preparePreview();
  }
  document.querySelectorAll('nav a').forEach(link => {
    link.addEventListener('click', () => {
      document.getElementById(link.hash.slice(1)).open = true;
    });
  });
</script>
</body>
</html>
`

await Deno.mkdir(new URL('auth/', import.meta.url), { recursive: true })
await Promise.all([
  ...authEmails.map(({ file, html }) => Deno.writeTextFile(new URL(`auth/${file}.html`, import.meta.url), html)),
  Deno.writeTextFile(new URL('auth/README.md', import.meta.url), readme),
  Deno.writeTextFile(new URL('preview-all.html', import.meta.url), gallery),
  Deno.writeTextFile(new URL('../functions/notify-maintenance-order/email-preview.html', import.meta.url), newOrder.html),
])
