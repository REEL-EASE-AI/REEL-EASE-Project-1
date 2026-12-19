import { beforeEach, describe, expect, it, vi } from 'vitest'
import { DEFAULT_PREFERENCES, normalisePreferences } from '../../src/lib/preferences'
import { checkUsername } from '../../src/lib/validation'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD, peekDemoCode, peekPhoneCode } from '../../src/services/demoService'
import { saveChat } from '../../src/features/ai-assistant/chatMemory'

const PASSWORD = 'correct-horse-1'

/** A second, confirmed account, so there is someone else for the first to clash with or be kept apart from. */
async function otherAccount(email = 'sam@example.com') {
  await backend.auth.register(email, PASSWORD, true)
  const me = await backend.auth.confirmEmail(email, peekDemoCode(email)!, '')
  await backend.auth.logout()
  return me
}

beforeEach(() => { localStorage.clear(); sessionStorage.clear() })

describe('checkUsername', () => {
  it('lowers capitals, allows letters, digits and underscores, and 3 to 20 characters', () => {
    expect(checkUsername('  Sandra_M2 ')).toEqual({ ok: true, value: 'sandra_m2' })
    expect(checkUsername('abc').ok).toBe(true)
    expect(checkUsername('a'.repeat(20)).ok).toBe(true)
  })
  it('refuses too short, too long, and anything else', () => {
    expect(checkUsername('ab').error).toMatch(/3 to 20/)
    expect(checkUsername('a'.repeat(21)).error).toMatch(/3 to 20/)
    for (const bad of ['has space', 'dot.name', 'dash-name', 'émile', '<b>x</b>']) expect(checkUsername(bad).error).toMatch(/letters, numbers and underscores/)
  })
  it('lets it be emptied, which removes it', () => expect(checkUsername('   ')).toEqual({ ok: true, value: '' }))
})


describe('normalisePreferences', () => {
  it('turns nothing, junk and wrong values into the defaults', () => {
    for (const bad of [undefined, null, 5, 'x', [], {}, { oraNotify: 'yes', emailNotify: 1 }]) expect(normalisePreferences(bad)).toEqual(DEFAULT_PREFERENCES)
    expect(DEFAULT_PREFERENCES.oraNotify).toBe(true) // on until turned off
    expect(DEFAULT_PREFERENCES.emailNotify).toBe(false) // email is off until it is asked for
    expect(normalisePreferences({ oraNotify: false }).oraNotify).toBe(false)
    expect(normalisePreferences({ clock: '24' })).toEqual(DEFAULT_PREFERENCES) // a choice that no longer exists is ignored
  })
})

describe('usernames (demo backend)', () => {
  it('belong to one account, whatever the capitals, and can be changed or removed by their owner', async () => {
    const me = await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
    await backend.data(me.id).load()
    await backend.data(me.id).saveSettings({ username: 'sandra' })
    expect((await backend.data(me.id).load()).settings.username).toBe('sandra')
    await backend.data(me.id).saveSettings({ username: 'sandra' }) // saving your own again is fine
    const sam = await otherAccount()
    await expect(backend.data(sam.id).saveSettings({ username: 'Sandra' })).rejects.toThrow('That username is taken')
    await backend.data(sam.id).saveSettings({ username: 'sam' })
    await backend.data(me.id).saveSettings({ username: null }) // released
    await expect(backend.data(sam.id).saveSettings({ username: 'sandra' })).resolves.toMatchObject({ username: 'sandra' })
  })

  it('keeps a phone number and preferences with the account', async () => {
    const me = await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
    await backend.data(me.id).saveSettings({ phone: '+234 803 555 0123', preferences: { oraNotify: false } })
    const s = (await backend.data(me.id).load()).settings
    expect(s.phone).toBe('+234 803 555 0123')
    expect(s.preferences).toEqual({ oraNotify: false })
  })
})

/** What this browser keeps for one account: every key that ends with its id. */
function keptFor(id: string): string[] {
  const out: string[] = []
  for (const store of [localStorage, sessionStorage]) {
    for (let i = 0; i < store.length; i++) { const k = store.key(i); if (k?.endsWith(`.${id}`)) out.push(k) }
  }
  return out
}

/** An ordinary account, signed in. (The demo account puts itself back whenever it is missing, so it cannot stand in for one.) */
async function signedIn(email = 'sam@example.com') {
  const me = await otherAccount(email)
  await backend.auth.login(email, PASSWORD)
  return me
}

describe('changing the email (demo backend)', () => {
  it('needs the right password, refuses an address that is taken, and then logs in with the new one only', async () => {
    await otherAccount('taken@example.com')
    const me = await signedIn()
    await expect(backend.auth.changeEmail('wrong-password', 'new@example.com')).rejects.toThrow('Your password is incorrect')
    await expect(backend.auth.changeEmail(PASSWORD, 'TAKEN@example.com')).rejects.toThrow('An account with this email already exists')
    await expect(backend.auth.changeEmail(PASSWORD, 'sam@example.com')).rejects.toThrow('That is already your email')
    expect(await backend.auth.changeEmail(PASSWORD, 'new@example.com')).toBe('done')
    expect((await backend.auth.getUser())?.email).toBe('new@example.com')
    expect((await backend.auth.getUser())?.id).toBe(me.id) // the same account, with all its data
    await backend.auth.logout()
    await expect(backend.auth.login('sam@example.com', PASSWORD)).rejects.toThrow('Email or password is incorrect')
    await expect(backend.auth.login('new@example.com', PASSWORD)).resolves.toMatchObject({ id: me.id })
  })

  it('tells anyone listening about the new address', async () => {
    await signedIn()
    const seen = vi.fn()
    const off = backend.auth.onChange(seen)
    await backend.auth.changeEmail(PASSWORD, 'new@example.com')
    off()
    expect(seen).toHaveBeenCalledWith(expect.objectContaining({ email: 'new@example.com' }))
  })
})

describe('confirming a phone number with a code (demo backend)', () => {
  const PHONE = '+2348132452315'

  it('sends a 6-digit code, which confirms the number it was sent for', async () => {
    const me = await signedIn()
    expect(peekPhoneCode(me.id)).toBeNull()
    await backend.auth.sendPhoneCode(PHONE)
    const code = peekPhoneCode(me.id)!
    expect(code).toMatch(/^\d{6}$/)
    await expect(backend.auth.confirmPhoneCode(PHONE, code)).resolves.toBeUndefined()
  })

  it('refuses a wrong code with the reason, and the right one still works after it', async () => {
    const me = await signedIn()
    await backend.auth.sendPhoneCode(PHONE)
    const code = peekPhoneCode(me.id)!
    const wrong = code === '000000' ? '111111' : '000000'
    await expect(backend.auth.confirmPhoneCode(PHONE, wrong)).rejects.toMatchObject({ message: 'That code is not right. Check it and try again', code: 'invalid_code' })
    await expect(backend.auth.confirmPhoneCode(PHONE, ` ${code} `)).resolves.toBeUndefined() // spaces around it do not matter
  })

  it('locks the code after five wrong ones, even for the right one, until a new code is sent', async () => {
    const me = await signedIn()
    await backend.auth.sendPhoneCode(PHONE)
    const code = peekPhoneCode(me.id)!
    const wrong = code === '000000' ? '111111' : '000000'
    for (let i = 0; i < 4; i++) await expect(backend.auth.confirmPhoneCode(PHONE, wrong)).rejects.toMatchObject({ code: 'invalid_code' })
    await expect(backend.auth.confirmPhoneCode(PHONE, wrong)).rejects.toThrow('Too many wrong codes')
    await expect(backend.auth.confirmPhoneCode(PHONE, code)).rejects.toThrow('Too many wrong codes') // the right one is no use now
    await backend.auth.sendPhoneCode(PHONE) // a new code starts again
    await expect(backend.auth.confirmPhoneCode(PHONE, peekPhoneCode(me.id)!)).resolves.toBeUndefined()
  })

  it('does not confirm another number than the one the code was sent for, and works once only', async () => {
    const me = await signedIn()
    await expect(backend.auth.confirmPhoneCode(PHONE, '123456')).rejects.toThrow('There is no code waiting') // none sent yet
    await backend.auth.sendPhoneCode(PHONE)
    const code = peekPhoneCode(me.id)!
    await expect(backend.auth.confirmPhoneCode('+2348000000000', code)).rejects.toThrow('There is no code waiting for this number')
    await backend.auth.confirmPhoneCode(PHONE, code)
    await expect(backend.auth.confirmPhoneCode(PHONE, code)).rejects.toMatchObject({ code: 'invalid_code' }) // used
    expect(peekPhoneCode(me.id)).toBeNull()
  })

  it('expires after ten minutes, and a new code replaces the old one', async () => {
    const me = await signedIn()
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      await backend.auth.sendPhoneCode(PHONE)
      const first = peekPhoneCode(me.id)!
      vi.setSystemTime(Date.now() + 9 * 60 * 1000)
      await expect(backend.auth.confirmPhoneCode(PHONE, first)).resolves.toBeUndefined() // still good at nine minutes
      await backend.auth.sendPhoneCode(PHONE)
      const second = peekPhoneCode(me.id)!
      vi.setSystemTime(Date.now() + 10 * 60 * 1000 + 1000)
      await expect(backend.auth.confirmPhoneCode(PHONE, second)).rejects.toThrow('That code has expired')
    } finally {
      vi.useRealTimers()
    }
  })

  it('needs someone signed in, keeps each account\'s code apart, and is removed with the account', async () => {
    const sam = await signedIn()
    await backend.auth.sendPhoneCode(PHONE)
    const samsCode = peekPhoneCode(sam.id)!
    await backend.auth.logout()
    await expect(backend.auth.sendPhoneCode(PHONE)).rejects.toThrow('Sign in again')
    await expect(backend.auth.confirmPhoneCode(PHONE, samsCode)).rejects.toThrow('Sign in again')
    const demo = await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
    await expect(backend.auth.confirmPhoneCode(PHONE, samsCode)).rejects.toThrow('There is no code waiting') // not Sam's code
    expect(peekPhoneCode(demo.id)).toBeNull()
    await backend.auth.logout()
    await backend.auth.login('sam@example.com', PASSWORD)
    await backend.auth.deleteAccount(PASSWORD)
    expect(peekPhoneCode(sam.id)).toBeNull() // nothing of Sam's is left
  })
})

describe('deleting the account (demo backend)', () => {
  it('needs the right password, and then removes the account, its data and what this browser kept for it', async () => {
    const me = await signedIn()
    await backend.data(me.id).saveSettings({ username: 'sam' })
    saveChat(me.id, 'device', [{ id: 'm1', role: 'user', content: 'hello' }])
    localStorage.setItem(`taskflow.ora.device.${me.id}`, '{}')
    expect(keptFor(me.id).length).toBeGreaterThan(2)
    await expect(backend.auth.deleteAccount('wrong-password')).rejects.toThrow('Your password is incorrect')
    expect(await backend.auth.getUser()).not.toBeNull() // a wrong password deletes nothing
    await backend.auth.deleteAccount(PASSWORD)
    expect(await backend.auth.getUser()).toBeNull()
    expect(keptFor(me.id)).toEqual([])
    await expect(backend.auth.login('sam@example.com', PASSWORD)).rejects.toThrow('Email or password is incorrect')
  })

  it('leaves other accounts alone, and frees the username', async () => {
    const sam = await signedIn()
    await backend.data(sam.id).saveSettings({ username: 'sam' })
    await backend.auth.deleteAccount(PASSWORD)
    const demo = await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD) // someone else's account is untouched
    expect((await backend.data(demo.id).load()).lists.length).toBeGreaterThan(0)
    await expect(backend.data(demo.id).saveSettings({ username: 'sam' })).resolves.toMatchObject({ username: 'sam' })
  })
})
