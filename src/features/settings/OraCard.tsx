import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { TWIN } from '../ai-assistant/twin'

/**
 * The one place ORA appears on the main Settings page: a way in to its own settings. Everything about it (listening, voice,
 * language, what it may do, privacy, activity) is there, not here.
 */
export function OraCard() {
  return (
    <section aria-label={TWIN.name} className="card flex flex-wrap items-center justify-between gap-4 p-5 sm:p-6">
      <div className="min-w-0">
        <h2 className="text-[15px] font-semibold">{TWIN.name}</h2>
        <p className="meta mt-1">Listening, voice, language, replies, what it may do on its own, privacy and activity.</p>
      </div>
      <Link to="/app/settings/ora/voice"
        className="inline-flex h-10 items-center justify-center gap-2 rounded-control border border-line bg-card px-4 text-[14px] font-medium text-ink transition-colors duration-150 ease-calm hover:bg-raised">
        {TWIN.name} settings<ArrowRight size={15} strokeWidth={1.75} aria-hidden="true" />
      </Link>
    </section>
  )
}
