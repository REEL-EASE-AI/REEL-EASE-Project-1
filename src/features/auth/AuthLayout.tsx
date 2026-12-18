import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Logo } from '../../components/ui/Logo'
import hero from '../../assets/auth-hero.png'

export function AuthLayout({ title, sub, children, footer }: { title: string; sub: string; children: ReactNode; footer: ReactNode }) {
  return (
    <div className="grid min-h-screen lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
      {/* Beside the picture the form side scrolls by itself, so its scroll bar sits on the line between the two sides, not at the
          edge of the window. On a phone there is one column and the page scrolls. */}
      <div className="rail-scroll flex flex-col px-5 py-6 sm:px-10 lg:h-screen lg:overflow-y-auto">
        <Link to="/" aria-label="Taskflo home"><Logo /></Link>
        <div className="mx-auto flex w-full max-w-[380px] flex-1 flex-col justify-center py-12">
          <h1 className="text-[34px] font-semibold leading-[1.15]">{title}</h1>
          <p className="mt-2 text-ink2">{sub}</p>
          <div className="mt-8">{children}</div>
          <p className="mt-6 text-center text-[14px] text-ink2">{footer}</p>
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
