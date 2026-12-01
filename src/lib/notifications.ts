import { Capacitor, registerPlugin, type PluginListenerHandle } from '@capacitor/core'
import { liveMode, supabase } from './supabase'

export type PushPlatform = 'web' | 'android' | 'ios'
type NativePlatform = Exclude<PushPlatform, 'web'>

const availability = registerPlugin<{ check(): Promise<{ configured: boolean }> }>('PortalPushAvailability')

function nativePushPlatform(): NativePlatform | undefined {
  if (!Capacitor.isNativePlatform() || !Capacitor.isPluginAvailable('PushNotifications')) return
  const platform = Capacitor.getPlatform()
  if (platform === 'android' || platform === 'ios') return platform
}

async function nativePushReady(platform: NativePlatform) {
  if (platform === 'ios') return true
  return Capacitor.isPluginAvailable('PortalPushAvailability') && (await availability.check()).configured
}

export async function registerPushToken(platform: PushPlatform, value: string, expectedUserId?: string): Promise<'registered' | 'demo'> {
  const token = value.trim()
  if (!token || new TextEncoder().encode(token).byteLength > 2048) throw new Error('Invalid push token')
  if (!liveMode) return 'demo'
  if (!supabase) throw new Error('Supabase is unavailable')
  const { data: { user }, error: userError } = await supabase.auth.getUser()
  if (userError) throw userError
  if (!user || (expectedUserId && user.id !== expectedUserId)) throw new Error('Session changed before push registration')
  const { error } = await supabase.from('device_tokens').upsert({ user_id: user.id, platform, token }, {
    onConflict: 'platform,token',
  })
  if (error) throw error
  return 'registered'
}

export async function unregisterPushToken(platform: PushPlatform, value: string, expectedUserId?: string): Promise<void> {
  if (!liveMode) return
  if (!supabase) throw new Error('Supabase is unavailable')
  const { data: { user }, error: userError } = await supabase.auth.getUser()
  if (userError) throw userError
  if (!user || (expectedUserId && user.id !== expectedUserId)) throw new Error('Session changed before push token removal')
  const { error } = await supabase.from('device_tokens').delete()
    .eq('user_id', user.id).eq('platform', platform).eq('token', value.trim())
  if (error) throw error
}

function tokenKey(userId: string, platform: NativePlatform) {
  return 'just.push.' + platform + '.' + userId
}
function cachedToken(key: string) {
  try { return localStorage.getItem(key) } catch { return null }
}
function cacheToken(key: string, value: string | null) {
  try {
    if (value) localStorage.setItem(key, value)
    else localStorage.removeItem(key)
  } catch { /* Registration still works when local storage is unavailable. */ }
}

let nativeRegistration: { userId: string; stop: () => void; drain: () => Promise<void>; tokens: Set<string> } | undefined

/** Start after the live profile is approved. Attach callbacks before invoking native registration. */
export function watchNativePush(userId: string) {
  const platform = nativePushPlatform()
  if (!platform || !supabase) return
  const key = tokenKey(userId, platform)
  const saved = cachedToken(key)
  const tokens = new Set(saved ? [saved] : [])
  const handles: PluginListenerHandle[] = []
  let active = true
  let save = Promise.resolve()
  function stop() {
    active = false
    for (const handle of handles.splice(0)) void handle.remove().catch(() => {})
  }
  const registration = { userId, stop, tokens, drain: () => save }
  nativeRegistration = registration

  void (async () => {
    if (!await nativePushReady(platform) || !active) return
    const { PushNotifications } = await import('@capacitor/push-notifications')
    if (!active) return
    const tokenListener = await PushNotifications.addListener('registration', ({ value }) => {
      if (!active) return
      save = save.then(async () => {
        if (!active) return
        // Track the token even if the request commits but its response is lost.
        const token = value.trim()
        tokens.add(token)
        await registerPushToken(platform, token, userId)
        cacheToken(key, token)
        for (const previous of tokens) {
          if (previous === token) continue
          await unregisterPushToken(platform, previous, userId)
          tokens.delete(previous)
        }
      }).catch(() => { console.warn('Unable to save the native push token.') })
    })
    if (!active) { await tokenListener.remove(); return }
    handles.push(tokenListener)
    const errorListener = await PushNotifications.addListener('registrationError', () => {
      if (active) console.warn('Native push registration failed.')
    })
    if (!active) { await errorListener.remove(); return }
    handles.push(errorListener)
    let { receive } = await PushNotifications.checkPermissions()
    if (!active) return
    if (receive === 'prompt' || receive === 'prompt-with-rationale') {
      ({ receive } = await PushNotifications.requestPermissions())
    }
    if (active && receive === 'granted') await PushNotifications.register()
  })().catch(() => { if (active) console.warn('Native push setup is unavailable.') })

  return () => {
    stop()
    if (nativeRegistration === registration) nativeRegistration = undefined
  }
}

/** Remove the account binding while the current session still has deletion access. */
export async function clearNativePushOnSignOut(userId: string) {
  const platform = nativePushPlatform()
  if (!platform) return
  const key = tokenKey(userId, platform)
  const registration = nativeRegistration?.userId === userId ? nativeRegistration : undefined
  registration?.stop()
  await registration?.drain()
  const saved = cachedToken(key)
  const tokens = new Set(registration?.tokens)
  if (saved) tokens.add(saved)
  try {
    for (const token of tokens) await unregisterPushToken(platform, token, userId)
    cacheToken(key, null)
  } catch {
    console.warn('Unable to remove the saved push binding during sign-out.')
  }
  try {
    if (await nativePushReady(platform)) {
      const { PushNotifications } = await import('@capacitor/push-notifications')
      await PushNotifications.unregister()
    }
  } catch {
    console.warn('Unable to unregister native push during sign-out.')
  }
}

