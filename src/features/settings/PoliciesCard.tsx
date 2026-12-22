import { ArrowRight } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Line, Lines, SettingsCard } from './ui'

/** The pages that explain Taskflo, to read from Settings as well as from the footer: where each one is. */
export const READING: Array<[label: string, to: string]> = [
  ['User guide', '/guide'],
  ['Privacy Policy', '/privacy'],
  ['Security Policy', '/security'],
  ['Terms of Service', '/terms'],
]

/** The guide and the policies, one row each, with a link to read it. */
export function PoliciesCard() {
  return (
    <SettingsCard title="Policies and guide">
      <Lines>
        {READING.map(([label, to]) => (
          <Line key={to} label={label}>
            <Link to={to} aria-label={`Read the ${label}`}
              className="group inline-flex h-8 items-center justify-center gap-2 rounded-control border border-line bg-card px-3 text-[13px] font-medium text-ink transition-colors duration-150 ease-calm hover:bg-raised">
              Read<ArrowRight size={14} strokeWidth={1.75} aria-hidden="true" className="transition-transform duration-200 ease-calm group-hover:translate-x-1 group-focus-visible:translate-x-1 motion-reduce:transition-none" />
            </Link>
          </Line>
        ))}
      </Lines>
    </SettingsCard>
  )
}
