import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { TasksPage } from '../../src/features/tasks/TasksPage'
import { backend } from '../../src/services'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'

afterEach(() => cleanup())

async function openList(which: 0 | 1 | 'all') {
  localStorage.clear()
  const me = await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
  const list = (await backend.data(me.id).load()).lists[which === 'all' ? 0 : which]
  render(
    <MemoryRouter initialEntries={[which === 'all' ? '/app/tasks' : `/app/tasks/${list.id}`]}>
      <AuthProvider><DataProvider><Routes><Route path="/app/tasks/:listId?" element={<TasksPage />} /></Routes></DataProvider></AuthProvider>
    </MemoryRouter>,
  )
  await screen.findByRole('heading', { name: 'My Tasks' }, { timeout: 4000 })
  await screen.findByRole('button', { name: 'List options' }) // the lists have loaded
  return { me, list }
}

/** The three dots, pressed. */
async function openMenu(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole('button', { name: 'List options' }))
  return screen.getByRole('menu', { name: 'List options' })
}

describe('the three dots beside the lists', () => {
  it('keep the three choices out of sight until they are pressed, then show each with its picture and its name', async () => {
    const user = userEvent.setup()
    await openList(0)
    const dots = screen.getByRole('button', { name: 'List options' })
    expect(dots).toHaveAttribute('aria-haspopup', 'menu')
    expect(dots).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    for (const name of ['Add task', 'Rename', 'Delete']) expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()

    const menu = await openMenu(user)
    expect(dots).toHaveAttribute('aria-expanded', 'true')
    const items = within(menu).getAllByRole('menuitem')
    expect(items.map((i) => i.textContent)).toEqual(['Add task', 'Rename', 'Delete'])
    for (const item of items) expect(item.querySelector('svg')).toHaveAttribute('aria-hidden', 'true') // the picture beside the name
    expect(menu.parentElement).toBe(document.body) // drawn over the page, so the sliding row cannot cut it off
  })

  it('offer only Add task when no list is open (All lists)', async () => {
    const user = userEvent.setup()
    await openList('all')
    const menu = await openMenu(user)
    expect(within(menu).getAllByRole('menuitem').map((i) => i.textContent)).toEqual(['Add task'])
  })

  it('close with Escape (and give the focus back), when the page is pressed elsewhere, and when the dots are pressed again', async () => {
    const user = userEvent.setup()
    await openList(0)
    const dots = screen.getByRole('button', { name: 'List options' })

    await openMenu(user)
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(dots).toHaveFocus()

    await openMenu(user)
    fireEvent.pointerDown(screen.getByRole('heading', { name: 'My Tasks' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()

    await openMenu(user)
    await user.click(dots)
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('move through the choices with the arrow keys, starting at the first', async () => {
    const user = userEvent.setup()
    await openList(0)
    const menu = await openMenu(user)
    const [add, rename, del] = within(menu).getAllByRole('menuitem')
    expect(add).toHaveFocus()
    await user.keyboard('{ArrowDown}')
    expect(rename).toHaveFocus()
    await user.keyboard('{ArrowDown}{ArrowDown}')
    expect(add).toHaveFocus() // round to the top
    await user.keyboard('{ArrowUp}')
    expect(del).toHaveFocus()
  })

  it('open the rename box and the delete question for the list that is open', async () => {
    const user = userEvent.setup()
    const { list } = await openList(1)
    await user.click(within(await openMenu(user)).getByRole('menuitem', { name: 'Rename' }))
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    const rename = await screen.findByRole('dialog', { name: 'Rename list' })
    expect(within(rename).getByRole('textbox')).toHaveValue(list.name)
    await user.click(within(rename).getByRole('button', { name: 'Cancel' }))

    await user.click(within(await openMenu(user)).getByRole('menuitem', { name: 'Delete' }))
    const ask = await screen.findByRole('dialog', { name: `Delete “${list.name}”?` })
    expect(ask).toBeInTheDocument()
  })

  it('are not there until a list exists, and the box at the top is how the first list is made', async () => {
    localStorage.clear()
    await backend.auth.register('no-lists@example.com', 'correct-horse-1', true)
    const { peekDemoCode } = await import('../../src/services/demoService')
    const me = await backend.auth.confirmEmail('no-lists@example.com', peekDemoCode('no-lists@example.com')!, '')
    expect((await backend.data(me.id).load()).lists).toHaveLength(0)
    const user = userEvent.setup()
    render(<MemoryRouter initialEntries={['/app/tasks']}><AuthProvider><DataProvider><TasksPage /></DataProvider></AuthProvider></MemoryRouter>)
    await screen.findByRole('heading', { name: 'My Tasks' }, { timeout: 4000 })
    expect(screen.queryByRole('button', { name: 'List options' })).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('New list'), 'First list')
    await user.click(screen.getByRole('button', { name: 'Add list' }))
    expect(await screen.findByRole('button', { name: 'List options' })).toBeInTheDocument()
    expect((await backend.data(me.id).load()).lists.map((l) => l.name)).toEqual(['First list'])
  })
})

describe('the list bar on a phone', () => {
  it('is one row that slides sideways when the lists do not fit, with the three dots kept in view beside it', async () => {
    await openList(0)
    const lists = screen.getByRole('navigation', { name: 'Lists' })
    expect(lists).toHaveClass('flex-1', 'overflow-x-auto', 'min-w-0') // the row slides; it does not wrap below sm
    expect(lists).not.toHaveClass('flex-wrap') // (a wrapping row is only from sm up)
    expect(lists.parentElement).toHaveClass('flex-nowrap', 'sm:flex-wrap')
    for (const pill of within(lists).getAllByRole('link')) expect(pill).toHaveClass('shrink-0', 'whitespace-nowrap') // a tab keeps its size, however many there are
    const dots = screen.getByRole('button', { name: 'List options' })
    expect(dots.parentElement).toBe(lists.parentElement) // beside the sliding row, not inside it
    expect(dots).toHaveClass('shrink-0') // never squeezed out of view
  })
})

describe('adding a task from the three dots', () => {
  it('adds a task under the list that is open, with no due time unless one is chosen', async () => {
    const user = userEvent.setup()
    const { me, list } = await openList(1)
    await user.click(within(await openMenu(user)).getByRole('menuitem', { name: 'Add task' }))
    const dialog = await screen.findByRole('dialog', { name: 'New task' })
    expect(within(dialog).getByLabelText('List')).toHaveValue(list.id) // that particular list
    expect((within(dialog).getByLabelText('Due') as HTMLInputElement).value).toBe('')
    await user.type(within(dialog).getByLabelText('Task'), 'Water the herbs')
    await user.click(within(dialog).getByRole('button', { name: 'Add task' }))
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'New task' })).not.toBeInTheDocument())
    expect(await screen.findByText('Water the herbs')).toBeInTheDocument()
    const saved = (await backend.data(me.id).load()).tasks.find((t) => t.text === 'Water the herbs')!
    expect(saved.list_id).toBe(list.id)
    expect(saved.due_at).toBeNull()
  })
})
