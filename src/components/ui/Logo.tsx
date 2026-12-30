import lockupDark from '../../assets/logo/taskflo-dark.png'
import lockupLight from '../../assets/logo/taskflo-light.png'
import markUrl from '../../assets/logo/mark.png'

// The logo files are the ones in "New Logo", cut to the logo (the empty margin removed), scaled to three times the size they are shown at, and
// otherwise untouched. The two lockups have the same size on purpose, so switching between light and dark does not move anything.
const LOCKUP = 627 / 192 // width over height of both lockups
const MARK = 240 / 256 // width over height of the mark

/**
 * The logo: the mark with the name beside it, in the colours that suit the theme (black letters on light, white on dark). With `mark` only the
 * mark (the caller supplies the accessible name). With `white` the whole logo is plain white, for a solid blue background (the footer). `size` is the size the logo was first
 * drawn at, so places that pass it keep their proportions.
 */
export function Logo({ size = 18, mark, white }: { size?: number; mark?: boolean; white?: boolean }) {
  if (mark) {
    const height = size + 4
    return <img src={markUrl} alt="" aria-hidden="true" draggable={false} width={Math.round(height * MARK)} height={height} className="block shrink-0" />
  }
  const height = Math.round(size * 1.6)
  const width = Math.round(height * LOCKUP)
  if (white) {
    return (
      <span role="img" aria-label="Taskflo" className="inline-flex shrink-0" style={{ width, height }}>
        <img src={lockupLight} alt="" aria-hidden="true" draggable={false} width={width} height={height} className="block brightness-0 invert" />
      </span>
    )
  }
  return (
    <span role="img" aria-label="Taskflo" className="inline-flex shrink-0" style={{ width, height }}>
      <img src={lockupLight} alt="" aria-hidden="true" draggable={false} width={width} height={height} className="block dark:hidden" />
      <img src={lockupDark} alt="" aria-hidden="true" draggable={false} width={width} height={height} className="hidden dark:block" />
    </span>
  )
}
