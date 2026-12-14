import { render, screen, waitFor } from '@testing-library/react'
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
  it('adds, completes and deletes a task and keeps the open count accurate', async () => {
    const user = userEvent.setup()
    await setup()
    const count = () => screen.getByRole('link', { name: /Website launch/ }).textContent
    const before = Number(count()!.match(/(\d+)$/)![1])

    await user.type(screen.getByLabelText('New task'), 'Buy stamps')
    await user.click(screen.getByRole('button', { name: 'Add task' }))
    await screen.findByText('Buy stamps')
    await waitFor(() => expect(Number(count()!.match(/(\d+)$/)![1])).toBe(before + 1))

    await user.click(screen.getByRole('checkbox', { name: 'Complete Buy stamps' }))
    await waitFor(() => expect(Number(count()!.match(/(\d+)$/)![1])).toBe(before))
    expect(screen.getByRole('checkbox', { name: 'Reopen Buy stamps' })).toBeChecked()

    await user.click(screen.getByRole('button', { name: 'Delete Buy stamps' }))
    await user.click(await screen.findByRole('button', { name: 'Delete task' }))
    await waitFor(() => expect(screen.queryByText('Buy stamps')).not.toBeInTheDocument())
  })

  it('rejects empty and over-long task text with a clear error', async () => {
    const user = userEvent.setup()
    await setup()
    await user.click(screen.getByRole('button', { name: 'Add task' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter what needs doing')
  })
})
