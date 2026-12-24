import { BIO_MAX, checkBio, checkEmail, checkListName, checkPassword, checkTaskText } from '../../src/lib/validation'

describe('validation', () => {
  it('requires a list name and caps it at 80 characters', () => {
    expect(checkListName('   ').ok).toBe(false)
    expect(checkListName('a'.repeat(80)).ok).toBe(true)
    expect(checkListName('a'.repeat(81)).ok).toBe(false)
    expect(checkListName('  Groceries ').value).toBe('Groceries')
  })
  it('requires task text and caps it at 500 characters', () => {
    expect(checkTaskText('').ok).toBe(false)
    expect(checkTaskText('b'.repeat(500)).ok).toBe(true)
    expect(checkTaskText('b'.repeat(501)).ok).toBe(false)
  })
  it('validates email and password', () => {
    expect(checkEmail('nope').ok).toBe(false)
    expect(checkEmail('a@b.co').ok).toBe(true)
    expect(checkPassword('short', true).ok).toBe(false)
    expect(checkPassword('long-enough', true).ok).toBe(true)
    expect(checkPassword('x', false).ok).toBe(true)
  })
})

describe('checkBio', () => {
  it('makes one paragraph of it: no stray spaces, and line breaks become a space', () => {
    expect(checkBio('  Designer.\n\n  Tea   first.  ')).toEqual({ ok: true, value: 'Designer. Tea first.' })
  })
  it('treats an empty or blank bio as none', () => {
    expect(checkBio('')).toEqual({ ok: true, value: '' })
    expect(checkBio('  \n ')).toEqual({ ok: true, value: '' })
  })
  it('allows 160 characters and refuses more', () => {
    expect(BIO_MAX).toBe(160)
    expect(checkBio('a'.repeat(160)).ok).toBe(true)
    expect(checkBio('a'.repeat(161))).toMatchObject({ ok: false, error: 'A bio can be up to 160 characters' })
  })
})
