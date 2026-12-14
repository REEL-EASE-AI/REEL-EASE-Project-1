import { Moon, Sun } from 'lucide-react'
import { cn } from '../../lib/cn'
import { useTheme } from '../../hooks/useTheme'

export function ThemeToggle() {
  const { theme, setTheme } = useTheme()
  return (
    <div role="group" aria-label="Theme" className="grid grid-cols-2 rounded-full bg-raised p-1">
      {([['dark', Moon, 'Dark'], ['light', Sun, 'Light']] as const).map(([t, Icon, label]) => (
        <button key={t} aria-pressed={theme === t} onClick={() => setTheme(t)}
          className={cn('flex h-9 items-center justify-center gap-2 rounded-full text-[13px] transition-colors duration-150 ease-calm',
            theme === t ? 'bg-card font-semibold text-ink shadow-small' : 'text-ink3 hover:text-ink')}>
          <Icon size={14} strokeWidth={1.5} aria-hidden="true" />{label}
        </button>
      ))}
    </div>
  )
}
