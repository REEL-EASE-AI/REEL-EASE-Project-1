import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react'
import { useAuth } from '../../app/AuthProvider'
import { useStore } from '../../app/DataProvider'
import { normaliseOra, type OraAccount, type Sensitivity } from '../../../supabase/functions/_shared/ora'
import type { VoiceGender } from './voiceGender'

export * from '../../../supabase/functions/_shared/ora'

// ---------------------------------------------------------------------------------------------------------------------
// Settings that belong to this device
// ---------------------------------------------------------------------------------------------------------------------

/**
 * What differs from one computer to the next: whether it may use the microphone, which voices it has and how they are
 * set, and whether it speaks. Kept in this browser. Everything else (permissions, language, style, retention) follows the
 * account and is saved with it, because the server needs to know some of it.
 */
export interface OraDevice {
  /** The master switch for this device: when off, nothing here listens, dictates or tests the microphone. */
  micAllowed: boolean
  /** The speech voice, by its id in this browser. Empty means the best one for the reply language. */
  voiceURI: string
  /** Which kind of voice is used when none is chosen by name. Worked out from the voices' names (voiceGender.ts), so it is a best guess. */
  voiceGender: VoiceGender
  rate: number
  pitch: number
  volume: number
  readAloud: boolean
  spokenConfirmations: boolean
  spokenUpdates: boolean
  soundEffects: boolean
}

export const DEFAULT_DEVICE: OraDevice = {
  micAllowed: true, voiceURI: '', voiceGender: 'female', rate: 1, pitch: 1, volume: 1,
  readAloud: false, spokenConfirmations: false, spokenUpdates: false, soundEffects: false,
}

export const RATE_RANGE = { min: 0.5, max: 2, step: 0.1 } as const
export const PITCH_RANGE = { min: 0.5, max: 1.5, step: 0.1 } as const

const clampNum = (v: unknown, min: number, max: number, fallback: number) => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback
  return Math.min(max, Math.max(min, Math.round(n * 100) / 100))
}
const flag = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback)

export function normaliseDevice(raw: unknown): OraDevice {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  const d = DEFAULT_DEVICE
  return {
    micAllowed: flag(r.micAllowed, d.micAllowed),
    voiceURI: typeof r.voiceURI === 'string' ? r.voiceURI.slice(0, 300) : '',
    voiceGender: r.voiceGender === 'male' ? 'male' : 'female',
    rate: clampNum(r.rate, RATE_RANGE.min, RATE_RANGE.max, d.rate),
    pitch: clampNum(r.pitch, PITCH_RANGE.min, PITCH_RANGE.max, d.pitch),
    volume: clampNum(r.volume, 0, 1, d.volume),
    readAloud: flag(r.readAloud, d.readAloud),
    spokenConfirmations: flag(r.spokenConfirmations, d.spokenConfirmations),
    spokenUpdates: flag(r.spokenUpdates, d.spokenUpdates),
    soundEffects: flag(r.soundEffects, d.soundEffects),
  }
}

const deviceKey = (userId: string) => `taskflow.ora.device.${userId}`
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())
const subscribe = (cb: () => void) => { listeners.add(cb); return () => void listeners.delete(cb) }
const cache = new Map<string, { raw: string; value: OraDevice }>()

/** This device's settings for this person. The same object is handed back until something changes, as React needs. */
export function readOraDevice(userId: string | undefined): OraDevice {
  if (!userId) return DEFAULT_DEVICE
  let raw = ''
  try { raw = localStorage.getItem(deviceKey(userId)) ?? '' } catch { /* private mode: the defaults are used */ }
  const hit = cache.get(userId)
  if (hit && hit.raw === raw) return hit.value
  let parsed: unknown = null
  try { parsed = raw ? JSON.parse(raw) : null } catch { /* a damaged value is ignored */ }
  const value = normaliseDevice(parsed)
  cache.set(userId, { raw, value })
  return value
}

export function writeOraDevice(userId: string, patch: Partial<OraDevice>) {
  const next = normaliseDevice({ ...readOraDevice(userId), ...patch })
  try { localStorage.setItem(deviceKey(userId), JSON.stringify(next)) } catch { /* private mode: it lasts until the page is closed */ }
  cache.delete(userId)
  emit()
}

/** This device's ORA settings, and a way to change them. */
export function useOraDevice() {
  const { user } = useAuth()
  const id = user?.id
  const device = useSyncExternalStore(subscribe, () => readOraDevice(id))
  const set = useCallback((patch: Partial<OraDevice>) => { if (id) writeOraDevice(id, patch) }, [id])
  return [device, set] as const
}

// ---------------------------------------------------------------------------------------------------------------------
// Settings that follow the account
// ---------------------------------------------------------------------------------------------------------------------

/** The account's ORA settings, always valid, with what is missing filled in. */
export function useOraAccount(): OraAccount {
  const { settings } = useStore()
  return useMemo(() => normaliseOra(settings.ora), [settings.ora])
}

/**
 * Saves changes to the account's ORA settings one after another, each on top of the last one asked for, so two quick changes
 * never overwrite each other. The screen only shows a change as saved once storage has confirmed it (the store updates then).
 */
export function useOraSaver() {
  const store = useStore()
  const account = useOraAccount()
  const latest = useRef(account)
  const chain = useRef<Promise<unknown>>(Promise.resolve())
  const storeRef = useRef(store)
  storeRef.current = store
  const pending = useRef(0)
  // Follow the stored value only when nothing is waiting to be saved: otherwise a save that lands would roll back a later change
  // that is still queued.
  useEffect(() => { if (pending.current === 0) latest.current = account }, [account])

  // `patch` may be a function of the settings as they are right now (including changes still waiting to be saved), run at once, so two
  // changes made together (two notes kept in one reply) are both kept.
  return useCallback((patch: Partial<OraAccount> | ((current: OraAccount) => Partial<OraAccount>)): Promise<void> => {
    const next = normaliseOra({ ...latest.current, ...(typeof patch === 'function' ? patch(latest.current) : patch) })
    latest.current = next
    pending.current += 1
    const run = chain.current.catch(() => undefined).then(async () => {
      try {
        await storeRef.current.saveSettings({ ora: next })
      } catch (e) {
        if (pending.current === 1) latest.current = normaliseOra(storeRef.current.settings.ora) // what is really saved
        throw e
      } finally {
        pending.current -= 1
      }
    })
    chain.current = run
    return run
  }, [])
}

// ---------------------------------------------------------------------------------------------------------------------
// Languages
// ---------------------------------------------------------------------------------------------------------------------

/** Languages offered for recognising speech. Chrome and Edge's recogniser understands all of these. */
export const RECOGNITION_LANGUAGES: Array<{ tag: string; label: string }> = [
  { tag: 'en-NG', label: 'English (Nigeria)' },
  { tag: 'en-US', label: 'English (United States)' },
  { tag: 'en-GB', label: 'English (United Kingdom)' },
  { tag: 'en-GH', label: 'English (Ghana)' },
  { tag: 'en-KE', label: 'English (Kenya)' },
  { tag: 'en-ZA', label: 'English (South Africa)' },
  { tag: 'en-IN', label: 'English (India)' },
  { tag: 'en-AU', label: 'English (Australia)' },
  { tag: 'en-CA', label: 'English (Canada)' },
  { tag: 'fr-FR', label: 'French (France)' },
  { tag: 'es-ES', label: 'Spanish (Spain)' },
  { tag: 'es-MX', label: 'Spanish (Mexico)' },
  { tag: 'pt-BR', label: 'Portuguese (Brazil)' },
  { tag: 'pt-PT', label: 'Portuguese (Portugal)' },
  { tag: 'de-DE', label: 'German' },
  { tag: 'it-IT', label: 'Italian' },
  { tag: 'nl-NL', label: 'Dutch' },
  { tag: 'ar-SA', label: 'Arabic' },
  { tag: 'hi-IN', label: 'Hindi' },
  { tag: 'sw-KE', label: 'Swahili' },
]

/** Languages ORA can be asked to reply in. */
export const REPLY_LANGUAGES: Array<{ code: string; label: string }> = [
  { code: 'en', label: 'English' }, { code: 'fr', label: 'French' }, { code: 'es', label: 'Spanish' }, { code: 'pt', label: 'Portuguese' },
  { code: 'de', label: 'German' }, { code: 'it', label: 'Italian' }, { code: 'nl', label: 'Dutch' }, { code: 'ar', label: 'Arabic' },
  { code: 'hi', label: 'Hindi' }, { code: 'sw', label: 'Swahili' },
]

/** The language speech is recognised in: the one chosen, or else the browser's own. */
export const recognitionLang = (account: OraAccount): string =>
  account.language || (typeof navigator !== 'undefined' && navigator.language) || 'en-US'

/** How easily ORA decides someone is talking over the room. Lower numbers: a quieter voice counts. */
export const SENSITIVITY_BARS: Record<Sensitivity, { startOver: number; keepOver: number }> = {
  low: { startOver: 9, keepOver: 5 },
  normal: { startOver: 6, keepOver: 3.5 },
  high: { startOver: 4.5, keepOver: 2.5 },
}

/** The language replies are spoken in: the reply language if one is chosen, else the one you speak. */
export const spokenLang = (account: OraAccount): string => account.replyLanguage || recognitionLang(account)
