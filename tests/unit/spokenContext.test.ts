import { CONVERSATION_MS } from '../../src/features/ai-assistant/conversation'
import { SPOKEN_CAP, SPOKEN_FLOOR, THREAD_GAP_MS, spokenContext, threadFor } from '../../src/features/ai-assistant/spokenContext'

const chat = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `m${i}`, role: i % 2 === 0 ? 'user' : 'assistant' }))

describe('how much of the conversation goes along with something said aloud', () => {
  it('is the last few messages when there is no conversation by voice, and never starts on its own answer', () => {
    expect(SPOKEN_FLOOR).toBe(6)
    const out = spokenContext(chat(9), null) // the last 6 would start on an assistant message
    expect(out).toHaveLength(5)
    expect(out[0]!.role).toBe('user')
    expect(spokenContext(chat(8), null)).toHaveLength(6)
    expect(spokenContext(chat(1), null)).toHaveLength(1)
    expect(spokenContext([], null)).toEqual([])
  })

  it('is the whole conversation by voice, while there is one', () => {
    expect(spokenContext(chat(7), 'm0')).toHaveLength(7) // the old fixed 6 lost the first message
    expect(spokenContext(chat(11), 'm2')).toHaveLength(9)
  })

  it('has a cap, and keeps at least the usual few when the conversation is only just starting or the start is unknown', () => {
    const long = spokenContext(chat(41), 'm0')
    expect(SPOKEN_CAP).toBe(30)
    expect(long.length).toBeLessThanOrEqual(SPOKEN_CAP)
    expect(long[0]!.role).toBe('user')
    expect(spokenContext(chat(9), 'm6').length).toBeGreaterThanOrEqual(5)
    expect(spokenContext(chat(9), 'gone')).toEqual(spokenContext(chat(9), null))
  })
})

describe('which conversation by voice a spoken message is part of', () => {
  const before = chat(4)
  it('starts at this message when there is none', () => {
    expect(threadFor(null, 'new', before, 1000)).toEqual({ from: 'new', at: 1000 })
  })

  it('goes on while it is recent, and moves its time on', () => {
    expect(threadFor({ from: 'm0', at: 1000 }, 'new', before, 1000 + THAT_GAP - 1)).toEqual({ from: 'm0', at: 1000 + THAT_GAP - 1 })
  })

  it('starts again after a long quiet, or when its first message is no longer in the chat', () => {
    expect(threadFor({ from: 'm0', at: 1000 }, 'new', before, 1000 + THAT_GAP + 1)).toEqual({ from: 'new', at: 1000 + THAT_GAP + 1 })
    expect(threadFor({ from: 'gone', at: 1000 }, 'new', before, 1100)).toEqual({ from: 'new', at: 1100 })
  })

  it('counts the quiet as the time it keeps listening, and a little more for the answer and for saying it', () => {
    expect(THREAD_GAP_MS).toBe(CONVERSATION_MS + 30_000)
  })
})

const THAT_GAP = THREAD_GAP_MS
