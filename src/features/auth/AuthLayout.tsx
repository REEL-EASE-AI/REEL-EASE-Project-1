import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { DotWave } from '../../components/ui/DotWave'
import { Logo } from '../../components/ui/Logo'
import hero from '../../assets/auth-hero.png'

export function AuthLayout({ title, sub, children, footer }: { title: string; sub: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="isolate grid min-h-app lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      <DotWave />
      {/* Beside the picture the form side is exactly the height of the window and draws no scroll bar: on a short window its spacing
          tightens until the whole form fits. Only a window too short even for that lets it scroll, and then with no bar drawn.
          On a phone there is one column and the page scrolls. */}
      <div className="auth-side no-scrollbar flex flex-col px-5 py-6 sm:px-10 lg:h-screen lg:overflow-y-auto">
        <Link to="/" aria-label="Taskflo home"><Logo /></Link>
        <div className="auth-body mx-auto flex w-full max-w-[380px] flex-1 flex-col justify-center py-12">
          <h1 className="auth-title text-[34px] font-semibold leading-[1.15]">{title}</h1>
          <p className="auth-sub mt-2 text-ink2">{sub}</p>
          <div className="auth-form mt-8">{children}</div>
          <p className="auth-foot mt-6 text-center text-[14px] text-ink2">{footer}</p>
        </div>
      </div>
      <aside aria-hidden="true" className="relative hidden overflow-hidden border-l border-line bg-raised lg:sticky lg:top-0 lg:block lg:h-screen lg:self-start">
        {/* The panel is always exactly the height of the window, however tall the form beside it is (the log-in form is
            taller than the sign-up one), so the picture looks the same on both pages. It fills the panel edge to edge:
            it is scaled, never stretched, until it covers the panel, and what overflows is cropped from the right (and
            from top and bottom equally on a wide, short window), so the headline on the left stays. The panel is half
            the window wide, so its shape changes with the screen. Lazy, so phones (where it is hidden) never download it. */}
        <img src={hero} alt="" width={1409} height={1116} loading="lazy" decoding="async"
          className="absolute inset-0 h-full w-full object-cover object-left" />
      </aside>
    </div>
  )
}
