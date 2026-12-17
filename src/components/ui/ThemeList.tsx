import { useId, useRef } from 'react'
import { cn } from '../../lib/cn'
import { useTheme, type Theme } from '../../hooks/useTheme'

const OPTIONS: Array<[Theme, string]> = [['system', 'System'], ['dark', 'Dark'], ['light', 'Light']]

/** The theme choice as a plain list: a dot marks the one in use. Arrow keys move between the three. */
export function ThemeList() {
  const { theme, setTheme } = useTheme()
  const label = useId()
  const buttons = useRef<Array<HTMLButtonElement | null>>([])

  const move = (from: number, step: number) => {
    const to = (from + step + OPTIONS.length) % OPTIONS.length
    setTheme(OPTIONS[to][0])
    buttons.current[to]?.focus()
  }

  return (
    <div>
      <p id={label} className="text-[13px] text-ink3">Theme</p>
      <div role="radiogroup" aria-labelledby={label} className="mt-2">
        {OPTIONS.map(([id, name], i) => {
          const on = theme === id
          return (
            <button key={id} ref={(el) => { buttons.current[i] = el }} type="button" role="radio" aria-checked={on}
              tabIndex={on ? 0 : -1} onClick={() => setTheme(id)}
              onKeyDown={(e) => {
                if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); move(i, 1) }
                else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); move(i, -1) }
              }}
              className={cn('flex h-9 w-full items-center gap-3 rounded-control text-left text-[14px] transition-colors duration-150 ease-calm',
                on ? 'font-medium text-ink' : 'text-ink2 hover:text-ink')}>
              <span aria-hidden="true" className="grid h-3 w-3 shrink-0 place-items-center">{on && <span className="h-2 w-2 rounded-full bg-ink" />}</span>
              {name}
            </button>
          )
        })}
      </div>
    </div>
  )
}
