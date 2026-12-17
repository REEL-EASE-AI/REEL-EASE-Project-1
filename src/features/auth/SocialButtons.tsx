import { LoaderCircle } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../../app/AuthProvider'
import { DiscordIcon, GitHubIcon, GoogleIcon } from '../../components/ui/BrandIcons'
import { Notice } from '../../components/ui/Notice'
import { cn } from '../../lib/cn'
import type { SocialProvider } from '../../services/types'

const PROVIDERS: Array<{ id: SocialProvider; name: string; Icon: typeof GoogleIcon }> = [
  { id: 'google', name: 'Google', Icon: GoogleIcon },
  { id: 'github', name: 'GitHub', Icon: GitHubIcon },
  { id: 'discord', name: 'Discord', Icon: DiscordIcon },
]

/** "Continue with" buttons for the log-in page. The provider does the sign-in; we only start it and wait for the way back. */
export function SocialButtons({ disabled }: { disabled?: boolean }) {
  const { signInWithProvider } = useAuth()
  const [pending, setPending] = useState<SocialProvider | null>(null)
  const [message, setMessage] = useState<string | null>(null)

  const start = async (id: SocialProvider) => {
    setMessage(null)
    setPending(id)
    try {
      // Online, this sends the browser to the provider and the page is left behind.
      await signInWithProvider(id)
    } catch (e) {
      setMessage(e instanceof Error ? e.message : 'Could not start the sign-in')
      setPending(null)
    }
  }

  return (
    <div className="mt-6">
      <div className="flex items-center gap-3 text-[12px] text-ink3">
        <span aria-hidden="true" className="h-px flex-1 bg-line" />or continue with<span aria-hidden="true" className="h-px flex-1 bg-line" />
      </div>
      <div className="mt-4 flex items-center justify-center gap-7">
        {PROVIDERS.map(({ id, name, Icon }) => (
          <button key={id} type="button" onClick={() => void start(id)} disabled={disabled || pending !== null}
            aria-label={pending === id ? `Opening ${name}` : `Continue with ${name}`}
            className={cn('inline-flex h-10 w-10 items-center justify-center rounded-full',
              'transition-transform duration-150 ease-calm hover:scale-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:scale-100')}>
            {pending === id ? <LoaderCircle size={26} className="animate-spin text-ink3" aria-hidden="true" /> : <Icon size={28} />}
          </button>
        ))}
      </div>
      {message && <div className="mt-3"><Notice>{message}</Notice></div>}
    </div>
  )
}
