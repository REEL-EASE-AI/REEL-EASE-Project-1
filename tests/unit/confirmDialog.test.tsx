import { cleanup, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { vi } from 'vitest'
import { AuthProvider } from '../../src/app/AuthProvider'
import { DataProvider } from '../../src/app/DataProvider'
import { ConfirmDialog } from '../../src/components/ui/Dialog'
import { ProjectCards } from '../../src/features/dashboard/ProjectCards'
import { backend } from '../../src/services'
import { peekDemoCode } from '../../src/services/demoService'

/**
 * A confirmation panel is a plain, classic card in the middle of the screen on every screen, with a title, one or two lines and two buttons, and it
 * is drawn over everything on the page (the floating tab bar and the assistant button too), whatever it was opened from.
 */
afterEach(() => cleanup())

describe('a confirmation panel', () => {
  it('is a plain card in the middle of the screen, not a sheet from the bottom: title, words, Cancel and the red button', () => {
    render(<ConfirmDialog title="Delete this task?" confirmLabel="Delete task" body={<p>It will be removed for good.</p>} onClose={() => {}} onConfirm={() => {}} />)
    const card = screen.getByRole('dialog', { name: 'Delete this task?' })
    const overlay = card.parentElement!
    expect(overlay).toHaveClass('fixed', 'inset-0', 'z-50', 'place-items-center') // centred on a phone as well
    expect(overlay).not.toHaveClass('place-items-end')
    expect(card).toHaveClass('max-w-sm', 'rounded-xl', 'border', 'border-line', 'bg-card')
    expect(card).not.toHaveClass('rounded-t-panel')
    expect(within(card).getByRole('heading', { name: 'Delete this task?' })).toHaveClass('font-semibold')
    expect(within(card).getByText('It will be removed for good.')).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Cancel' })).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Delete task' })).toHaveClass('bg-danger', 'text-white')
  })

  it('is drawn on the page itself, so a wrapper with a layer of its own cannot hold it under the tab bar', () => {
    render(<div className="relative z-10" data-testid="trap"><ConfirmDialog title="Delete this task?" confirmLabel="Delete task" body="Gone." onClose={() => {}} onConfirm={() => {}} /></div>)
    const overlay = screen.getByRole('dialog').parentElement!
    expect(overlay.parentElement).toBe(document.body)
    expect(screen.getByTestId('trap')).not.toContainElement(overlay)
  })

  it('asks, and answers: Confirm confirms, Cancel, Escape and a click outside the card close it', async () => {
    const user = userEvent.setup()
    const onConfirm = vi.fn(), onClose = vi.fn()
    render(<ConfirmDialog title="Sure?" confirmLabel="Yes" body="Really." onClose={onClose} onConfirm={onConfirm} />)
    await user.click(screen.getByRole('button', { name: 'Yes' }))
    expect(onConfirm).toHaveBeenCalledTimes(1)
    await user.click(screen.getByRole('button', { name: 'Cancel' }))
    await user.keyboard('{Escape}')
    await user.pointer({ keys: '[MouseLeft]', target: screen.getByRole('dialog').parentElement! })
    expect(onClose).toHaveBeenCalledTimes(3)
  })
})

describe('the options on a list card', () => {
  it('do not hold their dialogs under the tab bar: the menu wrapper is not a layer, and Delete opens the panel on the page', async () => {
    localStorage.clear()
    await backend.auth.register('cards@example.com', 'correct-horse-1', true)
    const me = await backend.auth.confirmEmail('cards@example.com', peekDemoCode('cards@example.com')!, '')
    await backend.data(me.id).createList('Growth')
    const user = userEvent.setup()
    render(<MemoryRouter><AuthProvider><DataProvider><ProjectCards /></DataProvider></AuthProvider></MemoryRouter>)
    const options = await screen.findByRole('button', { name: 'Options for Growth' }, { timeout: 4000 })
    expect(options.parentElement).not.toHaveClass('z-10') // a layer here would hold every dialog opened from it under the tab bar (z-30)
    expect(options).toHaveClass('z-10') // the button itself still sits above the card
    await user.click(options)
    await user.click(screen.getByRole('menuitem', { name: 'Delete' }))
    const ask = screen.getByRole('dialog', { name: 'Delete “Growth”?' })
    expect(ask.parentElement!.parentElement).toBe(document.body)
    expect(within(ask).getByRole('button', { name: 'Delete list' })).toBeInTheDocument()
  })
})
