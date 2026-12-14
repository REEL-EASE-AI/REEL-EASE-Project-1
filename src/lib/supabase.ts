import { createClient } from '@supabase/supabase-js'

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined

export const isSupabaseConfigured = Boolean(url && anon)

// Only the public anon key ever reaches the browser. RLS does the protecting.
export const supabase = isSupabaseConfigured ? createClient(url!, anon!) : null
