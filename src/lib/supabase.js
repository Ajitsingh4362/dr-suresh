import { createClient } from '@supabase/supabase-js'
import { netFetch } from './net'

export const SUPABASE_URL = import.meta.env.VITE_SUPABASE_URL || 'https://scihrslohphuakyczrkv.supabase.co'
export const SUPABASE_ANON_KEY = import.meta.env.VITE_SUPABASE_ANON_KEY || 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InNjaWhyc2xvaHBodWFreWN6cmt2Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODQ0NTY1NjAsImV4cCI6MjEwMDAzMjU2MH0.v3sAY8Gm6N94h1MdzQabHevm7Fy8COEKLgUsX74LKBs'

export const supabase = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { global: { fetch: netFetch } })

export const NOTIFIER_URL = import.meta.env.VITE_NOTIFIER_URL || 'https://dr-suresh-whatsapp.onrender.com'

// Headers for admin calls to the WhatsApp service. The service only acts for
// a logged-in admin, so the admin's current Supabase login token goes with
// every request. A token that expires within a minute is renewed first.
export async function notifierHeaders({ forceRefresh = false } = {}) {
  let { data } = await supabase.auth.getSession()
  let session = data?.session
  const expiresSoon = session?.expires_at && session.expires_at * 1000 - Date.now() < 60 * 1000
  if (session && (forceRefresh || expiresSoon)) {
    const refreshed = await supabase.auth.refreshSession()
    if (refreshed.data?.session) session = refreshed.data.session
  }
  const token = session?.access_token
  return token
    ? { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` }
    : { 'Content-Type': 'application/json' }
}

// fetch() to the WhatsApp service as the logged-in admin. If the service says
// the login token is invalid/expired (401), renew the token once and retry —
// so a long-open admin tab doesn't make messages fail.
export async function notifierFetch(path, options = {}) {
  const url = path.startsWith('http') ? path : `${NOTIFIER_URL}${path}`
  let res = await fetch(url, { ...options, headers: { ...(options.headers || {}), ...(await notifierHeaders()) } })
  if (res.status === 401) {
    res = await fetch(url, { ...options, headers: { ...(options.headers || {}), ...(await notifierHeaders({ forceRefresh: true })) } })
  }
  return res
}

export const ADMIN_PASSWORD = import.meta.env.VITE_ADMIN_PASSWORD || 'UshaDental@2026'
export const ADMIN_PHONE = (import.meta.env.VITE_ADMIN_PHONE || '918987367274').replace(/[^\d]/g, '')
