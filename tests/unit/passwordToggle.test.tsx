import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { Field } from '../../src/components/ui/Field'

afterEach(() => cleanup())

const eye = (name = 'Show password') => screen.getByRole('button', { name })

describe('the eye in a password box: hold it to see the password', () => {
  it('shows what was typed while the eye is held down, and hides it the moment it is let go', async () => {
    const user = userEvent.setup()
    render(<Field label="Password" type="password" defaultValue="hunter2-secret" />)
    const box = screen.getByLabelText('Password')
    expect(box).toHaveAttribute('type', 'password')

    await user.pointer({ keys: '[MouseLeft>]', target: eye() })
    expect(box).toHaveAttribute('type', 'text')
    expect(box).toHaveValue('hunter2-secret')

    await user.pointer({ keys: '[/MouseLeft]' })
    expect(box).toHaveAttribute('type', 'password')
    expect(box).toHaveValue('hunter2-secret')
  })

  it('hides it even when the press is let go somewhere else', async () => {
    const user = userEvent.setup()
    render(<><Field label="Password" type="password" /><p>elsewhere</p></>)
    const box = screen.getByLabelText('Password')
    await user.pointer({ keys: '[MouseLeft>]', target: eye() })
    expect(box).toHaveAttribute('type', 'text')
    await user.pointer({ target: screen.getByText('elsewhere') })
    await user.pointer({ keys: '[/MouseLeft]' })
    expect(box).toHaveAttribute('type', 'password')
  })

  it('does not stay open after a plain click: a click is only a press that was let go', async () => {
    const user = userEvent.setup()
    render(<Field label="Password" type="password" />)
    await user.click(eye())
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password')
  })

  it('ignores the right mouse button', async () => {
    const user = userEvent.setup()
    render(<Field label="Password" type="password" />)
    await user.pointer({ keys: '[MouseRight>]', target: eye() })
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password')
  })

  it('works from the keyboard: hold Space, and it hides again on release', async () => {
    const user = userEvent.setup()
    render(<Field label="Password" type="password" />)
    const box = screen.getByLabelText('Password')
    await user.tab() // the box
    await user.tab() // the eye
    expect(eye()).toHaveFocus()
    await user.keyboard('[Space>]')
    expect(box).toHaveAttribute('type', 'text')
    await user.keyboard('[/Space]')
    expect(box).toHaveAttribute('type', 'password')
  })

  it('hides it if the eye loses focus while a key is held', async () => {
    const user = userEvent.setup()
    render(<Field label="Password" type="password" />)
    const box = screen.getByLabelText('Password')
    await user.tab()
    await user.tab()
    await user.keyboard('[Enter>]')
    expect(box).toHaveAttribute('type', 'text')
    await user.tab()
    expect(box).toHaveAttribute('type', 'password')
  })

  it('draws a crossed eye while the password is hidden and an open eye while it shows', async () => {
    const user = userEvent.setup()
    render(<Field label="Password" type="password" />)
    const icon = () => eye().querySelector('svg')!
    expect(icon()).toHaveClass('lucide-eye-off')
    await user.pointer({ keys: '[MouseLeft>]', target: eye() })
    expect(icon()).toHaveClass('lucide-eye')
    expect(icon()).not.toHaveClass('lucide-eye-off')
    await user.pointer({ keys: '[/MouseLeft]' })
    expect(icon()).toHaveClass('lucide-eye-off')
  })

  it('keeps the cursor in the box when it is pressed', async () => {
    const user = userEvent.setup()
    render(<Field label="Password" type="password" />)
    const box = screen.getByLabelText('Password')
    await user.click(box)
    await user.pointer({ keys: '[MouseLeft>]', target: eye() })
    expect(box).toHaveFocus()
    await user.pointer({ keys: '[/MouseLeft]' })
  })

  it('names the box it belongs to, so three of them in a row are told apart', () => {
    render(<><Field label="Current password" type="password" /><Field label="New password" type="password" /></>)
    expect(eye('Show current password')).toBeInTheDocument()
    expect(eye('Show new password')).toBeInTheDocument()
  })

  it('works on each box on its own', async () => {
    const user = userEvent.setup()
    render(<><Field label="New password" type="password" /><Field label="Repeat new password" type="password" /></>)
    await user.pointer({ keys: '[MouseLeft>]', target: eye('Show new password') })
    expect(screen.getByLabelText('New password')).toHaveAttribute('type', 'text')
    expect(screen.getByLabelText('Repeat new password')).toHaveAttribute('type', 'password')
    await user.pointer({ keys: '[/MouseLeft]' })
  })

  it('is not on a box that is not a password', () => {
    render(<Field label="Email" type="email" />)
    expect(screen.queryByRole('button')).not.toBeInTheDocument()
  })

  it('is switched off with the box', () => {
    render(<Field label="Password" type="password" disabled />)
    expect(eye()).toBeDisabled()
  })
})
