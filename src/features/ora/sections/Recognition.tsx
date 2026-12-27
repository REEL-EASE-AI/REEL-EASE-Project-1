import { X } from '../../../components/ui/PixelIcons'
import { useState, type FormEvent } from 'react'
import { Button } from '../../../components/ui/Button'
import { ArrowRight } from '../../../components/ui/DotArrows'
import { Field } from '../../../components/ui/Field'
import {
  MAX_PRONUNCIATIONS, MAX_TERMS, MAX_TERM_LENGTH, RECOGNITION_LANGUAGES, SENSITIVITIES, type Sensitivity,
} from '../oraSettings'
import { Group, Rows, SelectRow, SwitchRow, useOra } from '../ui'

const SENSITIVITY_LABEL: Record<Sensitivity, string> = { low: 'Louder voices only', normal: 'Balanced (default)', high: 'Quieter voices' }

export function Recognition() {
  const { account, save } = useOra()
  const browserLang = (typeof navigator !== 'undefined' && navigator.language) || 'en-US'
  const known = RECOGNITION_LANGUAGES.some((l) => l.tag.toLowerCase() === account.language.toLowerCase())

  return (
    <div className="grid gap-6">
      <Group title="Language and accent">
        <Rows>
          <SelectRow label="Speech language" value={account.language}
            options={[
              { value: '', label: `Same as my browser (${browserLang})` },
              ...(!known && account.language ? [{ value: account.language, label: account.language }] : []),
              ...RECOGNITION_LANGUAGES.map((l) => ({ value: l.tag, label: l.label })),
            ]}
            onChange={(v) => void save({ language: v })} />
        </Rows>
      </Group>

      <Group title="Hearing">
        <Rows>
          <SelectRow label="Voice sensitivity" value={account.sensitivity}
            options={SENSITIVITIES.map((s) => ({ value: s, label: SENSITIVITY_LABEL[s] }))}
            onChange={(v) => void save({ sensitivity: v })}
            hint="How far above the room a voice must rise to count. Louder suits a noisy room; quieter suits a soft voice." />
          <SwitchRow label="Background noise reduction" checked={account.noiseReduction} onChange={(v) => void save({ noiseReduction: v })}
            hint="Cleans up what the outline and the test hear, not the recogniser. Leave off with music." />
          <SwitchRow label="Echo cancellation" checked={account.echoCancellation} onChange={(v) => void save({ echoCancellation: v })}
            hint="Removes your speakers' sound from what the outline and the test hear, not the recogniser." />
        </Rows>
      </Group>

      <Vocabulary />
      <Pronunciations />
    </div>
  )
}

function Vocabulary() {
  const { account, save } = useOra()
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)

  const add = async (e: FormEvent) => {
    e.preventDefault()
    const term = text.replace(/\s+/g, ' ').trim()
    if (!term) return
    if (account.vocabulary.some((v) => v.toLowerCase() === term.toLowerCase())) { setError(`“${term}” is already in the list`); return }
    if (account.vocabulary.length >= MAX_TERMS) { setError(`The list holds up to ${MAX_TERMS} terms`); return }
    setError(null)
    if (await save({ vocabulary: [...account.vocabulary, term.slice(0, MAX_TERM_LENGTH)] })) setText('')
  }

  return (
    <Group title="My words" intro="Names and terms spelled your way. Dictation puts them right, and the assistant spells them like this.">
      <form onSubmit={(e) => void add(e)} className="mt-2 flex items-start gap-2">
        <div className="min-w-0 flex-1"><Field label="Add a word or name" value={text} maxLength={MAX_TERM_LENGTH} onChange={(e) => { setText(e.target.value); setError(null) }} error={error} placeholder="For example: Okonkwo, iPhone, Q3" /></div>
        <Button type="submit" variant="secondary" className="mt-[26px]" disabled={!text.trim()}>Add</Button>
      </form>
      {account.vocabulary.length === 0
        ? <p className="meta mt-3">No words yet.</p>
        : (
          <ul aria-label="My words" className="mt-3 flex flex-wrap gap-2">
            {account.vocabulary.map((v) => (
              <li key={v} className="flex items-center gap-1 rounded-full border border-line bg-raised py-1 pl-3 pr-1 text-[13px]">
                {v}
                <button type="button" aria-label={`Remove ${v}`} onClick={() => void save({ vocabulary: account.vocabulary.filter((x) => x !== v) })}
                  className="grid h-6 w-6 place-items-center rounded-full text-ink3 hover:bg-ink/10 hover:text-ink"><X className="x-turn" size={14} strokeWidth={1.5} aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
        )}
    </Group>
  )
}

function Pronunciations() {
  const { account, save } = useOra()
  const [heard, setHeard] = useState('')
  const [write, setWrite] = useState('')

  const add = async (e: FormEvent) => {
    e.preventDefault()
    const h = heard.replace(/\s+/g, ' ').trim()
    const w = write.replace(/\s+/g, ' ').trim()
    if (!h || !w || account.pronunciations.length >= MAX_PRONUNCIATIONS) return
    const rest = account.pronunciations.filter((p) => p.heard.toLowerCase() !== h.toLowerCase())
    if (await save({ pronunciations: [...rest, { heard: h, write: w }] })) { setHeard(''); setWrite('') }
  }

  return (
    <Group title="Corrections" intro="Fixes a word the recogniser keeps getting wrong: the first is changed to the second, after recognising.">
      <form onSubmit={(e) => void add(e)} className="mt-2 grid items-start gap-2 sm:grid-cols-[1fr_1fr_auto]">
        <Field label="When it writes" value={heard} maxLength={MAX_TERM_LENGTH} onChange={(e) => setHeard(e.target.value)} placeholder="Aura" />
        <Field label="Change it to" value={write} maxLength={MAX_TERM_LENGTH} onChange={(e) => setWrite(e.target.value)} placeholder="ORA" />
        <Button type="submit" variant="secondary" className="sm:mt-[26px]" disabled={!heard.trim() || !write.trim()}>Add</Button>
      </form>
      {account.pronunciations.length === 0
        ? <p className="meta mt-3">No corrections yet.</p>
        : (
          <ul aria-label="Corrections" className="ruled mt-3 text-[14px]">
            {account.pronunciations.map((p) => (
              <li key={p.heard} className="flex items-center justify-between gap-3 py-2">
                <span className="min-w-0 break-words"><span className="text-ink2">{p.heard}</span> <ArrowRight aria-hidden="true" size={14} className="inline-block align-[-2px] text-ink3" /><span className="sr-only"> changed to </span> {p.write}</span>
                <button type="button" aria-label={`Remove the correction for ${p.heard}`} onClick={() => void save({ pronunciations: account.pronunciations.filter((x) => x !== p) })}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink3 hover:bg-ink/10 hover:text-ink"><X className="x-turn" size={16} strokeWidth={1.5} aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
        )}
    </Group>
  )
}
