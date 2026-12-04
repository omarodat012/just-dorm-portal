import { ammanMinute } from './maintenance'
import { liveMode, supabase } from './supabase'
import type { Relationship, UserProfile, UserRole } from '../types/dorm'
import { newId } from './newId'
import { readPages } from './readPages'

export const billingStaff: readonly UserRole[] = ['super_admin', 'front_office', 'supervisor', 'owner']
export const terms = [1, 3, 4, 6, 12] as const
export const contractStates = ['active', 'expiring_soon', 'expired', 'pending_renewal'] as const
export type Method = 'cash' | 'cliq' | 'card_online'
export interface Resident {
  id: string
  full_name: string
  room_number: string
  floor_number: number
  unique_dorm_id: string
}
export interface Contract {
  student?: { full_name: string }
  id: string
  student_id: string
  dorm_id_snapshot: string
  room_number: string
  floor: number
  contract_start_date: string
  contract_end_date: string
  next_payment_due_date: string
  duration_months: number
  monthly_rate_jod: number
  amount_paid_jod: number
  last_payment_date: string | null
  notes: string | null
  updated_at: string
  created_at?: string
}
export interface Payment {
  guardian_relationship?: Relationship | null
  paid_by_user_id?: string
  id: string
  contract_id: string
  student_id: string
  duration_months: number
  amount_jod: number
  payment_method: Method
  payment_status: 'pending_confirmation' | 'completed' | 'rejected'
  gateway_provider: 'manual' | 'stripe_test_mode'
  gateway_transaction_id: string | null
  reference_note: string | null
  created_at: string
  confirmed_at: string | null
}
export interface BillingData {
  residents: Resident[]
  contracts: Contract[]
  payments: Payment[]
}
export interface ManualTerm {
  id: string
  resident: Resident
  previous?: Contract
  start: string
  end: string
  due: string
  months: number
  amount: number
  method: 'cash' | 'cliq'
  reference: string
  notes: string
}

export const todayAmman = () => ammanMinute(new Date()).slice(0, 10)
export function advanceMonths(day: string, months: number) {
  const date = new Date(day + 'T00:00:00Z')
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + months + 1, 0))
  last.setUTCDate(Math.min(date.getUTCDate(), last.getUTCDate()))
  return last.toISOString().slice(0, 10)
}
export function statusOf(contract: Contract, pending: boolean, today: string) {
  if (pending) return 'pending_renewal'
  return expiryOf(contract.contract_end_date, today)
}
export function expiryOf(end: string, today: string) {
  const days = (Date.parse(end) - Date.parse(today)) / 86400000
  return days < 0 ? 'expired' : days <= 14 ? 'expiring_soon' : 'active'
}
export function quote(contract: Contract, months: number) {
  return Math.max(0.01, Math.round((Math.round(contract.monthly_rate_jod * 1e6) * months) / 10000) / 100)
}
export function extensionDate(date: string, months: number) {
  const today = todayAmman()
  return advanceMonths(date < today ? today : date, months)
}

const previewContracts: Contract[] = []
const previewPayments: Payment[] = []
function previewResident(p: Pick<UserProfile, 'id' | 'name' | 'room' | 'floor' | 'dormId'>): Resident {
  return {
    id: p.id,
    full_name: p.name,
    room_number: p.room!,
    floor_number: Number(p.floor),
    unique_dorm_id: p.dormId!,
  }
}
export async function readBilling(
  actor: UserProfile,
  demoResidents: UserProfile[],
  studentId?: string,
  includeRoster = !studentId,
): Promise<BillingData> {
  const staff = billingStaff.includes(actor.role)
  if (actor.status !== 'approved' || (!staff && actor.role !== 'student' && actor.role !== 'guardian')) throw new Error('Forbidden')
  const linked = actor.role === 'guardian' ? actor.linkedResidents ?? [] : []
  const canRead = (id: string) => (!studentId || id === studentId) &&
    (staff || (actor.role === 'student' && id === actor.id) || linked.some(s => s.id === id))
  const ownResidents = actor.role === 'student' ? [previewResident(actor)] : linked.map(previewResident)
  if (!liveMode)
    return {
      residents: staff && includeRoster ? demoResidents.filter(p => p.role === 'student' && p.status === 'approved').map(previewResident) : ownResidents,
      contracts: previewContracts.filter((c) => canRead(c.student_id)),
      payments: previewPayments.filter((p) => canRead(p.student_id)),
    }
  const client = supabase!
  const [contracts, payments, residents] = await Promise.all([
    readPages<Contract>((a, b) => {
      let query = client
        .from('student_contracts')
        .select('*,student:profiles!student_contracts_student_id_fkey(full_name)')
      if (studentId) query = query.eq('student_id', studentId)
      return query.order('id').range(a, b).returns<Contract[]>()
    }),
    readPages<Payment>((a, b) => {
      let query = client
        .from('contract_payments')
        .select('*')
      if (studentId) query = query.eq('student_id', studentId)
      return query.order('created_at', { ascending: false }).order('id').range(a, b).returns<Payment[]>()
    }),
    staff && includeRoster
      ? readPages<Resident>((a, b) =>
          client
            .from('profiles')
            .select('id,full_name,room_number,floor_number,unique_dorm_id')
            .eq('role', 'student')
            .eq('status', 'approved')
            .order('id')
            .range(a, b)
            .returns<Resident[]>(),
        )
      : ownResidents,
  ])
  return { contracts, payments, residents }
}

export async function recordTerm(actor: UserProfile, term: ManualTerm) {
  if (actor.status !== 'approved' || !billingStaff.includes(actor.role)) throw new Error('Forbidden')
  if (liveMode) {
    const { error } = await supabase!.rpc('record_contract_term', {
      p_id: term.id,
      p_student: term.resident.id,
      p_start: term.start,
      p_end: term.end,
      p_due: term.due,
      p_months: term.months,
      p_amount: term.amount,
      p_method: term.method,
      p_reference: term.reference || null,
      p_notes: term.notes || null,
      p_version: term.previous?.updated_at ?? null,
    })
    if (error) throw error
    return
  }
  if (previewPayments.some((p) => p.id === term.id)) return
  const index = previewContracts.findIndex((c) => c.student_id === term.resident.id)
  if (previewContracts[index]?.updated_at !== term.previous?.updated_at) throw new Error('Contract changed')
  const now = new Date().toISOString()
  const c: Contract = {
    id: term.previous?.id ?? newId(),
    student_id: term.resident.id,
    dorm_id_snapshot: term.previous?.dorm_id_snapshot ?? term.resident.unique_dorm_id,
    floor: term.previous?.floor ?? term.resident.floor_number,
    room_number: term.previous?.room_number ?? term.resident.room_number,
    contract_start_date: term.start,
    contract_end_date: term.end,
    next_payment_due_date: term.due,
    duration_months: term.months,
    monthly_rate_jod: Number((term.amount / term.months).toFixed(6)),
    amount_paid_jod: term.amount,
    last_payment_date: now,
    notes: term.notes,
    updated_at: now,
    created_at: term.previous?.created_at ?? now,
  }
  if (index < 0) previewContracts.push(c)
  else previewContracts[index] = c
  previewPayments.unshift({
    id: term.id,
    contract_id: c.id,
    student_id: c.student_id,
    paid_by_user_id: c.student_id,
    duration_months: term.months,
    amount_jod: term.amount,
    payment_method: term.method,
    payment_status: 'completed',
    gateway_provider: 'manual',
    gateway_transaction_id: null,
    reference_note: term.reference,
    created_at: now,
    confirmed_at: now,
  })
}

function extendPreview(payment: Payment) {
  const i = previewContracts.findIndex((c) => c.id === payment.contract_id)
  const c = previewContracts[i]
  previewContracts[i] = {
    ...c,
    contract_end_date: extensionDate(c.contract_end_date, payment.duration_months),
    next_payment_due_date: extensionDate(c.next_payment_due_date, payment.duration_months),
    amount_paid_jod: payment.amount_jod,
    duration_months: payment.duration_months,
    last_payment_date: payment.confirmed_at,
    updated_at: payment.confirmed_at!,
  }
}

export async function renew(
  actor: UserProfile,
  c: Contract,
  id: string,
  months: number,
  method: Method,
  reference: string,
) {
  const link = actor.role === 'guardian' ? actor.linkedResidents?.find(s=>s.id===c.student_id) : undefined
  if (actor.status !== 'approved' || (!link && (actor.role !== 'student' || actor.id !== c.student_id)))
    throw new Error('Forbidden')
  const amount = quote(c, months)
  if (liveMode) {
    const { error } = await supabase!
      .from('contract_payments')
      .insert({
        id,
        contract_id: c.id,
        duration_months: months,
        amount_jod: amount,
        payment_method: method,
        reference_note: method === 'card_online' ? null : reference || null,
      })
    if (!error) return
    if (error.code === '23505') {
      const existing = await supabase!.from('contract_payments').select('id').eq('id', id).maybeSingle()
      if (existing.data) return
    }
    throw error
  }
  if (previewPayments.some((p) => p.id === id)) return
  if (previewPayments.some((p) => p.contract_id === c.id && p.payment_status === 'pending_confirmation'))
    throw new Error('Pending renewal')
  const card = method === 'card_online'
  const now = new Date().toISOString()
  const p: Payment = {
    id,
    contract_id: c.id,
    student_id: c.student_id,
    paid_by_user_id:actor.id, guardian_relationship:link?.relationship,
    duration_months: months,
    amount_jod: amount,
    payment_method: method,
    payment_status: card ? 'completed' : 'pending_confirmation',
    gateway_provider: card ? 'stripe_test_mode' : 'manual',
    gateway_transaction_id: card ? 'mock_' + newId() : null,
    reference_note: card ? null : reference,
    created_at: now,
    confirmed_at: card ? now : null,
  }
  previewPayments.unshift(p)
  if (card) extendPreview(p)
}

export async function decidePayment(actor: UserProfile, id: string, decision: 'completed' | 'rejected') {
  if (actor.status !== 'approved' || !billingStaff.includes(actor.role)) throw new Error('Forbidden')
  if (liveMode) {
    const { error } = await supabase!
      .from('contract_payments')
      .update({ payment_status: decision })
      .eq('id', id)
      .eq('payment_status', 'pending_confirmation')
      .select('id')
      .single()
    if (error) throw error
    return
  }
  const index = previewPayments.findIndex((p) => p.id === id && p.payment_status === 'pending_confirmation')
  if (index < 0) throw new Error('Already reviewed')
  const p = { ...previewPayments[index], payment_status: decision, confirmed_at: new Date().toISOString() }
  previewPayments[index] = p
  if (decision === 'completed') extendPreview(p)
}
