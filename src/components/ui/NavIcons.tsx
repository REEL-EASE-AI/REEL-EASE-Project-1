import type { ReactNode, SVGProps } from 'react'
import { glyphOf, pixelIcon, type Glyph } from './PixelIcons'

/**
 * The icons of the app's main places (the rail on a desktop, the tab bar on a phone) and of Settings. Pixel art like every other icon in the app:
 * a one-pixel outline in the colour of the text round it (so the page you are on is blue like its word), with the same `size` and `className` as the
 * other icons.
 */
export interface NavIconProps extends Omit<SVGProps<SVGSVGElement>, 'children'> { size?: number; strokeWidth?: number }
export type NavIcon = (props: NavIconProps) => ReactNode

/** Four panels of different sizes, laid out like the dashboard. */
const DASHBOARD: Glyph = [
  '#####.#####',
  '#...#.#...#',
  '#...#.#...#',
  '#...#.#####',
  '#...#......',
  '#...#.#####',
  '#####.#...#',
  '......#...#',
  '#####.#...#',
  '#...#.#...#',
  '#####.#####',
]

/** A card with a tick. */
const TASKS: Glyph = [
  '###########',
  '#.........#',
  '#.........#',
  '#.......#.#',
  '#......#..#',
  '#.#...#...#',
  '#..#.#....#',
  '#...#.....#',
  '#.........#',
  '#.........#',
  '###########',
]

/** Three bars of different heights. */
const PROGRESS: Glyph = [
  '....###....',
  '....#.#....',
  '....#.#....',
  '....#.#.###',
  '....#.#.#.#',
  '###.#.#.#.#',
  '#.#.#.#.#.#',
  '#.#.#.#.#.#',
  '#.#.#.#.#.#',
  '#.#.#.#.#.#',
  '###.###.###',
]

/** Two sliders. */
const SETTINGS: Glyph = [
  '.......###.',
  '########.##',
  '.......###.',
  '...........',
  '...........',
  '...........',
  '.###.......',
  '##.########',
  '.###.......',
]

export const DashboardIcon: NavIcon = pixelIcon('DashboardIcon', DASHBOARD)
export const TasksIcon: NavIcon = pixelIcon('TasksIcon', TASKS)
/** A calendar page. */
export const ScheduleIcon: NavIcon = pixelIcon('ScheduleIcon', glyphOf('CalendarDays'))
export const ProgressIcon: NavIcon = pixelIcon('ProgressIcon', PROGRESS)
export const SettingsIcon: NavIcon = pixelIcon('SettingsIcon', SETTINGS)
