import { act, cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { clearDeleted, deletedBetween, forgetDeleted, loadDeleted, recordDeleted } from '../../src/features/tasks/taskHistory'
import { TasksPage } from '../../src/features/tasks/TasksPage'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'
import type { Snapshot } from '../../src/types'

/**
 * The history icon on My Tasks: every task that was completed or deleted, together or one kind at a time, and a way to clear it. Tasks
 * have no "cancelled" state, so a deleted task is written to a short list on this device when it is deleted (by hand, or by Taskflo AI (ORA)).
 */

afterEach(() => cleanup())

describe('the list of deleted tasks', () => {
  beforeEach(() => localStorage.clear())

  it('keeps the newest first, and each task once', () => {
    recordDeleted('u1', [{ id: 'a', text: 'Buy bread', list: 'Home' }], '2030-01-01T10:00:00.000Z')
    recordDeleted('u1', [{ id: 'b', text: 'Call mum', list: 'Home' }, { id: 'c', text: 'Pay rent', list: 'Money' }], '2030-01-02T10:00:00.000Z')
    recordDeleted('u1', [{ id: 'a', text: 'Buy bread', list: 'Home' }], '2030-01-03T10:00:00.000Z')
    expect(loadDeleted('u1').map((d) => d.id)).toEqual(['a', 'b', 'c'])
    expect(loadDeleted('u1')[0]).toMatchObject({ text: 'Buy bread', list: 'Home', at: '2030-01-03T10:00:00.000Z' })
  })

  it('belongs to one person, and reads a damaged value as nothing', () => {
    recordDeleted('u1', [{ id: 'a', text: 'Mine', list: '' }])
    expect(loadDeleted('u2')).toEqual([])
    localStorage.setItem('taskflow.task-history.u2', '{not json')
    expect(loadDeleted('u2')).toEqual([])
    localStorage.setItem('taskflow.task-history.u2', JSON.stringify([{ id: 1 }, 'x', { id: 'ok', text: 't', list: 'l', at: 'now' }]))
    expect(loadDeleted('u2').map((d) => d.id)).toEqual(['ok'])
  })

  it('forgets some, clears all, and keeps thousands before it stops', () => {
    recordDeleted('u1', [{ id: 'a', text: 'A', list: '' }, { id: 'b', text: 'B', list: '' }])
    forgetDeleted('u1', ['a'])
    expect(loadDeleted('u1').map((d) => d.id)).toEqual(['b'])
    clearDeleted('u1')
    expect(loadDeleted('u1')).toEqual([])
    recordDeleted('u1', Array.from({ length: 1500 }, (_, i) => ({ id: `t${i}`, text: `T${i}`, list: '' })))
    expect(loadDeleted('u1')).toHaveLength(1500) // the old limit of 200 is gone: nothing is dropped for being the 201st
    recordDeleted('u1', Array.from({ length: 5200 }, (_, i) => ({ id: `n${i}`, text: `N${i}`, list: '' })))
    expect(loadDeleted('u1')).toHaveLength(5000) // only a limit that the browser's storage needs, and the newest are the ones kept
  })

  it('works out which tasks a change deleted, with the list they were in', () => {
    const snap = (ids: string[]): Snapshot => ({
      lists: [{ id: 'l1', name: 'Home' }],
      tasks: ids.map((id) => ({ id, list_id: 'l1', text: `Task ${id}`, is_completed: false })),
      schedule: [], reminders: [], actions: [], settings: {},
    } as unknown as Snapshot)
    expect(deletedBetween(snap(['a', 'b', 'c']), snap(['b']))).toEqual([{ id: 'a', text: 'Task a', list: 'Home' }, { id: 'c', text: 'Task c', list: 'Home' }])
    expect(deletedBetween(snap(['a']), snap(['a', 'z']))).toEqual([])
  })
})

async function openPage(seed: (data: ReturnType<typeof backend.data>, listId: string) => Promise<void>) {
  localStorage.clear()
  await backend.auth.register('history-tasks@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('history-tasks@example.com', peekDemoCode('history-tasks@example.com')!, '')
  const data = backend.data(me.id)
  const list = await data.createList('Garden')
  await seed(data, list.id)
  render(<MemoryRouter initialEntries={['/app/tasks']}><AuthProvider><DataProvider><TasksPage /></DataProvider></AuthProvider></MemoryRouter>)
  const user = userEvent.setup()
  await screen.findByRole('heading', { name: 'My Tasks' }, { timeout: 4000 })
  return Object.assign(user, { me, data })
}

describe('the history icon on My Tasks', () => {
  it('sits at the right of the heading, and opens with every task together, without list names', async () => {
    const user = await openPage(async (data, list) => {
      const done = await data.createTask({ list_id: list, text: 'Water the plants' })
      await data.updateTask(done.id, { is_completed: true })
      await data.createTask({ list_id: list, text: 'Still to do' })
    })
    const heading = screen.getByRole('heading', { name: 'My Tasks' })
    const icon = screen.getByRole('button', { name: 'Task history' })
    expect(heading.parentElement!.parentElement!.contains(icon)).toBe(true) // in the heading's own row
    await user.click(icon)
    const dialog = screen.getByRole('dialog', { name: 'Task history' })
    const all = within(dialog).getByRole('list', { name: 'All tasks' })
    expect(within(all).getByText('Water the plants')).toBeInTheDocument()
    expect(within(all).getByText(/^Completed /)).toBeInTheDocument()
    expect(within(dialog).queryByText(/Garden/)).not.toBeInTheDocument() // the task, not the list it was in
    expect(within(dialog).queryByText('Still to do')).not.toBeInTheDocument() // an unfinished task is not history
    expect(within(dialog).getByRole('button', { name: 'All' })).toHaveAttribute('aria-pressed', 'true')
    expect(within(dialog).getByRole('button', { name: 'Completed' })).toHaveAttribute('aria-pressed', 'false')
    expect(within(dialog).getByRole('button', { name: 'Deleted' })).toBeInTheDocument()
  })

  it('has the same tabs as the dashboard filter: three equal columns of words, no numbers, and one blue container that slides to the tab you click', async () => {
    const user = await openPage(async (data, list) => {
      const done = await data.createTask({ list_id: list, text: 'Water the plants' })
      await data.updateTask(done.id, { is_completed: true })
    })
    await user.click(screen.getByRole('button', { name: 'Task history' }))
    const dialog = screen.getByRole('dialog', { name: 'Task history' })
    const group = within(dialog).getByRole('group', { name: 'Show' })
    const pill = within(dialog).getByTestId('tabs-pill')
    expect(group).toHaveClass('grid', 'grid-cols-3', 'rounded-full', 'bg-raised')
    expect([...group.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['All', 'Completed', 'Deleted'])
    expect(group.textContent).not.toMatch(/\d/)
    expect(group.querySelectorAll('[data-testid="tabs-pill"]')).toHaveLength(1)
    expect(pill).toHaveClass('bg-accent', 'rounded-full', 'w-[calc((100%-0.5rem)/3)]')
    expect(pill.style.transform).toBe('translateX(0%)')
    expect(within(dialog).getByRole('button', { name: 'All' })).toHaveClass('text-white')
    await user.click(within(dialog).getByRole('button', { name: 'Completed' }))
    expect(pill.style.transform).toBe('translateX(100%)')
    await user.click(within(dialog).getByRole('button', { name: 'Deleted' }))
    expect(pill.style.transform).toBe('translateX(200%)')
    expect(within(dialog).getByRole('button', { name: 'Deleted' })).toHaveClass('text-white')
    expect(within(dialog).getByRole('button', { name: 'All' })).not.toHaveClass('text-white')
  })

  it('shows completed and deleted tasks together, newest first, and one kind at a time on a tab', async () => {
    const user = await openPage(async (data, list) => {
      const done = await data.createTask({ list_id: list, text: 'Water the plants' })
      await data.updateTask(done.id, { is_completed: true })
    })
    recordDeleted(user.me.id, [{ id: 'old', text: 'Old idea', list: 'Garden' }], '2000-01-01T09:00:00.000Z')
    recordDeleted(user.me.id, [{ id: 'new', text: 'New idea', list: 'Garden' }], '2099-01-01T09:00:00.000Z')
    await user.click(screen.getByRole('button', { name: 'Task history' }))
    const dialog = screen.getByRole('dialog', { name: 'Task history' })
    const rows = (name: string) => within(within(dialog).getByRole('list', { name })).getAllByRole('listitem')
    expect(rows('All tasks').map((r) => r.querySelector('p')!.textContent)).toEqual(['New idea', 'Water the plants', 'Old idea'])
    expect(within(rows('All tasks')[0]).getByText(/^Deleted /)).toBeInTheDocument()
    expect(within(rows('All tasks')[1]).getByText(/^Completed /)).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Completed' }))
    expect(rows('Completed tasks').map((r) => r.querySelector('p')!.textContent)).toEqual(['Water the plants'])
    await user.click(within(dialog).getByRole('button', { name: 'Deleted' }))
    expect(rows('Deleted tasks').map((r) => r.querySelector('p')!.textContent)).toEqual(['New idea', 'Old idea'])
  })

  it('closes with the X at the top of the card, which has no Close button below, and with Escape', async () => {
    const user = await openPage(async () => {})
    await user.click(screen.getByRole('button', { name: 'Task history' }))
    const dialog = screen.getByRole('dialog', { name: 'Task history' })
    expect(within(dialog).getAllByRole('button', { name: 'Close' })).toHaveLength(1)
    const x = within(dialog).getByRole('button', { name: 'Close' })
    expect(x.closest('div')!.contains(within(dialog).getByRole('heading', { name: 'Task history' }))).toBe(true) // in the title's own row
    await user.click(x)
    expect(screen.queryByRole('dialog', { name: 'Task history' })).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Task history' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Task history' })).not.toBeInTheDocument()
  })

  it('puts a see-through dark blue behind a card, with no blur', async () => {
    const user = await openPage(async () => {})
    await user.click(screen.getByRole('button', { name: 'Task history' }))
    const overlay = screen.getByRole('dialog', { name: 'Task history' }).parentElement!
    expect(overlay).toHaveClass('bg-scrim')
    expect(overlay.className).not.toMatch(/blur/)
  })

  it('shows a task deleted from the table, in All and under Deleted', async () => {
    const user = await openPage(async (data, list) => { await data.createTask({ list_id: list, text: 'Mow the lawn' }) })
    await user.click(await screen.findByRole('button', { name: 'Delete Mow the lawn' }))
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Delete task' }))
    await user.click(await screen.findByRole('button', { name: 'Task history' }))
    const dialog = screen.getByRole('dialog', { name: 'Task history' })
    expect(within(within(dialog).getByRole('list', { name: 'All tasks' })).getByText('Mow the lawn')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Deleted' }))
    const deleted = within(dialog).getByRole('list', { name: 'Deleted tasks' })
    expect(within(deleted).getByText('Mow the lawn')).toBeInTheDocument()
    expect(within(deleted).getByText(/^Deleted /)).toBeInTheDocument()
    expect(loadDeleted(user.me.id).map((d) => d.text)).toEqual(['Mow the lawn'])
  })

  it('says so when there is nothing, and has nothing to clear', async () => {
    const user = await openPage(async () => {})
    await user.click(screen.getByRole('button', { name: 'Task history' }))
    const dialog = screen.getByRole('dialog', { name: 'Task history' })
    expect(within(dialog).getByText('No history yet.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Completed' }))
    expect(within(dialog).getByText('No completed tasks yet.')).toBeInTheDocument()
    await user.click(within(dialog).getByRole('button', { name: 'Deleted' }))
    expect(within(dialog).getByText('No deleted tasks.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Clear history' })).toBeDisabled()
    // red words with no box round them: not a bordered or filled button
    const clear = within(dialog).getByRole('button', { name: 'Clear history' })
    expect(clear.className).toMatch(/\btext-danger\b/)
    expect(clear.className).not.toMatch(/\bborder\b|\bbg-/)
  })

  it('clears the history after a question: completed tasks and the deleted list go, unfinished tasks stay', async () => {
    const user = await openPage(async (data, list) => {
      const done = await data.createTask({ list_id: list, text: 'Water the plants' })
      await data.updateTask(done.id, { is_completed: true })
      await data.createTask({ list_id: list, text: 'Still to do' })
    })
    recordDeleted(user.me.id, [{ id: 'gone', text: 'Old idea', list: 'Garden' }])
    await user.click(screen.getByRole('button', { name: 'Task history' }))
    const dialog = screen.getByRole('dialog', { name: 'Task history' })
    await user.click(within(dialog).getByRole('button', { name: 'Clear history' }))
    expect(screen.getByText('Clear task history?')).toBeInTheDocument()
    expect(screen.getByText(/permanently deletes 1 completed task and empties the list of 1 deleted task/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    expect((await user.data.load()).tasks).toHaveLength(2) // "Cancel" clears nothing
    expect(loadDeleted(user.me.id)).toHaveLength(1)

    await user.click(within(dialog).getByRole('button', { name: 'Clear history' }))
    await user.click(screen.getByRole('button', { name: 'Yes, clear it' }))
    await act(async () => { await new Promise((r) => setTimeout(r, 50)) })
    expect((await user.data.load()).tasks.map((t) => t.text)).toEqual(['Still to do'])
    expect(loadDeleted(user.me.id)).toEqual([])
    expect(screen.queryByText('Clear task history?')).not.toBeInTheDocument()
    expect(within(dialog).getByText('No history yet.')).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'All' })).toBeInTheDocument()
    expect(within(dialog).getByRole('button', { name: 'Deleted' })).toBeInTheDocument()
  })
})
