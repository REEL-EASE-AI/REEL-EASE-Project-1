import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { AuthProvider } from '../../src/app/AuthProvider'
import { TermsPage } from '../../src/features/legal/TermsPage'

/** The blue "Back" under the logo on the Terms: to the page the Terms were opened from, or to the home page when there is none. */

afterEach(() => cleanup())

function Where() { return <p data-testid="where">{useLocation().pathname}</p> }

function terms(entries: string[], index?: number) {
  render(
    <MemoryRouter initialEntries={entries} initialIndex={index}>
      <AuthProvider>
        <Routes>
          <Route path="/terms" element={<TermsPage />} />
          <Route path="*" element={<p>some other page</p>} />
        </Routes>
        <Where />
      </AuthProvider>
    </MemoryRouter>,
  )
}

describe('Back on the Terms of Service', () => {
  it('sits right under the logo, in the accent colour', async () => {
    terms(['/terms'])
    const logo = await screen.findByRole('link', { name: 'Taskflo home' })
    const back = screen.getByRole('button', { name: 'Back' })
    expect(logo.nextElementSibling).toBe(back)
    expect(back).toHaveClass('text-accent')
  })

  it('goes back to the page the Terms were opened from', async () => {
    const user = userEvent.setup()
    terms(['/register', '/terms'], 1)
    await user.click(await screen.findByRole('button', { name: 'Back' }))
    expect(screen.getByTestId('where')).toHaveTextContent('/register')
  })

  it('goes to the home page when the Terms were opened straight from the address bar', async () => {
    const user = userEvent.setup()
    terms(['/terms'])
    await user.click(await screen.findByRole('button', { name: 'Back' }))
    expect(screen.getByTestId('where')).toHaveTextContent(/^\/$/)
  })
})
