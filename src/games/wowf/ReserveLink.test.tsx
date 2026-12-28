import { afterEach, describe, expect, it, vi } from 'vitest'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { ReserveLink } from './ReserveLink'

const item = (id: string, name: string, extra = {}) => ({ id, name, slot: null, recommended_classes: [], image_url: null, notes: null, hard_reserved: false, tooltip: `${name}\nItem Level 70`, quality: 4, bosses: [], updated_at: null, ...extra })
const page = (reserves: unknown[]) => ({
  event: { id: 'e1', name: 'MC night', starts_at: '2099-01-01T20:00:00Z', ruleset: 'PvP', raid: { name: 'Molten Core' }, reserve_limit: 1, locked: false, cancelled: false },
  character: { id: 'c1', name: 'Thrall', class: 'Shaman' }, status: 'accepted', reserves,
  bosses: [{ id: 'b1', raid_id: 'r1', name: 'Ragnaros', position: 0, is_trash: false, items: [item('i1', 'Sulfuras'), item('i2', 'Guild Thing', { hard_reserved: true })] }],
})

function api(routes: (method: string, path: string) => unknown) {
  const calls: { method: string; path: string; auth: string; body?: string }[] = []
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    const path = url.split('/game/wowf/link')[1]
    calls.push({ method, path, auth: (init?.headers as Record<string, string>).Authorization, body: init?.body as string | undefined })
    return { status: 200, json: async () => routes(method, path) } as Response
  }))
  return calls
}

afterEach(() => { vi.unstubAllGlobals(); sessionStorage.clear(); window.history.replaceState(null, '', '/') })

describe('ReserveLink', () => {
  it('opens on the key from the link, shows tooltips, reserves and removes', async () => {
    const user = userEvent.setup()
    let reserves: unknown[] = []
    const calls = api((method, path) => {
      if (method === 'POST') reserves = [{ id: 'r1', item: item('i1', 'Sulfuras'), plus: 20, outcome: 'reserved' }]
      if (method === 'DELETE') reserves = []
      return { status: 'ok', payload: path ? null : page(reserves) }
    })
    window.history.replaceState(null, '', '/wow-forever/reserve#KEY')
    render(<ReserveLink />)
    expect(await screen.findByText('MC night')).toBeInTheDocument()
    // The key leaves the address bar and rides only in the header.
    expect(window.location.hash).toBe('')
    expect(calls[0]).toMatchObject({ method: 'GET', path: '', auth: 'Link KEY' })
    expect(screen.getByText('0/1')).toBeInTheDocument()
    // Tapping the name shows the stats inline (phones cannot hover).
    await user.click(screen.getByRole('button', { name: 'Sulfuras' }))
    expect(screen.getByText('Item Level 70')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Reserve Guild Thing' })).toBeDisabled()
    await user.click(screen.getByRole('button', { name: 'Reserve Sulfuras' }))
    expect(await screen.findByText('1/1')).toBeInTheDocument()
    expect(calls.find(c => c.method === 'POST')).toMatchObject({ path: '/reserves', body: '{"item_id":"i1"}', auth: 'Link KEY' })
    await user.click(screen.getByRole('button', { name: 'Remove Sulfuras' }))
    expect(await screen.findByText('0/1')).toBeInTheDocument()
    expect(calls.find(c => c.method === 'DELETE')?.path).toBe('/reserves/r1')
  })

  it('a newer link replaces the stored key, and a locked raid cannot be changed', async () => {
    sessionStorage.setItem('wowf_reserve_link', 'OLD')
    const locked = page([{ id: 'r1', item: item('i1', 'Sulfuras'), plus: 0, outcome: 'reserved' }])
    locked.event.locked = true
    locked.event.reserve_limit = 2
    const calls = api(() => ({ status: 'ok', payload: locked }))
    window.history.replaceState(null, '', '/wow-forever/reserve#NEW')
    render(<ReserveLink />)
    expect(await screen.findByText('locked: reserves can no longer change')).toBeInTheDocument()
    expect(calls[0].auth).toBe('Link NEW')
    expect(screen.getByRole('button', { name: 'Remove Sulfuras' })).toBeDisabled()
  })

  it('shows why a change was refused', async () => {
    const user = userEvent.setup()
    api(method => method === 'POST' ? { status: 'error', message: 'Reserve limit reached (1)' } : { status: 'ok', payload: page([]) })
    window.history.replaceState(null, '', '/wow-forever/reserve#KEY')
    render(<ReserveLink />)
    await user.click(await screen.findByRole('button', { name: 'Reserve Sulfuras' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Reserve limit reached (1)')
    expect(screen.getByRole('button', { name: 'Reserve Sulfuras' })).toBeEnabled()
  })

  it('says so when the link expired or there is no key', async () => {
    const calls = api(() => ({ status: 'error', message: 'This link has expired.' }))
    sessionStorage.setItem('wowf_reserve_link', 'OLD')
    const { unmount } = render(<ReserveLink />)
    expect(await screen.findByText('This link has expired.')).toBeInTheDocument()
    unmount()
    sessionStorage.clear()
    render(<ReserveLink />)
    expect(await screen.findByText('Open this page from the Reserves button in Discord.')).toBeInTheDocument()
    // Nothing is asked of the server without a key.
    expect(calls).toHaveLength(1)
  })
})
