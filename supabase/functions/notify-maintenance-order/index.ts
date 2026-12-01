import { createClient } from 'npm:@supabase/supabase-js@2.120.0'
import { maintenanceCategoryLabels as maintenanceCategories } from '../_shared/maintenanceCategories.ts'

const staffRoles = ['front_office', 'supervisor', 'housekeeping', 'technician']
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i
const emailAddress = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const retryWindow = 23 * 60 * 60 * 1000
const batchSize = 100
const encode = new TextEncoder()
const amman = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Asia/Amman', year: 'numeric', month: '2-digit', day: '2-digit',
  hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
})

function getPortalUrl() {
  try {
    const value = new URL(Deno.env.get('PORTAL_URL') ?? '')
    if (value.protocol !== 'https:' || value.username || value.password) return null
    return value
  } catch { return null }
}

async function matchesSecret(provided: string, expected: string) {
  if (!provided || !expected) return false
  const digest = async (value: string) => new Uint8Array(await crypto.subtle.digest('SHA-256', encode.encode(value)))
  const [left, right] = await Promise.all([digest(provided), digest(expected)])
  let difference = 0
  for (let index = 0; index < left.length; index++) difference |= left[index] ^ right[index]
  return difference === 0
}

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown> : {}
}

function escapeHtml(value: unknown) {
  return String(value ?? '—').replace(/[&<>"']/g, character =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[character]!)
}

type MailOrder = {
  id: string; student_id: string; room_number: string | null; floor_number: number | null
  unique_dorm_id: string | null; category: string; description: string; created_at: string
}

function renderOrder(order: MailOrder, name: string, portal: URL) {
  const category = Object.hasOwn(maintenanceCategories, order.category)
    ? maintenanceCategories[order.category as keyof typeof maintenanceCategories] : maintenanceCategories.other
  const timestamp = amman.format(new Date(order.created_at))
  const link = new URL(portal)
  link.hash = 'maintenance/' + order.id
  const section = (lang: 'en' | 'ar') => {
    const ar = lang === 'ar'
    const pairs = [
      [ar ? 'اسم الطالبة' : 'Student name', name],
      [ar ? 'معرّف السكن' : 'Dorm ID', order.unique_dorm_id],
      [ar ? 'الغرفة' : 'Room', order.room_number],
      [ar ? 'الطابق' : 'Floor', order.floor_number],
      [ar ? 'الفئة' : 'Category', category[lang]],
      [ar ? 'وقت الإرسال (عمّان)' : 'Submitted (Amman time)', timestamp],
    ]
    const rows = pairs.map(([label, value]) =>
      `<tr><th scope="row" style="text-align:${ar ? 'right' : 'left'};padding:6px 8px">${label}</th><td style="padding:6px 8px"><bdi>${escapeHtml(value)}</bdi></td></tr>`).join('')
    const html = `<section lang="${lang}" dir="${ar ? 'rtl' : 'ltr'}" style="background:#f5f1ff;padding:20px;margin:12px 0;border-radius:12px">
      <h2 style="color:#4c1d95;margin-top:0">${ar ? 'طلب صيانة جديد' : 'New maintenance order'}</h2>
      <table>${rows}</table><h3>${ar ? 'وصف المشكلة' : 'Issue description'}</h3>
      <p dir="auto">${escapeHtml(order.description).replace(/\r?\n/g, '<br>')}</p>
      <a href="${escapeHtml(link.href)}" style="color:#5b21b6;font-weight:bold">${ar ? 'عرض الطلب في البوابة' : 'Open order in portal'}</a>
    </section>`
    return { html, text: [...pairs.map(([label, value]) => `${label}: ${value ?? '—'}`), order.description, link.href].join('\n') }
  }
  const en = section('en')
  const ar = section('ar')
  return {
    subject: 'New maintenance order | طلب صيانة جديد',
    html: `<!doctype html><html lang="en"><body style="font-family:Arial,sans-serif;color:#211833"><main style="max-width:620px;margin:auto">${en.html}${ar.html}</main></body></html>`,
    text: en.text + '\n\n' + ar.text,
  }
}

function serverKey() {
  const keys = Deno.env.get('SUPABASE_SECRET_KEYS')
  const current = keys ? record(JSON.parse(keys)).default : undefined
  return typeof current === 'string' ? current : Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
}

export async function handleRequest(request: Request) {
  const portal = getPortalUrl()
  const origin = request.headers.get('origin')
  const cors = new Headers({ Vary: 'Origin' })
  if (origin && origin === portal?.origin) {
    cors.set('Access-Control-Allow-Origin', origin)
    cors.set('Access-Control-Allow-Methods', 'POST, OPTIONS')
    cors.set('Access-Control-Allow-Headers', 'authorization, apikey, content-type, x-client-info')
  }
  function reply(status: number, result: Record<string, unknown>) {
    const headers = new Headers(cors)
    headers.set('Content-Type', 'application/json')
    return new Response(JSON.stringify(result), { status, headers })
  }
  if (request.method === 'OPTIONS') return new Response(null, { status: origin === portal?.origin ? 204 : 403, headers: cors })
  if (request.method !== 'POST') return reply(405, { error: 'Method not allowed' })

  try {
    const webhook = await matchesSecret(request.headers.get('x-dorm-webhook-secret') ?? '',
      Deno.env.get('MAINTENANCE_WEBHOOK_SECRET') ?? '')
    const bearer = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1]
    if (!webhook && !bearer) return reply(401, { error: 'Unauthorized' })

    const url = Deno.env.get('SUPABASE_URL')
    const key = serverKey()
    if (!url || !key) return reply(503, { error: 'Supabase server configuration missing' })
    const admin = createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } })
    let caller: { id: string; role: string } | undefined
    if (!webhook) {
      const { data, error } = await admin.auth.getUser(bearer!)
      if (error || !data.user) return reply(401, { error: 'Unauthorized' })
      const actor = await admin.from('profiles').select('id, role, status').eq('id', data.user.id).maybeSingle()
      if (actor.error) throw actor.error
      if (actor.data?.status !== 'approved' || !['student', 'super_admin'].includes(actor.data.role)) return reply(403, { error: 'Forbidden' })
      caller = actor.data
    }

    let payload: Record<string, unknown>
    try {
      const raw = await request.text()
      if (raw.length > 64_000) return reply(413, { error: 'Payload too large' })
      payload = record(JSON.parse(raw))
    } catch { return reply(400, { error: 'Invalid JSON' }) }
    if (webhook && (payload.type !== 'INSERT' || payload.table !== 'maintenance_orders' || payload.schema !== 'public'
      || record(payload.record).status !== 'pending')) return reply(400, { error: 'Expected a pending maintenance order INSERT' })
    const orderId = webhook ? record(payload.record).id : payload.order_id
    if (typeof orderId !== 'string' || !uuid.test(orderId)) return reply(400, { error: 'Invalid order ID' })

    const { data: order, error } = await admin.from('maintenance_orders')
      .select('id, student_id, room_number, floor_number, unique_dorm_id, category, description, created_at')
      .eq('id', orderId).maybeSingle<MailOrder>()
    if (error) throw error
    if (!order || (caller?.role === 'student' && caller.id !== order.student_id)) return reply(404, { error: 'Order unavailable' })
    if (Date.now() - Date.parse(order.created_at) >= retryWindow) return reply(409, { error: 'The email delivery window has closed' })

    const resend = Deno.env.get('RESEND_API_KEY')?.trim()
    if (!resend) {
      console.info('Maintenance email skipped because RESEND_API_KEY is not configured.')
      return reply(200, { skipped: 'resend_not_configured' })
    }
    const from = Deno.env.get('MAINTENANCE_EMAIL_FROM')?.trim()
    if (!from || !portal) return reply(503, { error: 'Email sender or portal URL missing' })

    const student = await admin.from('profiles').select('full_name').eq('id', order.student_id).single()
    if (student.error) throw student.error
    const recipients = new Set<string>()
    const pageSize = 250
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await admin.from('profiles').select('id, email')
        .eq('status', 'approved').in('role', staffRoles).order('id').range(offset, offset + pageSize - 1)
      if (error) throw error
      for (const row of data) {
        const address = row.email?.trim().toLowerCase()
        if (address && emailAddress.test(address)) recipients.add(address)
      }
      if (data.length < pageSize) break
    }
    const template = renderOrder(order, student.data.full_name, portal)
    const addresses = [...recipients].sort()
    for (let offset = 0; offset < addresses.length; offset += batchSize) {
      const batch = addresses.slice(offset, offset + batchSize)
      const response = await fetch('https://api.resend.com/emails/batch', {
        method: 'POST',
        headers: { Authorization: 'Bearer ' + resend, 'Content-Type': 'application/json',
          'Idempotency-Key': `maintenance-submitted/${order.id}/${offset / batchSize}` },
        body: JSON.stringify(batch.map(address => ({ from, to: [address], ...template }))),
        signal: AbortSignal.timeout(10_000),
      })
      if (!response.ok) {
        console.error('Resend rejected a maintenance email batch.', { status: response.status, batch: offset / batchSize })
        return reply(502, { error: 'Email provider could not accept the request' })
      }
      await response.body?.cancel()
    }
    return reply(200, { sent: addresses.length })
  } catch {
    console.error('Maintenance email could not be processed.')
    return reply(500, { error: 'Email request failed' })
  }
}

if (import.meta.main) Deno.serve(handleRequest)


