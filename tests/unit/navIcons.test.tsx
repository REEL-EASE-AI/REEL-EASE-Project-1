import { cleanup, render } from '@testing-library/react'
import { DashboardIcon, ProgressIcon, ScheduleIcon, SettingsIcon, TasksIcon } from '../../src/components/ui/NavIcons'

/** The icons of the main places are modern duotone ones: a round-ended outline, with a soft tint of the same colour inside the shapes. */
afterEach(() => cleanup())

const ALL = { Dashboard: DashboardIcon, Tasks: TasksIcon, Schedule: ScheduleIcon, Progress: ProgressIcon, Settings: SettingsIcon }

describe('the icons of the main places', () => {
  for (const [name, Icon] of Object.entries(ALL)) {
    it(`${name} is drawn in the colour of the text round it, with round ends, and a soft tint inside its shapes`, () => {
      const { container } = render(<Icon />)
      const svg = container.querySelector('svg')!
      expect(svg).toHaveAttribute('viewBox', '0 0 24 24')
      expect(svg).toHaveAttribute('stroke', 'currentColor')
      expect(svg).toHaveAttribute('stroke-linecap', 'round')
      expect(svg).toHaveAttribute('stroke-linejoin', 'round')
      expect(svg).toHaveAttribute('fill', 'none')
      const tinted = [...svg.querySelectorAll('[fill-opacity]')]
      expect(tinted.length).toBeGreaterThan(0)
      for (const shape of tinted) { expect(shape).toHaveAttribute('fill', 'currentColor'); expect(shape).toHaveAttribute('fill-opacity', '0.16') }
    })
  }

  it('take the size, line weight, class and the other attributes they are given, like the line icons used elsewhere', () => {
    const { container } = render(<TasksIcon size={18} strokeWidth={1.75} className="shrink-0 text-accent" aria-hidden="true" />)
    const svg = container.querySelector('svg')!
    expect(svg).toHaveAttribute('width', '18')
    expect(svg).toHaveAttribute('height', '18')
    expect(svg).toHaveAttribute('stroke-width', '1.75')
    expect(svg).toHaveClass('shrink-0', 'text-accent')
    expect(svg).toHaveAttribute('aria-hidden', 'true')
  })

  it('are 24 by 24 and a little heavier than hairline when nothing is said', () => {
    const { container } = render(<DashboardIcon />)
    const svg = container.querySelector('svg')!
    expect(svg).toHaveAttribute('width', '24')
    expect(svg).toHaveAttribute('stroke-width', '1.75')
  })
})
