import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider, useStore } from '../../src/app/DataProvider'
import { NotificationsBell } from '../../src/components/layout/NotificationsBell'
import { backend } from '../../src/services'
import { demoActions, peekDemoCode } from '../../src/services/demoService'
import type { AiAction } from '../../src/types'

/**
 * ORA makes a change as soon as it is asked, so nothing waits for approval and there is nothing to call out: no dot on its button, no
 * entry in the bell. An entry an older version left unmade is just a record in the activity log.
 */

const leftover = (): AiAction => ({
  id: crypto.randomUUID(), kind: 'create_tasks', summary: 'Add two tasks', payload: { tasks: [] }, status: 'proposed', error: null, created_at: new Date().toISOString(),
})

function Probe() {
  const { actions, loading } = useStore()
  return loading ? null : <p data-testid="probe">{actions.filter((a) => a.status === 'proposed').length} left over</p>
}

afterEach(() => cleanup())

describe('ORA and the bell', () => {
  it('does not call out a record that was never made: no entry in the bell, no dot, and nothing to approve', async () => {
    localStorage.clear()
    await backend.auth.register('ora@example.com', 'correct-horse-1', true)
    const me = await backend.auth.confirmEmail('ora@example.com', peekDemoCode('ora@example.com')!, '')
    demoActions(me.id).add(leftover())
    render(<MemoryRouter><AuthProvider><DataProvider><Probe /><NotificationsBell /></DataProvider></AuthProvider></MemoryRouter>)
    expect(await screen.findByTestId('probe', {}, { timeout: 4000 })).toHaveTextContent('1 left over') // it is there, and the page knows
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeInTheDocument() // and the bell has nothing to show for it
    expect(screen.queryByRole('button', { name: /Notifications, \d+ to look at/ })).not.toBeInTheDocument()
    expect(screen.queryByLabelText(/proposal is waiting/i)).not.toBeInTheDocument()
  })
})
