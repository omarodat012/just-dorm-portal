import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { previewProfile, usePortal } from '../state'
import type { Relationship, UserProfile } from '../types/dorm'
import { liveMode, supabase } from '../lib/supabase'

interface Application {
  id: string
  name: string
  email: string
  relationship: Relationship
  identifier: string
}
async function staffQueue() {
  const requests: Application[] = [],
    students: UserProfile[] = []
  const size = 250
  for (let offset = 0; ; offset += size) {
    const { data, error } = await supabase!
      .from('guardian_student_links')
      .select(
        'id,relationship,requested_student_identifier,applicant:profiles!guardian_student_links_guardian_id_fkey(full_name,email)',
      )
      .eq('status', 'pending')
      .order('created_at')
      .order('id')
      .range(offset, offset + size - 1)
      .returns<
        {
          id: string
          relationship: Relationship
          requested_student_identifier: string
          applicant: { full_name: string; email: string }
        }[]
      >()
    if (error) throw error
    requests.push(
      ...data.map((r) => ({
        id: r.id,
        name: r.applicant.full_name,
        email: r.applicant.email,
        relationship: r.relationship,
        identifier: r.requested_student_identifier,
      })),
    )
    if (data.length < size) break
  }
  if (requests.length)
    for (let offset = 0; ; offset += size) {
      const { data, error } = await supabase!
        .from('profiles')
        .select('id,full_name,email,unique_dorm_id,room_number,floor_number')
        .eq('role', 'student')
        .eq('status', 'approved')
        .order('full_name')
        .order('id')
        .range(offset, offset + size - 1)
      if (error) throw error
      students.push(
        ...data.map((s): UserProfile => ({
          id: s.id,
          name: s.full_name,
          email: s.email,
          dormId: s.unique_dorm_id,
          room: s.room_number,
          floor: String(s.floor_number),
          status: 'approved',
          role: 'student',
        })),
      )
      if (data.length < size) break
    }
  return { requests, students }
}

export function GuardianApprovals() {
  const { t, i18n } = useTranslation()
  const { registrations } = usePortal()
  const [queue, setQueue] = useState<Awaited<ReturnType<typeof staffQueue>>>()
  const [revision, setRevision] = useState(0)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!liveMode) return
    let current = true
    setFailed(false)
    staffQueue()
      .then((q) => {
        if (current) setQueue(q)
      })
      .catch(() => {
        if (current) setFailed(true)
      })
    return () => {
      current = false
    }
  }, [revision])
  const data = liveMode
    ? queue
    : {
        requests: registrations
          .filter((p) => p.role === 'guardian' && p.status === 'pending')
          .map((p) => ({
            id: p.id,
            name: p.name,
            email: p.email,
            relationship: p.relationship!,
            identifier: p.requestedIdentifier!,
          })),
        students: [
          previewProfile('student', i18n.language === 'ar'),
          ...registrations.filter((p) => p.role === 'student' && p.status === 'approved'),
        ],
      }
  return (
    <section className="panel">
      <div className="panel-heading">
        <h2>{t('guardian.approvals')}</h2>
        <button className="text-btn" onClick={() => setRevision((n) => n + 1)}>
          {t('refreshStatus')}
        </button>
      </div>
      {failed ? (
        <p role="alert">{t('connectionError')}</p>
      ) : data?.requests.length ? (
        data.requests.map((r) => (
          <Review
            key={r.id}
            application={r}
            students={data.students}
            refresh={() => setRevision((n) => n + 1)}
          />
        ))
      ) : (
        <p className="panel-message">{t(data ? 'guardian.empty' : 'loading')}</p>
      )}
    </section>
  )
}

function Review({
  application: a,
  students,
  refresh,
}: {
  application: Application
  students: UserProfile[]
  refresh: () => void
}) {
  const { t } = useTranslation()
  const { reviewGuardian } = usePortal()
  const matches = students.filter((s) =>
    [s.email, s.dormId].some((v) => v?.toLowerCase() === a.identifier.trim().toLowerCase()),
  )
  const [selected, select] = useState(matches.length === 1 ? matches[0].id : '')
  const [busy, setBusy] = useState(false),
    [failed, setFailed] = useState(false)
  const student = students.find((s) => s.id === selected)
  async function review(approve: boolean) {
    if (busy || (approve && !student)) return
    setBusy(true)
    setFailed(false)
    try {
      await reviewGuardian(a.id, approve ? 'approved' : 'rejected', approve ? student : undefined)
      refresh()
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }
  return (
    <article className="approval-record guardian-review">
      <h3>{a.name}</h3>
      <p>
        <bdi>{a.email}</bdi> · {t('guardian.' + a.relationship)}
      </p>
      <p>
        {t('guardian.identifier')} · <bdi>{a.identifier}</bdi>
      </p>
      <label>
        {t('guardian.verify')}
        <select value={selected} onChange={(e) => select(e.target.value)}>
          <option value="">{t('guardian.choose')}</option>
          {students.map((s) => (
            <option key={s.id} value={s.id}>
              {s.name} · {s.dormId} · {s.email}
            </option>
          ))}
        </select>
      </label>
      {student && (
        <p className="helper">
          {student.name} · <bdi>{student.dormId}</bdi> · {t('roomWithNumber', { room: student.room })} ·{' '}
          {t('floor')} {student.floor}
        </p>
      )}
      <div className="button-row">
        <button className="primary" disabled={busy || !student} onClick={() => void review(true)}>
          {t('guardian.link')}
        </button>
        <button className="text-btn" disabled={busy} onClick={() => void review(false)}>
          {t('reject')}
        </button>
      </div>
      {failed && <p role="alert">{t('actionError')}</p>}
    </article>
  )
}
