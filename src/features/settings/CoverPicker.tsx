import { Check } from '../../components/ui/PixelIcons'
import { useStore } from '../../app/DataProvider'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { Notice } from '../../components/ui/Notice'
import { useAction } from '../../hooks/useAction'
import { cn } from '../../lib/cn'
import { COVERS, coverById, type CoverTemplate } from './covers'

/** Pick one of the eight gradient covers. The choice is saved when it is made and the profile behind this window changes with it. */
export function CoverPicker({ onClose }: { onClose: () => void }) {
  const { settings, saveSettings } = useStore()
  const save = useAction()
  const current = coverById(settings.cover_style).id

  const pick = (c: CoverTemplate) => {
    if (c.id === current) return
    void save.run(async () => { await saveSettings({ cover_style: c.id }); return true })
  }

  return (
    <Dialog title="Choose a cover" onClose={onClose} footer={<Button onClick={onClose} data-autofocus>Done</Button>}>
      <div className="space-y-5">
        <div role="group" aria-label="Gradients">
          <p className="label">Gradients</p>
          <div className="mt-2 grid grid-cols-4 gap-x-3 gap-y-4">
            {COVERS.map((c) => {
              const selected = c.id === current
              return (
                <button key={c.id} type="button" aria-pressed={selected} aria-label={`${c.name} cover`} disabled={save.busy} onClick={() => pick(c)}
                  className="group min-w-0 text-left disabled:cursor-wait">
                  <span style={{ background: c.background }}
                    className={cn('relative block h-14 rounded-control border border-line transition-colors duration-150 ease-calm group-hover:border-ink/40',
                      selected && 'ring-2 ring-accent ring-offset-2 ring-offset-card')}>
                    {selected && (
                      <span className="absolute right-1.5 top-1.5 grid h-5 w-5 place-items-center rounded-full bg-white text-accent shadow-sm">
                        <Check size={12} strokeWidth={2.5} aria-hidden="true" />
                      </span>
                    )}
                  </span>
                  <span className={cn('mt-1.5 block truncate text-[12px]', selected ? 'font-semibold text-ink' : 'text-ink2')}>{c.name}</span>
                </button>
              )
            })}
          </div>
        </div>
        {save.error && <Notice tone="error">{save.error}</Notice>}
      </div>
    </Dialog>
  )
}
