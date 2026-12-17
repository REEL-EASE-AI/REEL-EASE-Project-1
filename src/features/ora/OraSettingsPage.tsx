import { ArrowLeft } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType } from 'react'
import { Link, Navigate, NavLink, useParams } from 'react-router-dom'
import { Notice } from '../../components/ui/Notice'
import { PageHeader } from '../../components/ui/PageHeader'
import { cn } from '../../lib/cn'
import { TWIN } from '../ai-assistant/twin'
import { useOraAccount, useOraDevice, useOraSaver, type OraAccount } from './oraSettings'
import { Activity } from './sections/Activity'
import { Advanced } from './sections/Advanced'
import { Commands } from './sections/Commands'
import { Conversation } from './sections/Conversation'
import { Intelligence } from './sections/Intelligence'
import { Permissions } from './sections/Permissions'
import { Privacy } from './sections/Privacy'
import { Recognition } from './sections/Recognition'
import { Responses } from './sections/Responses'
import { VoiceListening } from './sections/VoiceListening'
import { OraContext, type OraCtx } from './ui'

/** The areas of ORA's settings, in the order of the specification. The common ones come first and the expert ones last. */
export const ORA_SECTIONS: Array<{ id: string; label: string; Page: ComponentType }> = [
  { id: 'voice', label: 'Voice & listening', Page: VoiceListening },
  { id: 'recognition', label: 'Voice recognition', Page: Recognition },
  { id: 'responses', label: 'Voice & responses', Page: Responses },
  { id: 'conversation', label: 'Conversation', Page: Conversation },
  { id: 'permissions', label: 'Permissions & approvals', Page: Permissions },
  { id: 'commands', label: 'Command execution', Page: Commands },
  { id: 'engine', label: 'AI engine', Page: Intelligence },
  { id: 'advanced', label: 'Advanced', Page: Advanced },
  { id: 'privacy', label: 'Privacy & security', Page: Privacy },
  { id: 'activity', label: 'Activity & logs', Page: Activity },
]

/**
 * ORA's settings. The page does the saving for every section, one change after another, and says out loud what happened: a
 * change shows as saved only once storage has confirmed it, and a failure is shown with its reason rather than swallowed.
 */
export function OraSettingsPage() {
  const { section } = useParams()
  const account = useOraAccount()
  const [device, setDevice] = useOraDevice()
  const saveRaw = useOraSaver()
  const [pending, setPending] = useState(0)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)
  const nav = useRef<HTMLElement>(null)

  const save = useCallback(async (patch: Partial<OraAccount>) => {
    setPending((n) => n + 1)
    setError(null)
    try {
      await saveRaw(patch)
      setSaved(true)
      return true
    } catch (e) {
      setSaved(false)
      setError(e instanceof Error ? e.message : 'Could not save your settings')
      return false
    } finally {
      setPending((n) => n - 1)
    }
  }, [saveRaw])

  useEffect(() => {
    if (!saved) return
    const t = setTimeout(() => setSaved(false), 2500)
    return () => clearTimeout(t)
  }, [saved])

  // On a phone the sections are a strip that scrolls sideways: keep the current one in view.
  useEffect(() => {
    const el = nav.current?.querySelector<HTMLElement>('[aria-current="page"]')
    el?.scrollIntoView?.({ inline: 'center', block: 'nearest' })
  }, [section])

  const ctx = useMemo<OraCtx>(() => ({ account, save, device, setDevice }), [account, save, device, setDevice])
  const current = ORA_SECTIONS.find((s) => s.id === section)
  // The bare address, and any address that is not a section, open the first section.
  if (!current) return <Navigate to={`/app/settings/ora/${ORA_SECTIONS[0]!.id}`} replace />
  const { Page } = current

  return (
    <OraContext.Provider value={ctx}>
      <div className="mx-auto w-full max-w-5xl">
        <Link to="/app/settings" className="mb-3 inline-flex items-center gap-1.5 text-[13px] text-ink2 hover:text-ink">
          <ArrowLeft size={14} strokeWidth={1.5} aria-hidden="true" />Settings
        </Link>
        <PageHeader title={`${TWIN.name} settings`} sub="How it listens, speaks and what it is allowed to do."
          actions={<p role="status" aria-live="polite" className={cn('text-[13px]', error ? 'text-danger' : 'text-ink3')}>{pending > 0 ? 'Saving…' : error ? 'Not saved' : saved ? 'Saved' : ''}</p>} />

        <div className="grid items-start gap-6 lg:grid-cols-[13.5rem_minmax(0,1fr)]">
          <nav ref={nav} aria-label={`${TWIN.name} settings sections`} className="-mx-4 min-w-0 sm:-mx-6 lg:sticky lg:top-0 lg:mx-0">
            <ul className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 pb-1 sm:px-6 lg:flex-col lg:gap-0.5 lg:overflow-visible lg:px-0">
              {ORA_SECTIONS.map((s) => (
                <li key={s.id} className="shrink-0">
                  <NavLink to={`/app/settings/ora/${s.id}`} end
                    className={({ isActive }) => cn('block whitespace-nowrap rounded-control px-3 py-2 text-[14px] transition-colors duration-150 ease-calm lg:whitespace-normal',
                      isActive ? 'bg-accent-soft font-medium text-accent' : 'text-ink2 hover:bg-raised hover:text-ink')}>
                    {s.label}
                  </NavLink>
                </li>
              ))}
            </ul>
          </nav>

          <div role="region" aria-label={current.label} className="min-w-0">
            {error && (
              <div className="mb-4">
                <Notice tone="error" action={<button type="button" onClick={() => setError(null)} className="shrink-0 text-[13px] underline">Dismiss</button>}>
                  {error}. The change was not saved.
                </Notice>
              </div>
            )}
            <Page />
          </div>
        </div>
      </div>
    </OraContext.Provider>
  )
}
