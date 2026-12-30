/** @type {import('tailwindcss').Config} */
const v = (name) => `rgb(var(--${name}) / <alpha-value>)`
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{ts,tsx}'],
  theme: {
    extend: {
      // Shapes of screen, not only widths. `short`: a phone on its side, where the bars across the top and bottom would take most of the height.
      // `roomy`: wide enough and tall enough for the chat to be a window over the page; a phone on its side is wide, but not tall, so it fills the screen.
      // `xs`: the width of a Fold's cover screen and up (340px). The `min-[340px]:` form generates nothing here because of the two raw screens below, so a width is named instead.
      screens: {
        xs: '340px',
        short: { raw: '(max-height: 500px) and (orientation: landscape)' },
        roomy: { raw: '(min-width: 640px) and (min-height: 501px)' },
      },
      colors: {
        backdrop: v('backdrop'),
        page: v('page'),
        card: v('card'),
        raised: v('raised'),
        ink: v('ink'),
        ink2: v('ink2'),
        ink3: v('ink3'),
        line: 'rgb(var(--ink) / 0.09)',
        accent: { DEFAULT: v('accent'), hover: v('accent-hover'), soft: 'rgb(var(--accent) / 0.12)' },
        danger: '#e5484d',
        // The see-through wash behind a pop-up card: dark blue at 60% in the light theme, black at 70% in the dark theme.
        scrim: 'rgb(var(--scrim) / var(--scrim-alpha))',
      },
      fontFamily: {
        sans: ['"Plus Jakarta Sans Variable"', 'system-ui', 'sans-serif'],
        serif: ['"Plus Jakarta Sans Variable"', 'system-ui', 'sans-serif'],
        mono: ['"JetBrains Mono Variable"', 'ui-monospace', 'monospace'],
        brand: ['Gerdox', '"Plus Jakarta Sans Variable"', 'system-ui', 'sans-serif'],
      },
      borderRadius: { control: '12px', card: '18px', panel: '24px', frame: '28px' },
      boxShadow: {
        small: '0 1px 2px rgba(16,24,40,0.04)',
        float: '0 12px 32px rgba(16,24,40,0.10)',
        glow: '0 14px 28px -12px rgb(var(--accent) / 0.55)',
      },
      transitionTimingFunction: { calm: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      keyframes: {
        rise: { from: { opacity: '0', transform: 'translateY(8px)' }, to: { opacity: '1', transform: 'none' } },
      },
      animation: { rise: 'rise 400ms cubic-bezier(0.22,1,0.36,1) both' },
    },
  },
  plugins: [],
}
