import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { PlainSelect } from '../../src/components/ui/PlainSelect'

/** The month and year drop-downs (schedule page and dashboard calendar) are plain and classic: a white box, a thin line, small corners, ordinary words and a small arrow. */
afterEach(() => cleanup())

function Month() {
  const [m, setM] = useState(11)
  return (
    <>
      <label htmlFor="m">Month</label>
      <PlainSelect id="m" value={m} onChange={(e) => setM(Number(e.target.value))} className="flex-1">
        <option value={0}>January</option><option value={11}>December</option>
      </PlainSelect>
      <output>{m}</output>
    </>
  )
}

describe('the plain drop-down', () => {
  it('is still a real select, with its label, that changes its value', async () => {
    const user = userEvent.setup()
    render(<Month />)
    const select = screen.getByRole('combobox', { name: 'Month' })
    expect(select).toHaveValue('11')
    await user.selectOptions(select, 'January')
    expect(select).toHaveValue('0')
    expect(screen.getByRole('status')).toHaveTextContent('0')
  })

  it('has a thin line, small corners, ordinary (not bold) words and its own small arrow, and the class is for where it sits', () => {
    render(<Month />)
    const select = screen.getByRole('combobox', { name: 'Month' })
    expect(select).toHaveClass('appearance-none', 'rounded-lg', 'border', 'border-line', 'bg-card', 'text-[14px]', 'font-normal', 'h-9')
    expect(select).toHaveClass('dark:bg-[#161a23]') // the fill of the month and year boxes in the dark theme
    expect(select).not.toHaveClass('font-semibold')
    expect(select.parentElement).toHaveClass('flex-1') // placement goes on the wrapper
    expect(select.parentElement!.querySelector('svg')).toHaveAttribute('aria-hidden', 'true') // the arrow is only a picture
  })
})
