import type { ReactNode, SVGProps } from 'react'

/**
 * The icons of the app's main places (the rail on a desktop, the tab bar on a phone) and of Settings. Drawn in the modern duotone way: a round-ended
 * outline with a soft tint of the same colour inside the shapes, so they read as pieces and not as bare lines. They take the colour of the text round
 * them (so the page you are on is blue like its word), and the same `size`, `strokeWidth` and `className` as the line icons used everywhere else.
 */
export interface NavIconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> { size?: number; strokeWidth?: number }
export type NavIcon = (props: NavIconProps) => ReactNode

/** How much of the colour fills a shape. */
const TINT = 0.16
const tint = { fill: 'currentColor', fillOpacity: TINT } as const

function Base({ size = 24, strokeWidth = 1.75, children, ...rest }: NavIconProps & { children: ReactNode }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={strokeWidth}
      strokeLinecap="round" strokeLinejoin="round" {...rest}>
      {children}
    </svg>
  )
}

/** Four panels of different sizes, laid out like the dashboard. */
export const DashboardIcon: NavIcon = (props) => (
  <Base {...props}>
    <rect x="3.5" y="3.5" width="7.5" height="9.5" rx="2.5" {...tint} />
    <rect x="13" y="3.5" width="7.5" height="5.5" rx="2.5" {...tint} />
    <rect x="13" y="11" width="7.5" height="9.5" rx="2.5" {...tint} />
    <rect x="3.5" y="15" width="7.5" height="5.5" rx="2.5" {...tint} />
  </Base>
)

/** A rounded card with a tick. */
export const TasksIcon: NavIcon = (props) => (
  <Base {...props}>
    <rect x="3.5" y="3.5" width="17" height="17" rx="5" {...tint} />
    <path d="M8.2 12.3l2.6 2.6 5-5.4" />
  </Base>
)

/** A calendar page: two rings, a heading, and the days as dots. */
export const ScheduleIcon: NavIcon = (props) => (
  <Base {...props}>
    <rect x="3.5" y="5" width="17" height="15.5" rx="4.5" {...tint} />
    <path d="M3.5 10h17M8 3v3.5M16 3v3.5" />
    <g fill="currentColor" stroke="none">
      <circle cx="8.5" cy="14.8" r="1" /><circle cx="12" cy="14.8" r="1" /><circle cx="15.5" cy="14.8" r="1" />
    </g>
  </Base>
)

/** Three bars of different heights. */
export const ProgressIcon: NavIcon = (props) => (
  <Base {...props}>
    <rect x="4" y="11.5" width="4" height="8.5" rx="1.5" {...tint} />
    <rect x="10" y="4" width="4" height="16" rx="1.5" {...tint} />
    <rect x="16" y="8" width="4" height="12" rx="1.5" {...tint} />
  </Base>
)

/** Two sliders. */
export const SettingsIcon: NavIcon = (props) => (
  <Base {...props}>
    <path d="M4 7h8.4M17.6 7H20M4 17h2.4M11.6 17H20" />
    <circle cx="15" cy="7" r="2.6" {...tint} />
    <circle cx="9" cy="17" r="2.6" {...tint} />
  </Base>
)
