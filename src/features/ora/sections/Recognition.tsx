import { Mic, Square, X } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Button } from '../../../components/ui/Button'
import { Field } from '../../../components/ui/Field'
import { Notice } from '../../../components/ui/Notice'
import { recognizerCtor, type Recognizer } from '../../../lib/speech'
import { processDictation } from '../dictation'
import {
  MAX_PRONUNCIATIONS, MAX_TERMS, MAX_TERM_LENGTH, RECOGNITION_LANGUAGES, recognitionLang, SENSITIVITIES, type Sensitivity,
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
            hint="How far above the room a voice must rise to count. Louder suits a noisy room or music; quieter suits a soft voice." />
          <SwitchRow label="Background noise reduction" checked={account.noiseReduction} onChange={(v) => void save({ noiseReduction: v })}
            hint="Cleans up what the outline and the test hear, not the speech recogniser. Leave it off with music playing." />
          <SwitchRow label="Echo cancellation" checked={account.echoCancellation} onChange={(v) => void save({ echoCancellation: v })}
            hint="Removes sound from your own speakers from what the outline and the test hear, not the speech recogniser." />
        </Rows>
      </Group>

      <Vocabulary />
      <Pronunciations />
      <RecognitionTest />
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
    <Group title="My words" intro="Names, businesses, projects and technical terms, spelled the way you want them. Whenever dictation writes one of them in other capitals, it is put right, and the online assistant is told to spell them exactly like this.">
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
    <Group title="Corrections" intro="For a word the recogniser keeps getting wrong. When it writes the first, it is changed to the second. This corrects the text after recognising; it does not teach the recogniser how a word sounds.">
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
                <span className="min-w-0 break-words"><span className="text-ink2">{p.heard}</span> <span aria-hidden="true" className="text-ink3">→</span><span className="sr-only"> changed to </span> {p.write}</span>
                <button type="button" aria-label={`Remove the correction for ${p.heard}`} onClick={() => void save({ pronunciations: account.pronunciations.filter((x) => x !== p) })}
                  className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-ink3 hover:bg-ink/10 hover:text-ink"><X className="x-turn" size={16} strokeWidth={1.5} aria-hidden="true" /></button>
              </li>
            ))}
          </ul>
        )}
    </Group>
  )
}

type TestState = 'idle' | 'starting' | 'listening' | 'done' | 'error'

const ERRORS: Record<string, string> = {
  'not-allowed': 'The microphone is blocked for this site. Allow it in your browser, then try again.',
  'service-not-allowed': 'The browser will not let this site use speech recognition. Allow the microphone, then try again.',
  'audio-capture': 'No microphone was found. Check your system sound settings.',
  network: 'Speech recognition needs an internet connection in this browser, and could not reach its service.',
  'language-not-supported': 'This browser does not support that language for speech recognition. Choose another above.',
  'no-speech': 'Nothing was heard. Check the microphone and try again.',
}

/** Says a sample sentence into the recogniser the chat uses, with the language chosen, and shows what it wrote and what ORA would keep. */
export function RecognitionTest() {
  const { account, device } = useOra()
  const lang = recognitionLang(account)
  const supported = recognizerCtor() !== null
  const [state, setState] = useState<TestState>('idle')
  const [heard, setHeard] = useState('')
  const [error, setError] = useState<string | null>(null)
  const rec = useRef<Recognizer | null>(null)

  const close = () => {
    const r = rec.current
    rec.current = null
    if (!r) return
    r.onresult = null; r.onerror = null; r.onend = null; r.onaudiostart = null
    try { r.abort() } catch { /* already stopped */ }
  }
  useEffect(() => close, [])

  const start = () => {
    const Ctor = recognizerCtor()
    if (!Ctor) return
    close()
    setHeard(''); setError(null); setState('starting')
    const r = new Ctor()
    rec.current = r
    r.lang = lang
    r.continuous = false
    r.interimResults = true
    r.maxAlternatives = 1
    let got = false
    r.onaudiostart = () => setState('listening')
    r.onresult = (e) => {
      let said = ''
      for (let i = 0; i < e.results.length; i++) said += ` ${e.results[i]![0]!.transcript}`
      got = true
      setHeard(said.trim())
    }
    r.onerror = (e) => {
      close()
      setError(ERRORS[e.error ?? ''] ?? 'Speech recognition stopped unexpectedly. Try again.')
      setState('error')
    }
    r.onend = () => {
      if (rec.current !== r) return
      close()
      setState('done')
      if (!got) setError(ERRORS['no-speech']!)
    }
    try { r.start() } catch { close(); setError('Speech recognition could not start. Try again.'); setState('error') }
  }

  const running = state === 'starting' || state === 'listening'
  const written = heard ? processDictation(heard, { ...account, lang }) : ''

  return (
    <Group title="Test recognition" intro="Say the sample below and see what comes out, with your language, words and corrections applied.">
      {!supported ? <div className="mt-2"><Notice>This browser has no speech recognition. Chrome or Edge do.</Notice></div> : (
        <>
          <p className="mt-2 rounded-control bg-raised px-3 py-2.5 text-[14px]">Say: <em className="not-italic font-medium">“Remind me to call Ada tomorrow at three in the afternoon.”</em></p>
          <div className="mt-3 flex flex-wrap items-center gap-3">
            {running
              ? <Button variant="secondary" onClick={() => { close(); setState('done') }}><Square size={14} strokeWidth={1.5} aria-hidden="true" />Stop</Button>
              : <Button onClick={start} disabled={!device.micAllowed}><Mic size={16} strokeWidth={1.5} aria-hidden="true" />Start test</Button>}
            <span className="meta">Language: {lang}</span>
          </div>
          {!device.micAllowed && <p className="mt-2 text-[13px] text-ink2">Switch the microphone on for this device (Voice &amp; listening) to test.</p>}
          <p role="status" className="mt-3 text-[13px] text-ink2">{state === 'starting' ? 'Waiting for the microphone. If your browser asks, choose Allow.' : state === 'listening' ? 'Listening. Say the sentence.' : ''}</p>
          {(heard || state === 'done') && !error && (
            <dl className="mt-2 grid gap-3 text-[14px]">
              <div><dt className="label">It heard</dt><dd className="mt-0.5 rounded-control border border-line px-3 py-2">{heard || '…'}</dd></div>
              <div><dt className="label">Written in the chat as</dt><dd className="mt-0.5 rounded-control border border-line px-3 py-2">{written || '…'}</dd></div>
            </dl>
          )}
          {error && <div className="mt-3"><Notice tone="error">{error}</Notice></div>}
        </>
      )}
    </Group>
  )
}
