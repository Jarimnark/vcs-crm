// @vitest-environment jsdom
// Kit components in a DOM (phase 6): DateField round trip in B.E., Combo
// filtering and create, Overlay's dirty guard and focus.
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, fireEvent, act } from '@testing-library/react'
import { useState } from 'react'
import { DateField, isoToDisplay, monthGrid } from '@/components/vcs/date-field'
import { Combo, filterOptions, type ComboOption } from '@/components/vcs/combo'
import { Overlay } from '@/components/vcs/overlay'

afterEach(cleanup)

describe('DateField', () => {
  it('shows ISO as DD/MM/BBBB and builds Monday-first months', () => {
    expect(isoToDisplay('2026-12-08')).toBe('08/12/2569')
    const g = monthGrid(2026, 12) // 1 Dec 2026 is a Tuesday
    expect(g).toHaveLength(42)
    expect(g[0]).toBe('2026-11-30')
    expect(g[1]).toBe('2026-12-01')
  })

  function Harness({ start = null as string | null }) {
    const [v, setV] = useState<string | null>(start)
    const [err, setErr] = useState<string | null>(null)
    return (
      <form data-testid="f">
        <DateField name="due" value={v} onChange={setV} onTextError={setErr} ariaLabel="Due" />
        <output data-testid="err">{err ?? ''}</output>
      </form>
    )
  }

  it('typed B.E. and C.E. years post the same ISO date', () => {
    render(<Harness />)
    const input = screen.getByLabelText('Due') as HTMLInputElement
    const hidden = () => (screen.getByTestId('f') as HTMLFormElement).elements.namedItem('due') as HTMLInputElement
    fireEvent.change(input, { target: { value: '8/12/2569' } })
    fireEvent.blur(input)
    expect(hidden().value).toBe('2026-12-08')
    expect(input.value).toBe('08/12/2569')
    fireEvent.change(input, { target: { value: '09/12/2026' } })
    fireEvent.blur(input)
    expect(hidden().value).toBe('2026-12-09')
    expect(input.value).toBe('09/12/2569')
  })

  it('keeps the last good date and explains a bad one', () => {
    render(<Harness start="2026-12-08" />)
    const input = screen.getByLabelText('Due')
    fireEvent.change(input, { target: { value: '31/02/2569' } })
    fireEvent.blur(input)
    expect(screen.getByTestId('err').textContent).toMatch(/DD\/MM\/YYYY/)
    expect(((screen.getByTestId('f') as HTMLFormElement).elements.namedItem('due') as HTMLInputElement).value).toBe('2026-12-08')
  })

  it('picks from a calendar titled in B.E.', () => {
    render(<Harness start="2026-12-08" />)
    fireEvent.click(screen.getByRole('button', { name: 'Open calendar' }))
    expect(screen.getByText('December 2569')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: '24 December 2569' }))
    expect((screen.getByLabelText('Due') as HTMLInputElement).value).toBe('24/12/2569')
  })
})

const OPTS: ComboOption[] = [
  { value: '1', label: 'Thai Poly Chem', hint: 'Rayong' },
  { value: '2', label: 'Bangkok Glass', hint: 'Pathum Thani' },
  { value: '3', label: 'Siam Cement', hint: 'Bangkok' },
]

describe('Combo', () => {
  it('filters by every word, label or hint; label prefix first', () => {
    expect(filterOptions(OPTS, 'bang').map((o) => o.value)).toEqual(['2', '3'])
    expect(filterOptions(OPTS, 'poly rayong').map((o) => o.value)).toEqual(['1'])
    expect(filterOptions(OPTS, '')).toHaveLength(3)
  })

  it('keyboard picks an option; unknown text offers create', () => {
    const onChange = vi.fn()
    const onCreate = vi.fn()
    render(<Combo options={OPTS} value={null} onChange={onChange} onCreate={onCreate} ariaLabel="Account" />)
    const input = screen.getByRole('combobox', { name: 'Account' })
    fireEvent.focus(input)
    fireEvent.change(input, { target: { value: 'glass' } })
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onChange).toHaveBeenCalledWith('2', OPTS[1])

    fireEvent.change(input, { target: { value: 'Rayong Resin' } })
    expect(screen.getByText(/Create “Rayong Resin” as new account/)).toBeTruthy()
    fireEvent.keyDown(input, { key: 'Enter' })
    expect(onCreate).toHaveBeenCalledWith('Rayong Resin')
  })
})

describe('Overlay', () => {
  it('closes straight away when untouched, asks first when dirty', () => {
    const onClose = vi.fn()
    const { rerender } = render(
      <Overlay open title="New task" onClose={onClose}>
        <input aria-label="Title" />
      </Overlay>,
    )
    expect(document.activeElement).toBe(screen.getByLabelText('Title')) // focus moves into the form
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)

    rerender(
      <Overlay open title="New task" onClose={onClose} dirty>
        <input aria-label="Title" />
      </Overlay>,
    )
    act(() => {
      fireEvent.keyDown(window, { key: 'Escape' })
    })
    expect(onClose).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('alertdialog', { name: 'Discard changes?' })).toBeTruthy()
    expect(document.activeElement?.textContent).toBe('Keep editing') // Cancel first (2.3)
    fireEvent.click(screen.getByRole('button', { name: 'Discard' }))
    expect(onClose).toHaveBeenCalledTimes(2)
  })
})
