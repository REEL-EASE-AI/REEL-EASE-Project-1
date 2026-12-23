import { gmailCompose, supportEmail, supportLink, supportMailto } from '../../src/lib/support'

const before = window.matchMedia
afterEach(() => { vi.unstubAllEnvs(); window.matchMedia = before })
/** Pretend to be a phone (nothing can hover) or a computer. */
const device = (touch: boolean) => { window.matchMedia = ((q: string) => ({ media: q, matches: touch && q.includes('hover: none'), addEventListener() {}, removeEventListener() {} })) as unknown as typeof window.matchMedia }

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

describe('writing to the team from a link', () => {
  it('opens Gmail’s compose window, to the support address with the subject filled in, when there is no way to know a mail app is set up: on a computer', () => {
    device(false)
    expect(gmailCompose('help@example.org')).toBe('https://mail.google.com/mail/?view=cm&fs=1&to=help%40example.org&su=Taskflo%20support')
    expect(supportLink('help@example.org')).toEqual({ href: 'https://mail.google.com/mail/?view=cm&fs=1&to=help%40example.org&su=Taskflo%20support', target: '_blank', rel: 'noopener noreferrer' })
  })
  it('puts the subject of the page in it when it is written from a page', () => {
    device(false)
    expect(supportLink('help@example.org', 'About the Terms').href).toBe('https://mail.google.com/mail/?view=cm&fs=1&to=help%40example.org&su=About%20the%20Terms')
  })
  it('keeps a plain address and subject safe in the address: nothing in them can add a recipient or a field', () => {
    device(false)
    const url = new URL(gmailCompose('help@example.org', 'a&to=x@y.com#z'))
    expect(url.searchParams.get('to')).toBe('help@example.org')
    expect(url.searchParams.get('su')).toBe('a&to=x@y.com#z')
    expect(url.searchParams.getAll('to')).toHaveLength(1)
  })
  it('is the plain mailto: link, in the same tab, on a phone or a tablet, where the mail app is the right place', () => {
    device(true)
    expect(supportLink('help@example.org')).toEqual({ href: 'mailto:help@example.org?subject=Taskflo%20support' })
  })
  it('is Gmail when the browser cannot say whether anything can hover', () => {
    window.matchMedia = undefined as unknown as typeof window.matchMedia
    expect(supportLink('help@example.org').href).toMatch(/^https:\/\/mail\.google\.com\//)
  })
})
