import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL?.trim()
const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()
export const liveMode = Boolean(url || key)

function connect() {
  if (!url || !key) return null
  try { return createClient(url, key, { auth: { skipAutoInitialize: true } }) } catch { return null }
}
export const supabase = connect()


