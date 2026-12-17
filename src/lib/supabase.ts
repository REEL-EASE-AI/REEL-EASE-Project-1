import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

// Read before the client starts: once it has used a reset link it wipes the link from the address bar.
export const arrivedByRecoveryLink = typeof window !== 'undefined' && /(^|[#&?])type=recovery(&|$)/.test(`${window.location.hash}${window.location.search}`)

export const isSupabaseConfigured = Boolean(url && anon)

// Only the public anon key ever reaches the browser. RLS does the protecting.
export const supabase = isSupabaseConfigured ? createClient(url!, anon!) : null
