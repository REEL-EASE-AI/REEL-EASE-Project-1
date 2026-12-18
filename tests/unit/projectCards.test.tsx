import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { ProjectCards } from '../../src/features/dashboard/ProjectCards'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'

/** The count on each project card is the number of unfinished tasks in it, and it is called Activity. */
async function withTasks(n: number) {
  localStorage.clear()
  await backend.auth.register('cards@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('cards@example.com', peekDemoCode('cards@example.com')!, '')
  const data = backend.data(me.id)
  const list = await data.createList('Garden')
  for (let i = 0; i < n; i++) await data.createTask({ list_id: list.id, text: `Job ${i + 1}` })
  render(<MemoryRouter><AuthProvider><DataProvider><ProjectCards /></DataProvider></AuthProvider></MemoryRouter>)
}

afterEach(() => cleanup())

describe('the count on a project card', () => {
  it('says "1 Activity" for one unfinished task, and not "1 open"', async () => {
    await withTasks(1)
    expect(await screen.findByText('1 Activity', {}, { timeout: 4000 })).toBeInTheDocument()
    expect(screen.queryByText(/\bopen\b/i)).not.toBeInTheDocument()
  })

  it('says "3 Activities" for three', async () => {
    await withTasks(3)
    expect(await screen.findByText('3 Activities', {}, { timeout: 4000 })).toBeInTheDocument()
  })
})
