import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  CHAT_CLEARED, CHAT_SAVED, archiveChat, chatTitle, clearChat, deleteChat, hasKeptChat, loadChat, loadHistory, saveChat,
} from '../../src/features/ai-assistant/chatMemory'
import type { ChatMessage } from '../../src/types'

const ME = 'user-1'
const msg = (id: string, role: ChatMessage['role'], content: string): ChatMessage => ({ id, role, content })
const chat = (id: string, first = `question ${id}`): ChatMessage[] => [msg(`${id}-1`, 'user', first), msg(`${id}-2`, 'assistant', 'an answer')]

beforeEach(() => { localStorage.clear(); sessionStorage.clear() })

describe('chatTitle', () => {
  it('is the first thing the person said, tidied: one line, a capital, no trailing punctuation', () => {
    expect(chatTitle([msg('a', 'user', '  what is   on today?  ')])).toBe('What is on today')
    expect(chatTitle([msg('a', 'assistant', 'Hello'), msg('b', 'user', 'plan my week.')])).toBe('Plan my week') // the person's words, not ORA's
  })
  it('is cut at a word, with an ellipsis, when it is long', () => {
    const t = chatTitle([msg('a', 'user', 'so when I say do this do that do this to that we should make sure you do those things')])
    expect(t).toBe('So when I say do this do that do this…')
    expect(t.length).toBeLessThanOrEqual(41)
  })
  it('cuts in the middle of a word only when there is no word to cut at', () => {
    expect(chatTitle([msg('a', 'user', 'x'.repeat(100))])).toBe(`${'X'}${'x'.repeat(39)}…`)
  })
  it('has a name even when there is nothing to name it by', () => {
    expect(chatTitle([])).toBe('Untitled conversation')
    expect(chatTitle([msg('a', 'user', '  ?!  ')])).toBe('Untitled conversation')
  })
})

describe('the history', () => {
  it('lists finished conversations newest first', () => {
    archiveChat(ME, 'tab', chat('a'), 1)
    archiveChat(ME, 'tab', chat('b'), 2)
    archiveChat(ME, 'tab', chat('c'), 3)
    expect(loadHistory(ME, 'tab').map((p) => p.id)).toEqual(['c-1', 'b-1', 'a-1'])
  })

  it('never lists the same conversation twice: it moves to the top, with what it says now', () => {
    archiveChat(ME, 'tab', chat('a'), 1)
    archiveChat(ME, 'tab', chat('b'), 2)
    archiveChat(ME, 'tab', [...chat('a'), msg('a-3', 'user', 'and one more thing')], 3)
    const h = loadHistory(ME, 'tab')
    expect(h.map((p) => p.id)).toEqual(['a-1', 'b-1'])
    expect(h[0]!.messages).toHaveLength(3)
  })

  it('remembers the latest 30 conversations, and the latest 40 messages of each', () => {
    for (let i = 0; i < 35; i++) archiveChat(ME, 'tab', chat(`c${i}`), i)
    const h = loadHistory(ME, 'tab')
    expect(h).toHaveLength(30)
    expect(h[0]!.id).toBe('c34-1')
    expect(h.at(-1)!.id).toBe('c5-1')
    archiveChat(ME, 'tab', Array.from({ length: 60 }, (_, i) => msg(`long-${i}`, i % 2 ? 'assistant' : 'user', `m${i}`)))
    expect(loadHistory(ME, 'tab')[0]!.messages).toHaveLength(40)
  })

  it('keeps nothing when told not to, and nothing for an empty conversation', () => {
    archiveChat(ME, 'none', chat('a'))
    archiveChat(ME, 'tab', [])
    expect(loadHistory(ME, 'none')).toEqual([])
    expect(loadHistory(ME, 'tab')).toEqual([])
    expect(hasKeptChat(ME)).toBe(false)
  })

  it('is kept in the chosen place only: this tab, or this device', () => {
    archiveChat(ME, 'tab', chat('a'))
    expect(loadHistory(ME, 'tab')).toHaveLength(1)
    expect(loadHistory(ME, 'device')).toEqual([])
    expect(localStorage.length).toBe(0)
    archiveChat(ME, 'device', chat('b'))
    expect(loadHistory(ME, 'device')).toHaveLength(1)
    expect(sessionStorage.length).toBe(1)
  })

  it('is kept for each person separately', () => {
    archiveChat(ME, 'tab', chat('a'))
    expect(loadHistory('someone-else', 'tab')).toEqual([])
  })

  it('survives damaged storage, and tells a page showing it when it changes', () => {
    sessionStorage.setItem(`taskflow.chat.history.${ME}`, '{not json')
    expect(loadHistory(ME, 'tab')).toEqual([])
    sessionStorage.setItem(`taskflow.chat.history.${ME}`, JSON.stringify([{ id: 'x', messages: [] }, 5, null, { id: 'ok', at: 1, messages: chat('ok') }]))
    expect(loadHistory(ME, 'tab').map((p) => p.id)).toEqual(['ok'])
    const saved = vi.fn()
    window.addEventListener(CHAT_SAVED, saved)
    archiveChat(ME, 'tab', chat('a'))
    window.removeEventListener(CHAT_SAVED, saved)
    expect(saved).toHaveBeenCalledTimes(1)
  })
})

describe('the conversation in progress, and the history around it', () => {
  it('an empty conversation is not kept, but the history stays', () => {
    archiveChat(ME, 'tab', chat('old'))
    saveChat(ME, 'tab', chat('now'))
    saveChat(ME, 'tab', []) // a new chat was started
    expect(loadChat(ME, 'tab', 0)).toEqual([])
    expect(loadHistory(ME, 'tab').map((p) => p.id)).toEqual(['old-1'])
  })

  it('changing where it is kept removes what the other places held, history included', () => {
    archiveChat(ME, 'device', chat('old'))
    saveChat(ME, 'device', chat('now'))
    saveChat(ME, 'tab', chat('now')) // the choice became "until this tab is closed"
    expect(localStorage.length).toBe(0)
    saveChat(ME, 'none', chat('now')) // and then "do not keep it"
    expect(sessionStorage.length).toBe(0)
    expect(hasKeptChat(ME)).toBe(false)
  })

  it('a conversation that sat idle for too long moves to the history instead of being lost', () => {
    saveChat(ME, 'tab', chat('a'), 1_000)
    const now = 1_000 + 31 * 60_000
    expect(loadChat(ME, 'tab', 30, now)).toEqual([])
    expect(loadHistory(ME, 'tab').map((p) => p.id)).toEqual(['a-1'])
    expect(sessionStorage.getItem(`taskflow.chat.${ME}`)).toBeNull() // no longer "in progress"
  })

  it('a conversation still in time stays where it is', () => {
    saveChat(ME, 'tab', chat('a'), 1_000)
    expect(loadChat(ME, 'tab', 30, 1_000 + 29 * 60_000)).toHaveLength(2)
    expect(loadHistory(ME, 'tab')).toEqual([])
  })

  it('deleting removes the conversation in progress and every finished one, and tells an open chat', () => {
    saveChat(ME, 'tab', chat('now'))
    archiveChat(ME, 'tab', chat('old'))
    expect(hasKeptChat(ME)).toBe(true)
    const cleared = vi.fn()
    window.addEventListener(CHAT_CLEARED, cleared)
    clearChat(ME)
    window.removeEventListener(CHAT_CLEARED, cleared)
    expect(hasKeptChat(ME)).toBe(false)
    expect(loadChat(ME, 'tab', 0)).toEqual([])
    expect(loadHistory(ME, 'tab')).toEqual([])
    expect(cleared).toHaveBeenCalledTimes(1)
  })

  it('counts a history on its own as something kept', () => {
    archiveChat(ME, 'tab', chat('old'))
    expect(hasKeptChat(ME)).toBe(true)
  })
})

describe('deleting one conversation', () => {
  it('removes a finished conversation and leaves the others, and tells a page showing the list', () => {
    archiveChat(ME, 'tab', chat('a'), 1)
    archiveChat(ME, 'tab', chat('b'), 2)
    saveChat(ME, 'tab', chat('now'))
    const saved = vi.fn(); const cleared = vi.fn()
    window.addEventListener(CHAT_SAVED, saved); window.addEventListener(CHAT_CLEARED, cleared)
    deleteChat(ME, 'tab', 'a-1')
    window.removeEventListener(CHAT_SAVED, saved); window.removeEventListener(CHAT_CLEARED, cleared)
    expect(loadHistory(ME, 'tab').map((p) => p.id)).toEqual(['b-1'])
    expect(loadChat(ME, 'tab', 0)).toHaveLength(2) // the one in progress is untouched
    expect(saved).toHaveBeenCalledTimes(1)
    expect(cleared).not.toHaveBeenCalled() // an open chat has nothing to empty
  })

  it('removes the one in progress too, and tells an open chat to empty itself', () => {
    archiveChat(ME, 'tab', chat('old'))
    saveChat(ME, 'tab', chat('now'))
    const cleared = vi.fn()
    window.addEventListener(CHAT_CLEARED, cleared)
    deleteChat(ME, 'tab', 'now-1')
    window.removeEventListener(CHAT_CLEARED, cleared)
    expect(loadChat(ME, 'tab', 0)).toEqual([])
    expect(loadHistory(ME, 'tab').map((p) => p.id)).toEqual(['old-1'])
    expect(cleared).toHaveBeenCalledTimes(1)
  })

  it('leaves nothing behind when the last one goes, and does nothing for one that is not there', () => {
    archiveChat(ME, 'tab', chat('a'))
    deleteChat(ME, 'tab', 'nothing-like-this')
    expect(loadHistory(ME, 'tab')).toHaveLength(1)
    deleteChat(ME, 'tab', 'a-1')
    expect(hasKeptChat(ME)).toBe(false)
    expect(sessionStorage.length).toBe(0)
  })

  it('only touches the place the person chose, and nobody else\'s', () => {
    archiveChat(ME, 'device', chat('a'))
    archiveChat('someone-else', 'device', chat('a'))
    deleteChat(ME, 'tab', 'a-1') // "until this tab is closed" holds nothing, so there is nothing to delete
    expect(loadHistory(ME, 'device')).toHaveLength(1)
    deleteChat(ME, 'device', 'a-1')
    expect(loadHistory(ME, 'device')).toEqual([])
    expect(loadHistory('someone-else', 'device')).toHaveLength(1)
  })
})
