import { Moon, Sun } from './PixelIcons'
import { cn } from '../../lib/cn'
import { useTheme } from '../../hooks/useTheme'

/** `onBlue` is for the solid blue footer: a pill of white on the blue, the chosen side filled white, in both themes. */
export function ThemeToggle({ onBlue }: { onBlue?: boolean }) {
  // Shows what is on screen, so it is right even while the choice is "System". Pressing one picks it outright.
  const { resolved, setTheme } = useTheme()
  return (
    <div role="group" aria-label="Theme" className={cn('grid grid-cols-2 rounded-full p-1', onBlue ? 'bg-white/15' : 'bg-raised')}>
      {([['dark', Moon, 'Dark'], ['light', Sun, 'Light']] as const).map(([t, Icon, label]) => (
        <button key={t} aria-pressed={resolved === t} onClick={() => setTheme(t)}
          className={cn('flex h-9 items-center justify-center gap-2 rounded-full text-[13px] transition-colors duration-150 ease-calm',
            onBlue
              ? cn('focus-visible:outline-white', resolved === t ? 'bg-white font-semibold text-[#2c64f2]' : 'text-white hover:bg-white/10')
              : resolved === t ? 'bg-card font-semibold text-ink shadow-small dark:bg-accent dark:text-white' : 'text-ink3 hover:text-ink')}>
          <Icon size={14} strokeWidth={1.5} aria-hidden="true" />{label}
        </button>
      ))}
    </div>
  )
}
