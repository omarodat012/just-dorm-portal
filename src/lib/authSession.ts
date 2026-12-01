import { useSyncExternalStore } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'

type Recovery = 'idle' | 'checking' | 'ready' | 'completed' | 'expired'
const recoveryKey = 'just.passwordRecovery'
const credentialFields = ['type', 'code', 'flow_id', 'token_hash', 'access_token', 'refresh_token', 'expires_at',
  'expires_in', 'token_type', 'provider_token', 'provider_refresh_token', 'error', 'error_code', 'error_description']

function callbackParameters() {
  const url = new URL(window.location.href)
  const params = new URLSearchParams(url.hash.slice(1))
  url.searchParams.forEach((value, key) => params.set(key, value))
  return params
}

function sessionKey(session: Session | null) {
  if (!session) return null
  try {
    const claims = JSON.parse(atob(session.access_token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')))
    return typeof claims.session_id === 'string' ? session.user.id + ':' + claims.session_id : null
  } catch { return null }
}

function saveRecovery(key: string | null) {
  try {
    if (key) sessionStorage.setItem(recoveryKey, key)
    else sessionStorage.removeItem(recoveryKey)
  } catch { /* The current tab still supports recovery without session storage. */ }
}
function savedRecovery() {
  try { return sessionStorage.getItem(recoveryKey) } catch { return null }
}

const callback = callbackParameters()
const isRecoveryLink = callback.get('type') === 'recovery' || callback.get('error_code') === 'otp_expired'
const codeCallback = callback.has('code')
const tokenHash = isRecoveryLink ? callback.get('token_hash') : null
let recoverySession: string | null = null
let state: { userId: string | null | undefined; recovery: Recovery } = {
  userId: supabase ? undefined : null,
  recovery: supabase && (isRecoveryLink || codeCallback) ? 'checking' : 'idle',
}
const listeners = new Set<() => void>()
function update(userId: typeof state.userId, recovery: Recovery) {
  if (state.userId === userId && state.recovery === recovery) return
  state = { userId, recovery }
  listeners.forEach(listener => listener())
}
function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

function clearCallbackUrl() {
  const url = new URL(window.location.href)
  credentialFields.forEach(field => url.searchParams.delete(field))
  url.hash = 'reset-password'
  window.history.replaceState(window.history.state, '', url)
}

function expireRecovery() {
  if (state.recovery !== 'checking') return
  clearCallbackUrl()
  update(state.userId, 'expired')
}

if (supabase) {
  const client = supabase
  // Start initialization and attach the listener in the same turn, before React mounts.
  const initializing = client.auth.initialize()
  client.auth.onAuthStateChange((event, session) => {
    const userId = session?.user.id ?? null
    const key = sessionKey(session)
    if (event === 'PASSWORD_RECOVERY' && session) {
      recoverySession = key
      saveRecovery(key)
      clearCallbackUrl()
      update(userId, 'ready')
    } else if (event === 'SIGNED_OUT') {
      recoverySession = null
      saveRecovery(null)
      update(null, state.recovery === 'ready' || state.recovery === 'completed' ? 'expired' : state.recovery)
    } else if ((state.recovery === 'ready' || state.recovery === 'completed') && (!session || state.userId !== userId || (recoverySession && recoverySession !== key))) {
      saveRecovery(null)
      recoverySession = null
      update(userId, 'expired')
    } else if (state.recovery === 'idle' && key && savedRecovery() === key) {
      recoverySession = key
      update(userId, 'ready')
    } else if (state.recovery === 'idle' && key && savedRecovery() === 'completed:' + key) {
      recoverySession = key
      update(userId, 'completed')
    } else if (state.recovery === 'checking' && event === 'SIGNED_IN' && codeCallback && !isRecoveryLink
      && !callbackParameters().has('code')) {
      update(userId, 'idle')
    } else {
      update(userId, state.recovery)
    }
  })

  // A token-hash email template needs an explicit exchange. A bare recovery route never grants access.
  void (async () => {
    const { error } = await initializing
    if (tokenHash && !callback.has('error') && !callback.has('error_code')) {
      const verified = await client.auth.verifyOtp({ type: 'recovery', token_hash: tokenHash })
      if (verified.error) expireRecovery()
    } else if (error || callback.has('error') || callback.has('error_code') ||
      (!callback.has('access_token') && !codeCallback) || (codeCallback && callbackParameters().has('code'))) {
      expireRecovery()
    }
  })().catch(expireRecovery)
}

export function useAuthSession() {
  return useSyncExternalStore(subscribe, () => state)
}

export function confirmRecoveredPassword() {
  if (state.recovery !== 'ready') return
  saveRecovery(recoverySession ? 'completed:' + recoverySession : null)
  update(state.userId, 'completed')
}

export function finishRecovery() {
  recoverySession = null
  saveRecovery(null)
  update(state.userId, 'idle')
}


