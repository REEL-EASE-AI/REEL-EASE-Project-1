import { forwardRef } from 'react'
import type { LucideIcon, LucideProps } from 'lucide-react'
import { cn } from '../../lib/cn'

/**
 * The app's icons, drawn as pixel art: one-pixel outlines on a grid at most 11 by 11, in the colour of the text round them. They take the same
 * props as the icons from lucide-react (size, className, aria-hidden, a ref) so one stands in for the other. (The arrows are the dotted ones in
 * DotArrows.) How heavy a line is does not change: a pixel is a pixel, so `strokeWidth` is not used.
 */

/** A glyph is its rows, top to bottom: `#` is a pixel, `.` is not. All the rows of one glyph are as wide as each other. */
export type Glyph = readonly string[]

/** The picture is 13 pixels wide and high, so a glyph of 11 has a pixel of room all round it. */
export const GRID = 13

/** Puts pixels on a glyph: `[column, row]`, where the glyph is wide and high enough, and clears them where `on` is false. */
function paint(rows: Glyph, pixels: ReadonlyArray<readonly [number, number]>, on = true): Glyph {
  const grid = rows.map((r) => r.split(''))
  for (const [x, y] of pixels) if (grid[y]?.[x] !== undefined) grid[y]![x] = on ? '#' : '.'
  return grid.map((r) => r.join(''))
}

/** A line drawn across a glyph from its top left to its bottom right: how the "off" icons are told from the icons they are made from. */
function slash(rows: Glyph): Glyph {
  const h = rows.length
  const w = rows[0]!.length
  const n = Math.max(w, h)
  return paint(rows, Array.from({ length: n }, (_, i) => [Math.round((i * (w - 1)) / (n - 1)), Math.round((i * (h - 1)) / (n - 1))] as const))
}

const CIRCLE: Glyph = [
  '...#####...',
  '..#.....#..',
  '.#.......#.',
  '#.........#',
  '#.........#',
  '#.........#',
  '#.........#',
  '#.........#',
  '.#.......#.',
  '..#.....#..',
  '...#####...',
]
const CLOCK = paint(CIRCLE, [[5, 2], [5, 3], [5, 4], [5, 5], [6, 5], [7, 5]])
const CALENDAR: Glyph = [
  '..#.....#..',
  '###########',
  '#.........#',
  '###########',
  '#.........#',
  '#..#.#.#..#',
  '#.........#',
  '#..#.#....#',
  '#.........#',
  '###########',
]
const EYE: Glyph = [
  '...#####...',
  '.##.....##.',
  '#...###...#',
  '#...#.#...#',
  '#...###...#',
  '.##.....##.',
  '...#####...',
]
const MIC: Glyph = [
  '....###....',
  '...#...#...',
  '...#...#...',
  '...#...#...',
  '...#...#...',
  '....###....',
  '.#.......#.',
  '..#.....#..',
  '...#####...',
  '.....#.....',
  '...#####...',
]
const CLOUD: Glyph = [
  '....###....',
  '...#...#...',
  '.##.....##.',
  '#.........#',
  '#.........#',
  '.#########.',
]

const GLYPHS = {
  Plus: [
    '....#....',
    '....#....',
    '....#....',
    '....#....',
    '#########',
    '....#....',
    '....#....',
    '....#....',
    '....#....',
  ],
  X: [
    '#.......#',
    '.#.....#.',
    '..#...#..',
    '...#.#...',
    '....#....',
    '...#.#...',
    '..#...#..',
    '.#.....#.',
    '#.......#',
  ],
  Check: [
    '........#',
    '.......#.',
    '#.....#..',
    '.#...#...',
    '..#.#....',
    '...#.....',
  ],
  CheckCheck: [
    '........#.#',
    '.......#.#.',
    '#.....#.#..',
    '.#...#.#...',
    '..#.#.#....',
    '...#.#.....',
  ],
  CalendarDays: CALENDAR,
  CalendarRange: [
    '..#.....#..',
    '###########',
    '#.........#',
    '###########',
    '#.........#',
    '#.#######.#',
    '#.........#',
    '#.........#',
    '#.........#',
    '###########',
  ],
  Trash2: [
    '....###....',
    '.#########.',
    '..#.....#..',
    '..#.#.#.#..',
    '..#.#.#.#..',
    '..#.#.#.#..',
    '..#.#.#.#..',
    '..#.....#..',
    '..#######..',
  ],
  Search: [
    '..#####....',
    '.#.....#...',
    '.#.....#...',
    '.#.....#...',
    '.#.....#...',
    '.#.....#...',
    '..######...',
    '........#..',
    '.........#.',
    '..........#',
  ],
  Mic: MIC,
  MicOff: slash(MIC),
  Pencil: [
    '......###',
    '.....#.#.',
    '....#.#..',
    '...#.#...',
    '..#.#....',
    '.#.#.....',
    '#.#......',
    '##.......',
  ],
  AlarmClock: paint(CLOCK, [[0, 0], [1, 0], [0, 1], [10, 0], [9, 0], [10, 1]]),
  Clock: CLOCK,
  History: paint(CLOCK, [[0, 0], [1, 0], [0, 1]]),
  Bell: [
    '....#....',
    '..#####..',
    '.#.....#.',
    '.#.....#.',
    '.#.....#.',
    '.#.....#.',
    '#.......#',
    '#.......#',
    '#########',
    '.........',
    '...###...',
  ],
  ListChecks: [
    '...#.......',
    '#.#..######',
    '.#.........',
    '...........',
    '...#.......',
    '#.#..######',
    '.#.........',
    '...........',
    '...#.......',
    '#.#..######',
    '.#.........',
  ],
  ListOrdered: [
    '##..#######',
    '##.........',
    '...........',
    '...........',
    '##..#######',
    '##.........',
    '...........',
    '...........',
    '##..#######',
    '##.........',
  ],
  Mail: [
    '###########',
    '##.......##',
    '#.#.....#.#',
    '#..#...#..#',
    '#...#.#...#',
    '#....#....#',
    '#.........#',
    '###########',
  ],
  Sparkles: [
    '........#..',
    '.......###.',
    '...#....#..',
    '...#.......',
    '..###......',
    '#######....',
    '..###......',
    '...#.......',
    '...#.......',
  ],
  LoaderCircle: [
    '..###....',
    '.#.......',
    '#........',
    '#.......#',
    '#.......#',
    '#.......#',
    '#.......#',
    '.#.....#.',
    '..#####..',
  ],
  MessageSquare: [
    '###########',
    '#.........#',
    '#.........#',
    '#.........#',
    '#.........#',
    '#.........#',
    '###########',
    '.#.........',
    '#..........',
  ],
  ShieldCheck: [
    '.#########.',
    '#.........#',
    '#......#..#',
    '#.....#...#',
    '#.#..#....#',
    '#..##.....#',
    '.#.......#.',
    '..#.....#..',
    '...#...#...',
    '....#.#....',
    '.....#.....',
  ],
  CircleHelp: paint(CIRCLE, [[4, 2], [5, 2], [6, 2], [3, 3], [7, 3], [7, 4], [5, 5], [6, 5], [5, 6], [5, 8]]),
  AlertCircle: paint(CIRCLE, [[5, 2], [5, 3], [5, 4], [5, 5], [5, 6], [5, 8]]),
  Info: paint(CIRCLE, [[5, 2], [5, 4], [5, 5], [5, 6], [5, 7], [5, 8]]),
  Square: [
    '#########',
    '#.......#',
    '#.......#',
    '#.......#',
    '#.......#',
    '#.......#',
    '#.......#',
    '#.......#',
    '#########',
  ],
  CircleStop: paint(CIRCLE, [[4, 4], [5, 4], [6, 4], [4, 5], [5, 5], [6, 5], [4, 6], [5, 6], [6, 6]]),
  Volume2: [
    '....#.....',
    '...##...#.',
    '####..#..#',
    '#..#..#..#',
    '#..#..#..#',
    '####..#..#',
    '...##...#.',
    '....#.....',
  ],
  ChartNoAxesColumn: [
    '....##....',
    '....##.##.',
    '....##.##.',
    '##..##.##.',
    '##..##.##.',
    '##..##.##.',
    '##..##.##.',
    '##..##.##.',
  ],
  MoreHorizontal: [
    '##.##.##',
    '##.##.##',
  ],
  EllipsisVertical: [
    '##',
    '##',
    '..',
    '##',
    '##',
    '..',
    '##',
    '##',
  ],
  Menu: [
    '###########',
    '...........',
    '###########',
    '...........',
    '###########',
  ],
  Download: [
    '.....#.....',
    '.....#.....',
    '.....#.....',
    '.....#.....',
    '..#..#..#..',
    '...#.#.#...',
    '....###....',
    '.....#.....',
    '...........',
    '#.........#',
    '###########',
  ],
  Phone: [
    '#######',
    '#.....#',
    '#.....#',
    '#.....#',
    '#.....#',
    '#.....#',
    '#.....#',
    '#.....#',
    '#.....#',
    '#..#..#',
    '#######',
  ],
  Globe: [
    '...#####...',
    '..#..#..#..',
    '.#..#.#..#.',
    '#...#.#...#',
    '#...#.#...#',
    '###########',
    '#...#.#...#',
    '#...#.#...#',
    '.#..#.#..#.',
    '..#..#..#..',
    '...#####...',
  ],
  UserRound: [
    '...###...',
    '..#...#..',
    '..#...#..',
    '..#...#..',
    '...###...',
    '.........',
    '.#######.',
    '#.......#',
    '#.......#',
  ],
  CloudOff: slash(CLOUD),
  Eye: EYE,
  EyeOff: slash(EYE),
  Moon: [
    '....#......',
    '..##.......',
    '.#.#.......',
    '.#.#.......',
    '#..#.......',
    '#...#......',
    '#....#.....',
    '.#....##.#.',
    '.#......##.',
    '..##...##..',
    '....###....',
  ],
  Sun: [
    '.....#.....',
    '.#...#...#.',
    '..#.....#..',
    '....###....',
    '...#...#...',
    '#..#...#..#',
    '...#...#...',
    '....###....',
    '..#.....#..',
    '.#...#...#.',
    '.....#.....',
  ],
  BookOpen: [
    '.####.####.',
    '#....#....#',
    '#....#....#',
    '#....#....#',
    '#....#....#',
    '#....#....#',
    '.####.####.',
  ],
  KeyRound: [
    '.###.......',
    '#...#......',
    '#...#######',
    '#...#...#.#',
    '.###.......',
  ],
  LogIn: [
    '......#####',
    '......#...#',
    '...#..#...#',
    '....#.#...#',
    '#######...#',
    '....#.#...#',
    '...#..#...#',
    '......#...#',
    '......#####',
  ],
  MapPin: [
    '..#####..',
    '.#.....#.',
    '#.......#',
    '#...#...#',
    '#.......#',
    '.#.....#.',
    '..#...#..',
    '...#.#...',
    '....#....',
  ],
  AtSign: [
    '..#####..',
    '.#.....#.',
    '#..###..#',
    '#.#...#.#',
    '#.#...#.#',
    '#.#..###.',
    '#..##..#.',
    '.#.......',
    '..#####..',
  ],
  Camera: [
    '...####....',
    '###########',
    '#.........#',
    '#...###...#',
    '#..#...#..#',
    '#..#...#..#',
    '#..#...#..#',
    '#...###...#',
    '###########',
  ],
  Share: [
    '.....#.....',
    '....###....',
    '...#.#.#...',
    '..#..#..#..',
    '.....#.....',
    '#....#....#',
    '#....#....#',
    '#.........#',
    '#.........#',
    '#.........#',
    '###########',
  ],
  Undo2: [
    '...#.......',
    '..#........',
    '.#.........',
    '#########..',
    '.#.......#.',
    '..#......#.',
    '...#.....#.',
    '.........#.',
    '........#..',
    '...#####...',
  ],
} satisfies Record<string, Glyph>

const SIZE_CHECK = Object.entries(GLYPHS)
if (import.meta.env?.DEV) {
  for (const [name, rows] of SIZE_CHECK) {
    const w = rows[0]!.length
    if (rows.length > GRID - 2 || w > GRID - 2 || rows.some((r) => r.length !== w)) console.warn(`PixelIcons: ${name} is not a glyph of at most 11 by 11 with equal rows`)
  }
}

/** The path of a glyph, each row's runs of pixels as rectangles, centred in the picture. */
export function glyphPath(rows: Glyph): string {
  const w = rows[0]!.length
  const left = Math.floor((GRID - w) / 2)
  const top = Math.floor((GRID - rows.length) / 2)
  let d = ''
  rows.forEach((row, y) => {
    for (const run of row.matchAll(/#+/g)) d += `M${left + run.index} ${top + y}h${run[0].length}v1h-${run[0].length}z`
  })
  return d
}

/** An icon that is drawn from a glyph. */
export function pixelIcon(name: string, rows: Glyph): LucideIcon {
  const d = glyphPath(rows)
  const own = `pixel-icon pixel-${name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase()}`
  const Icon = forwardRef<SVGSVGElement, LucideProps>(function PixelIcon(
    { size = 24, color = 'currentColor', className, strokeWidth: _stroke, absoluteStrokeWidth: _absolute, children: _children, ...rest }, ref,
  ) {
    return (
      <svg ref={ref} xmlns="http://www.w3.org/2000/svg" width={size} height={size} viewBox={`0 0 ${GRID} ${GRID}`} fill={color} stroke="none"
        shapeRendering="crispEdges" className={cn(own, className)} {...rest}>
        <path d={d} />
      </svg>
    )
  })
  Icon.displayName = name
  return Icon as LucideIcon
}

export const GLYPH_NAMES = Object.keys(GLYPHS) as Array<keyof typeof GLYPHS>
export const glyphOf = (name: keyof typeof GLYPHS): Glyph => GLYPHS[name]

export const Plus = pixelIcon('Plus', GLYPHS.Plus)
export const X = pixelIcon('X', GLYPHS.X)
export const Check = pixelIcon('Check', GLYPHS.Check)
export const CheckCheck = pixelIcon('CheckCheck', GLYPHS.CheckCheck)
export const CalendarDays = pixelIcon('CalendarDays', GLYPHS.CalendarDays)
export const CalendarRange = pixelIcon('CalendarRange', GLYPHS.CalendarRange)
export const Trash2 = pixelIcon('Trash2', GLYPHS.Trash2)
export const Search = pixelIcon('Search', GLYPHS.Search)
export const Mic = pixelIcon('Mic', GLYPHS.Mic)
export const MicOff = pixelIcon('MicOff', GLYPHS.MicOff)
export const Pencil = pixelIcon('Pencil', GLYPHS.Pencil)
export const AlarmClock = pixelIcon('AlarmClock', GLYPHS.AlarmClock)
export const Clock = pixelIcon('Clock', GLYPHS.Clock)
export const History = pixelIcon('History', GLYPHS.History)
export const Bell = pixelIcon('Bell', GLYPHS.Bell)
export const ListChecks = pixelIcon('ListChecks', GLYPHS.ListChecks)
export const ListOrdered = pixelIcon('ListOrdered', GLYPHS.ListOrdered)
export const Mail = pixelIcon('Mail', GLYPHS.Mail)
export const Sparkles = pixelIcon('Sparkles', GLYPHS.Sparkles)
export const LoaderCircle = pixelIcon('LoaderCircle', GLYPHS.LoaderCircle)
export const MessageSquare = pixelIcon('MessageSquare', GLYPHS.MessageSquare)
export const ShieldCheck = pixelIcon('ShieldCheck', GLYPHS.ShieldCheck)
export const CircleHelp = pixelIcon('CircleHelp', GLYPHS.CircleHelp)
export const AlertCircle = pixelIcon('AlertCircle', GLYPHS.AlertCircle)
export const Info = pixelIcon('Info', GLYPHS.Info)
export const Square = pixelIcon('Square', GLYPHS.Square)
export const CircleStop = pixelIcon('CircleStop', GLYPHS.CircleStop)
export const Volume2 = pixelIcon('Volume2', GLYPHS.Volume2)
export const ChartNoAxesColumn = pixelIcon('ChartNoAxesColumn', GLYPHS.ChartNoAxesColumn)
export const MoreHorizontal = pixelIcon('MoreHorizontal', GLYPHS.MoreHorizontal)
export const EllipsisVertical = pixelIcon('EllipsisVertical', GLYPHS.EllipsisVertical)
export const Menu = pixelIcon('Menu', GLYPHS.Menu)
export const Download = pixelIcon('Download', GLYPHS.Download)
export const Phone = pixelIcon('Phone', GLYPHS.Phone)
export const Globe = pixelIcon('Globe', GLYPHS.Globe)
export const UserRound = pixelIcon('UserRound', GLYPHS.UserRound)
export const CloudOff = pixelIcon('CloudOff', GLYPHS.CloudOff)
export const Eye = pixelIcon('Eye', GLYPHS.Eye)
export const EyeOff = pixelIcon('EyeOff', GLYPHS.EyeOff)
export const Moon = pixelIcon('Moon', GLYPHS.Moon)
export const Sun = pixelIcon('Sun', GLYPHS.Sun)
export const BookOpen = pixelIcon('BookOpen', GLYPHS.BookOpen)
export const KeyRound = pixelIcon('KeyRound', GLYPHS.KeyRound)
export const LogIn = pixelIcon('LogIn', GLYPHS.LogIn)
export const MapPin = pixelIcon('MapPin', GLYPHS.MapPin)
export const AtSign = pixelIcon('AtSign', GLYPHS.AtSign)
export const Camera = pixelIcon('Camera', GLYPHS.Camera)
export const Undo2 = pixelIcon('Undo2', GLYPHS.Undo2)
export const Share = pixelIcon('Share', GLYPHS.Share)
