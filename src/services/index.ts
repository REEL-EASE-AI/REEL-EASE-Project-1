import { isSupabaseConfigured } from '../lib/supabase'
import { demoBackend } from './demoService'
import { supabaseBackend } from './supabaseService'
import type { Backend } from './types'

export const backend: Backend = isSupabaseConfigured ? supabaseBackend : demoBackend
export { ServiceError } from './types'
