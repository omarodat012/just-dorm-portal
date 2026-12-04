import { useCallback, useEffect, useRef, useState } from 'react'
import { liveMode, supabase } from './supabase'
import { ProfileReadError, readData, readProfile } from './dormData'
import { useAuthSession } from './authSession'
import type { UserProfile } from '../types/dorm'

type Snapshot = { profile: UserProfile; data?: Awaited<ReturnType<typeof readData>>; failed?: boolean }

export function useLivePortal() {
  const { userId, recovery } = useAuthSession()
  const portalUserId = recovery === 'idle' ? userId : null
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [failedUser, setFailedUser] = useState<string>()
  const requestSync = useRef<() => void>(() => {})
  const refresh = useCallback(() => requestSync.current(), [])
  useEffect(() => {
    const client = supabase
    if (!portalUserId || !client) { setSnapshot(undefined); setFailedUser(undefined); return }
    let current = true
    let running = false
    let queued = false
    let eventTimer: number | undefined
    async function sync() {
      if (!current) return
      if (running) { queued = true; return }
      running = true
      try {
        const profile = await readProfile(portalUserId!)
        if (!current) return
        setFailedUser(undefined)
        setSnapshot(previous => ({ profile, data: previous?.profile.id === profile.id
          && previous.profile.role === profile.role && profile.status === 'approved' ? previous.data : undefined }))
        if (profile.status !== 'approved') return
        try {
          const data = await readData(profile)
          if (current) setSnapshot({ profile, data })
        } catch {
          if (current) setSnapshot(previous => ({ ...previous, profile, failed: true }))
        }
      } catch (error) {
        if (current) {
          const retryable = error instanceof ProfileReadError && error.retryable
          // Returning from a system picker refetches the profile. Keep the last
          // verified snapshot for this session while a transient failure resolves.
          setSnapshot(previous => retryable && previous && previous.profile.role !== 'guardian' && previous.profile.id === portalUserId ? { ...previous, failed: true } : undefined)
          setFailedUser(portalUserId!)
        }
      } finally {
        running = false
        if (queued) { queued = false; void sync() }
      }
    }
    function onFocus() { void sync() }
    function onChange() {
      if (eventTimer !== undefined) return
      eventTimer = window.setTimeout(() => { eventTimer = undefined; void sync() }, 100)
    }
    requestSync.current = onFocus
    void sync()
    const channel = client.channel('dorm-maintenance-' + portalUserId)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'maintenance_orders' }, onChange)
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'order_timeline' }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'guardian_student_links', filter: 'guardian_id=eq.' + portalUserId }, onChange)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'notifications', filter: 'user_id=eq.' + portalUserId }, onChange)
      .subscribe(status => { if (status === 'SUBSCRIBED') onChange() })
    const timer = window.setInterval(onFocus, 15_000)
    window.addEventListener('focus', onFocus)
    return () => {
      current = false
      requestSync.current = () => {}
      window.clearTimeout(eventTimer)
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
      void client.removeChannel(channel)
    }
  }, [portalUserId])
  const verifiedSnapshot = portalUserId && snapshot?.profile.id === portalUserId ? snapshot : undefined
  return {
    userId, recovery, snapshot: verifiedSnapshot, refresh,
    error: liveMode && (!supabase || Boolean(portalUserId && failedUser === portalUserId && !verifiedSnapshot)),
  }
}


