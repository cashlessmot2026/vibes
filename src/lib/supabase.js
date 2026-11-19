import { createClient } from '@supabase/supabase-js'
import { SUPABASE_URL, SUPABASE_KEY } from '../config'

const TOKEN_KEY = 'sav-admin-session'

export function getAdminSession() {
  try {
    const s = JSON.parse(localStorage.getItem(TOKEN_KEY))
    if (s?.token && new Date(s.expires_at) > new Date()) return s
  } catch { /* sin storage */ }
  return null
}

export function setAdminSession(s) {
  try { s ? localStorage.setItem(TOKEN_KEY, JSON.stringify(s)) : localStorage.removeItem(TOKEN_KEY) } catch { /* noop */ }
}

const CLIENT_KEY = 'sav-client-session'

export function getClientSession() {
  try {
    const s = JSON.parse(localStorage.getItem(CLIENT_KEY))
    if (s?.token && new Date(s.expires_at) > new Date()) return s
  } catch { /* sin storage */ }
  return null
}

export function setClientSession(s) {
  try { s ? localStorage.setItem(CLIENT_KEY, JSON.stringify(s)) : localStorage.removeItem(CLIENT_KEY) } catch { /* noop */ }
}

// Añade el token del personal y/o del cliente (si hay sesión) a cada petición; RLS y las funciones lo validan en Supabase.
const fetchWithTokens = (url, opts = {}) => {
  const a = getAdminSession()
  const c = getClientSession()
  if (!a && !c) return fetch(url, opts)
  const headers = new Headers(opts.headers)
  if (a) headers.set('x-admin-token', a.token)
  if (c) headers.set('x-client-token', c.token)
  return fetch(url, { ...opts, headers })
}

export const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
  global: { fetch: fetchWithTokens }
})
