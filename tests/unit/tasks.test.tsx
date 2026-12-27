import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { TasksPage } from '../../src/features/tasks/TasksPage'
import { DEMO_EMAIL, DEMO_PASSWORD } from '../../src/services/demoService'
import { backend } from '../../src/services'

async function setup() {
  localStorage.clear()
  await backend.auth.login(DEMO_EMAIL, DEMO_PASSWORD)
  render(
    <MemoryRouter initialEntries={['/app/tasks']}>
      <AuthProvider><DataProvider><TasksPage /></DataProvider></AuthProvider>
    </MemoryRouter>,
  )
  await screen.findByRole('link', { name: /Website launch/ }, { timeout: 4000 })
}

describe('tasks (demo backend)', () => {
  it('has no line of counts under the My Tasks heading', async () => {
    await setup()
    expect(screen.getByRole('heading', { name: 'My Tasks' }).parentElement!.children).toHaveLength(1)
    expect(screen.queryByText(/unfinished/)).not.toBeInTheDocument()
  })

  it('adds, completes and deletes a task and keeps the open count accurate', async () => {
    const user = userEvent.setup()
    await setup()
    const count = () => screen.getByRole('link', { name: /Website launch/ }).textContent
    const before = Number(count()!.match(/(\d+)$/)![1])

    // the three dots beside the lists add a task (here, with All lists open, under the first list)
    await user.click(screen.getByRole('button', { name: 'List options' }))
    await user.click(screen.getByRole('menuitem', { name: 'Add task' }))
    const dialog = await screen.findByRole('dialog', { name: 'New task' })
    await user.type(within(dialog).getByLabelText('Task'), 'Buy stamps')
    await user.click(within(dialog).getByRole('button', { name: 'Add task' }))
    await screen.findByText('Buy stamps')
    await waitFor(() => expect(Number(count()!.match(/(\d+)$/)![1])).toBe(before + 1))

    await user.click(screen.getByRole('checkbox', { name: 'Complete Buy stamps' }))
    await waitFor(() => expect(Number(count()!.match(/(\d+)$/)![1])).toBe(before))
    expect(screen.getByRole('checkbox', { name: 'Reopen Buy stamps' })).toBeChecked()

    await user.click(screen.getByRole('button', { name: 'Delete Buy stamps' }))
    await user.click(await screen.findByRole('button', { name: 'Delete task' }))
    await waitFor(() => expect(screen.queryByText('Buy stamps')).not.toBeInTheDocument())
  })

  it('rejects an empty task and an empty list name with a clear error', async () => {
    const user = userEvent.setup()
    await setup()
    await user.click(screen.getByRole('button', { name: 'List options' }))
    await user.click(screen.getByRole('menuitem', { name: 'Add task' }))
    const dialog = await screen.findByRole('dialog', { name: 'New task' })
    await user.click(within(dialog).getByRole('button', { name: 'Add task' }))
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('Enter what needs doing')
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }))
    await user.click(screen.getByRole('button', { name: 'Add list' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a list name')
  })

  it('makes a list from the box at the top, and the page opens it', async () => {
    const user = userEvent.setup()
    await setup()
    const box = screen.getByLabelText('New list')
    expect(box).toHaveAttribute('placeholder', 'Add a list')
    await user.type(box, 'Errands')
    await user.click(screen.getByRole('button', { name: 'Add list' }))
    expect(await screen.findByRole('link', { name: /^Errands/ })).toBeInTheDocument()
    expect(box).toHaveValue('')
  })
})
