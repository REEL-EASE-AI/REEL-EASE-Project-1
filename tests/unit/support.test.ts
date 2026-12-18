import { supportEmail, supportMailto } from '../../src/lib/support'

afterEach(() => vi.unstubAllEnvs())

describe('the support address', () => {
  it('is empty until one is set', () => {
    vi.stubEnv('VITE_SUPPORT_EMAIL', '')
    expect(supportEmail()).toBe('')
  })

  it('accepts a plain address, trimmed', () => {
    vi.stubEnv('VITE_SUPPORT_EMAIL', '  support@mail.example.org ')
    expect(supportEmail()).toBe('support@mail.example.org')
  })

  it.each(['help', 'help@example', 'a b@example.org', 'help@example.org?cc=x@y.com', 'help@example.org,other@example.org', '<help@example.org>', 'mailto:help@example.org'])(
    'refuses %s',
    (v) => { vi.stubEnv('VITE_SUPPORT_EMAIL', v); expect(supportEmail()).toBe('') },
  )

  it('makes a message with a subject and nothing else', () => {
    expect(supportMailto('help@example.org')).toBe('mailto:help@example.org?subject=Taskflo%20support')
  })
})
