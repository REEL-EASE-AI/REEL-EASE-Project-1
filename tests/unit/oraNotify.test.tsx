import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider, useStore } from '../../src/app/DataProvider'
import { NotificationsBell } from '../../src/components/layout/NotificationsBell'
import { WaitingDot } from '../../src/features/ai-assistant/AssistantProvider'
import { backend } from '../../src/services'
import { demoActions, peekDemoCode } from '../../src/services/demoService'
import type { AiAction } from '../../src/types'

// Only the way to open the assistant is replaced. The waiting dot is the real one.
vi.mock('../../src/features/ai-assistant/AssistantProvider', async (original) => ({
  ...(await original<typeof import('../../src/features/ai-assistant/AssistantProvider')>()),
  useAssistantUi: () => ({ open: vi.fn(), close: vi.fn(), isOpen: false }),
}))

const proposal = (): AiAction => ({
  id: crypto.randomUUID(), kind: 'create_tasks', summary: 'Add two tasks', payload: { tasks: [] }, status: 'proposed', error: null, created_at: new Date().toISOString(),
})

/** Says how many changes the store holds that wait for approval, once it has loaded: proof that they are there. */
function Probe() {
  const { actions, loading } = useStore()
  return loading ? null : <p data-testid="probe">{actions.filter((a) => a.status === 'proposed').length} waiting</p>
}

/** Someone with one change of ORA's waiting for approval. */
async function waiting(preferences?: { oraNotify: boolean }) {
  localStorage.clear()
  await backend.auth.register('ora@example.com', 'correct-horse-1', true)
  const me = await backend.auth.confirmEmail('ora@example.com', peekDemoCode('ora@example.com')!, '')
  demoActions(me.id).add(proposal())
  if (preferences) await backend.data(me.id).saveSettings({ preferences })
  render(<MemoryRouter><AuthProvider><DataProvider><Probe /><NotificationsBell /><WaitingDot /></DataProvider></AuthProvider></MemoryRouter>)
}

afterEach(() => cleanup())

describe('ORA notifications', () => {
  it('put a dot on ORA\'s button and an entry in the bell while a change waits, until they are turned off', async () => {
    await waiting()
    expect(await screen.findByTestId('probe', {}, { timeout: 4000 })).toHaveTextContent('1 waiting')
    expect(await screen.findByRole('button', { name: 'Notifications, 1 to look at' })).toBeInTheDocument()
    expect(screen.getByLabelText('A proposal is waiting')).toBeInTheDocument()
  })

  it('leave both alone when the person has turned them off: the change is still waiting, it just does not call out', async () => {
    await waiting({ oraNotify: false })
    expect(await screen.findByTestId('probe', {}, { timeout: 4000 })).toHaveTextContent('1 waiting') // it is there, and the page knows
    expect(screen.getByRole('button', { name: 'Notifications' })).toHaveTextContent('')
    expect(screen.queryByLabelText('A proposal is waiting')).not.toBeInTheDocument()
  })
})
