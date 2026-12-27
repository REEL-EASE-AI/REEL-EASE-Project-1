import { cleanup, render } from '@testing-library/react'
import { DashboardIcon, ProgressIcon, ScheduleIcon, SettingsIcon, TasksIcon } from '../../src/components/ui/NavIcons'

/** The icons of the main places are pixel art like the rest: a one-pixel outline in the colour of the text round it. */
afterEach(() => cleanup())

const ALL = { Dashboard: DashboardIcon, Tasks: TasksIcon, Schedule: ScheduleIcon, Progress: ProgressIcon, Settings: SettingsIcon }

describe('the icons of the main places', () => {
  for (const [name, Icon] of Object.entries(ALL)) {
    it(`${name} is pixels with hard edges, in the colour of the text round it`, () => {
      const { container } = render(<Icon />)
      const svg = container.querySelector('svg')!
      expect(svg).toHaveAttribute('viewBox', '0 0 13 13')
      expect(svg).toHaveAttribute('fill', 'currentColor')
      expect(svg).toHaveAttribute('shape-rendering', 'crispEdges')
      expect(svg).toHaveClass('pixel-icon')
      expect(svg.querySelectorAll('path')).toHaveLength(1)
      expect(svg.querySelector('path')!.getAttribute('d')).toMatch(/^M\d+ \d+h\d+v1h-\d+z/)
    })
  }

  it('take the size, class and the other attributes they are given, like the other icons used elsewhere', () => {
    const { container } = render(<TasksIcon size={18} className="shrink-0 text-accent" aria-hidden="true" />)
    const svg = container.querySelector('svg')!
    expect(svg).toHaveAttribute('width', '18')
    expect(svg).toHaveAttribute('height', '18')
    expect(svg).toHaveClass('shrink-0', 'text-accent')
    expect(svg).toHaveAttribute('aria-hidden', 'true')
  })

  it('are 24 by 24 when nothing is said, and a line weight is not used (a pixel is a pixel)', () => {
    const { container } = render(<DashboardIcon strokeWidth={3} />)
    const svg = container.querySelector('svg')!
    expect(svg).toHaveAttribute('width', '24')
    expect(svg).not.toHaveAttribute('stroke-width')
    expect(svg).toHaveAttribute('stroke', 'none')
  })
})
