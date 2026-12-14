import { describe, expect, it } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ItemTooltip } from './ItemTooltip'

const tooltip = ["Prestor's Stride", 'Item Level 65', 'Legs Mail', '364 Armor', 'Equip: +30 Attack Power.', 'Sell Price: 4 90 65', 'Dropped by: Onyxia'].join(String.fromCharCode(10))

describe('ItemTooltip', () => {
  it('shows a game-style card on hover and hides it on leave', async () => {
    const user = userEvent.setup()
    render(<ItemTooltip item={{ tooltip, quality: 4 }}>boots</ItemTooltip>)
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
    await user.hover(screen.getByText('boots'))
    const tip = screen.getByRole('tooltip')
    expect(screen.getByText("Prestor's Stride")).toHaveStyle({ color: '#a335ee' })
    // Slot left, armour type right; equip lines green; Wowhead-only lines dropped.
    expect(screen.getByText('Legs')).toBeInTheDocument()
    expect(screen.getByText('Mail')).toBeInTheDocument()
    expect(screen.getByText('Equip: +30 Attack Power.').parentElement).toHaveStyle({ color: '#1eff00' })
    expect(tip).toHaveTextContent('Sell Price: 4g90s65c')
    expect(tip).not.toHaveTextContent('Dropped by')
    await user.unhover(screen.getByText('boots'))
    expect(screen.queryByRole('tooltip')).not.toBeInTheDocument()
  })

  it('renders only the children without tooltip text', () => {
    render(<ItemTooltip item={{}}>plain</ItemTooltip>)
    expect(screen.getByText('plain')).toBeInTheDocument()
  })
})
