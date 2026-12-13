import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it } from 'vitest'
import { PropertySection } from '../PropertySection'

describe('PropertySection', () => {
  it('is open by default and collapses/expands from its header', async () => {
    render(<PropertySection id="x" title="Thing"><p>content</p></PropertySection>)
    const head = screen.getByRole('button', { name: 'Thing section' })
    expect(head).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('content')).toBeInTheDocument()
    await userEvent.click(head)
    expect(head).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByText('content')).not.toBeInTheDocument()
    await userEvent.click(head)
    expect(screen.getByText('content')).toBeInTheDocument()
  })

  it('expands when revealKey changes', async () => {
    const { rerender } = render(<PropertySection id="r" title="R"><p>inside</p></PropertySection>)
    await userEvent.click(screen.getByRole('button', { name: 'R section' }))
    expect(screen.queryByText('inside')).not.toBeInTheDocument()
    rerender(<PropertySection id="r" title="R" revealKey={1}><p>inside</p></PropertySection>)
    expect(screen.getByText('inside')).toBeInTheDocument()
  })

  it('remembers a collapsed state for the next mount, per id', async () => {
    const first = render(<PropertySection id="a" title="A"><p>body</p></PropertySection>)
    await userEvent.click(screen.getByRole('button', { name: 'A section' }))
    first.unmount()
    render(<PropertySection id="a" title="A"><p>body</p></PropertySection>)
    expect(screen.queryByText('body')).not.toBeInTheDocument()
    render(<PropertySection id="b" title="B"><p>other</p></PropertySection>)
    expect(screen.getByText('other')).toBeInTheDocument()
  })
})
