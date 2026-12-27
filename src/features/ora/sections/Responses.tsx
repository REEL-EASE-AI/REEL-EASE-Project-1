import { Square, Volume2 } from '../../../components/ui/PixelIcons'
import { Button } from '../../../components/ui/Button'
import { Notice } from '../../../components/ui/Notice'
import { TWIN } from '../../ai-assistant/twin'
import { LENGTH_OPTIONS, STYLE_OPTIONS } from '../labels'
import { PITCH_RANGE, RATE_RANGE, REPLY_LANGUAGES, spokenLang } from '../oraSettings'
import { canSpeak, playCue, speak, stopSpeaking, useSpeaking, useVoices } from '../voice'
import { bestVoiceFor, fitsGender, guessGender, type VoiceGender } from '../voiceGender'
import { Group, Row, Rows, KnobRow, SelectRow, SwitchRow, useOra } from '../ui'

export function Responses() {
  const { account, save, device, setDevice } = useOra()
  const voices = useVoices()
  const speaking = useSpeaking()
  const can = canSpeak()
  const lang = spokenLang(account)
  const online = typeof navigator === 'undefined' || navigator.onLine !== false
  // A kind of voice is offered only if this browser has one for the reply language, so choosing it always does something.
  const missing = (g: VoiceGender) => voices.length > 0 && !bestVoiceFor(voices, g, lang, online)
  // A voice saved by name that is of the other kind is not the one that is spoken (see pickVoice), so it is not shown as chosen either.
  const saved = voices.find((v) => v.voiceURI === device.voiceURI)
  const byName = !saved || fitsGender(saved, device.voiceGender) ? device.voiceURI : ''

  return (
    <div className="grid gap-6">
      <Group title="Voice">
        {!can && <div className="mt-2"><Notice>This browser cannot speak text aloud, so the voice settings below have no effect here.</Notice></div>}
        <Rows>
          <SwitchRow label="Read replies aloud" checked={device.readAloud} disabled={!can} onChange={(v) => setDevice({ readAloud: v })} />
          <SelectRow label="Female or male voice" value={device.voiceGender} disabled={!can}
            options={[
              { value: 'female', label: missing('female') ? 'Female (none available)' : 'Female', disabled: missing('female') && device.voiceGender !== 'female' },
              { value: 'male', label: missing('male') ? 'Male (none available)' : 'Male', disabled: missing('male') && device.voiceGender !== 'male' },
            ]}
            onChange={(v) => setDevice({ voiceGender: v, voiceURI: '' })} />
          <SelectRow label={`${TWIN.full}'s voice`} value={byName} disabled={!can}
            options={[
              { value: '', label: 'Best match for the language' },
              ...voices.map((v) => ({ value: v.voiceURI, label: `${v.name} (${v.lang})` })),
            ]}
            onChange={(v) => {
              const gender = guessGender(voices.find((x) => x.voiceURI === v) ?? { name: '' })
              setDevice({ voiceURI: v, ...(gender ? { voiceGender: gender } : {}) })
            }}
            hint={voices.length ? undefined : 'This browser has not listed any voices yet. Some load a moment after the page opens.'} />
          <KnobRow label="Speaking speed" value={device.rate} {...RATE_RANGE} format={(v) => `${v.toFixed(1)}×`} disabled={!can} onChange={(v) => setDevice({ rate: v })} />
          <KnobRow label="Voice pitch" value={device.pitch} {...PITCH_RANGE} format={(v) => v.toFixed(1)} disabled={!can} onChange={(v) => setDevice({ pitch: v })} />
          <KnobRow label="Voice volume" value={device.volume} min={0} max={1} step={0.05} format={(v) => `${Math.round(v * 100)}%`} disabled={!can} onChange={(v) => setDevice({ volume: v })} />
          <Row label="Preview">
            {speaking
              ? <Button variant="secondary" onClick={stopSpeaking}><Square size={14} strokeWidth={1.5} aria-hidden="true" />Stop</Button>
              : <Button variant="secondary" disabled={!can} onClick={() => speak(`Hello, I'm ${TWIN.name}. This is how I sound.`, device, lang)}><Volume2 size={16} strokeWidth={1.5} aria-hidden="true" />Play sample</Button>}
          </Row>
        </Rows>
      </Group>

      <Group title="What it says out loud, and when">
        <Rows>
          <SwitchRow label="Spoken confirmations" checked={device.spokenConfirmations} disabled={!can} onChange={(v) => setDevice({ spokenConfirmations: v })} />
          <SwitchRow label="Spoken updates" checked={device.spokenUpdates} disabled={!can} onChange={(v) => setDevice({ spokenUpdates: v })} />
          <SwitchRow label="Sound effects" checked={device.soundEffects}
            onChange={(v) => { setDevice({ soundEffects: v }); if (v) playCue('done', device.volume) }} />
        </Rows>
      </Group>

      <Group title="How it replies">
        <Rows>
          <SelectRow label="Reply language" value={account.replyLanguage} sameSize
            options={[{ value: '', label: 'Match my writing' }, ...REPLY_LANGUAGES.map((l) => ({ value: l.code, label: l.label }))]}
            onChange={(v) => void save({ replyLanguage: v })} />
          <SelectRow label="Speaking style" value={account.style} sameSize options={STYLE_OPTIONS} onChange={(v) => void save({ style: v })} />
          <SelectRow label="Reply length" value={account.length} sameSize options={LENGTH_OPTIONS} onChange={(v) => void save({ length: v })} />
        </Rows>
      </Group>
    </div>
  )
}
