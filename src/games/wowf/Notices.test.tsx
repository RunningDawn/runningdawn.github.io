import { beforeEach, describe, expect, it, vi } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { AuthContext, type AuthContextType } from '../../auth/authContext'
import type { ApiAccess, ApiNotice, GuildRosterEntry } from './api'
import { Notices } from './Notices'
import type { ApiCharacter } from './roster'

const fetchSpy = vi.fn()
globalThis.fetch = fetchSpy
const ok = (p: unknown) => new Response(JSON.stringify({ status: 'ok', message: '', payload: p }), { status: 200 })

const char = (over: Partial<ApiCharacter>): ApiCharacter => ({
  id: 'p1', user_id: null, name: 'Aldric Stone', faction: 'Alliance', race: 'Human', class: 'Warrior', ruleset: 'PvP',
  level: 60, main_spec: null, off_spec: null, role: null, professions: [], is_main: false, position: 0, data: {}, updated_at: null, ...over,
})
const entry = (over: Partial<GuildRosterEntry>): GuildRosterEntry => ({
  user_id: 'u?', username: '?', discord_username: null, avatar: null, nickname: null, is_member: false, has_role: false, characters: [], ...over,
})

let notices: ApiNotice[]
let access: ApiAccess
const calls: { method: string; url: string; body?: Record<string, unknown> }[] = []

beforeEach(() => {
  calls.length = 0
  notices = [
    { kind: 'claim', name: 'Aldric Stone', ruleset: 'PvP', characters: [char({})], user_id: 'u7', username: 'pugsley' },
    { kind: 'name_clash', name: 'Thrall Hellscream', ruleset: 'PvP', characters: [
      char({ id: 'a', user_id: 'u7', name: 'Thrall Hellscream', class: 'Shaman' }),
      char({ id: 'b', user_id: 'u1', name: 'Thrall Hellscream', class: 'Shaman' })] },
  ]
  access = { paused: false, blocked: [{ user_id: 'u9', username: 'griefer' }] }
  fetchSpy.mockReset()
  fetchSpy.mockImplementation((url: string | URL, init?: RequestInit) => {
    const u = String(url)
    const method = init?.method ?? 'GET'
    const body = init?.body ? JSON.parse(init.body as string) : undefined
    calls.push({ method, url: u, body })
    if (u.endsWith('/guild/notices')) return Promise.resolve(ok(notices))
    if (u.endsWith('/guild/access') && method === 'PUT') {
      access = { paused: body.paused, blocked: body.blocked.map((id: string) => ({ user_id: id, username: id === 'u7' ? 'pugsley' : 'griefer' })) }
      return Promise.resolve(ok(access))
    }
    if (u.endsWith('/guild/access')) return Promise.resolve(ok(access))
    if (u.endsWith('/guild/roster')) {
      return Promise.resolve(ok([
        entry({ user_id: 'u1', username: 'Jakob', is_member: true, has_role: true }),
        entry({ user_id: 'u7', username: 'pugsley', discord_username: 'pugs' }),
      ]))
    }
    if (u.endsWith('/claim') || u.endsWith('/assign')) notices = notices.filter(n => n.kind !== 'claim')
    return Promise.resolve(ok(null))
  })
})

function ctx(leadership: boolean): AuthContextType {
  return {
    user: {
      id: 'u1', discord_id: 'd1', username: 'Jakob', avatar: null,
      guilds: { running_dawn: { is_member: true, roles: { wowf_member: true, wowf_leadership: leadership } } },
    },
    loading: false, isAuthenticated: true, login: vi.fn(), logout: vi.fn(),
  }
}
const page = (leadership = true) => render(<AuthContext.Provider value={ctx(leadership)}><Notices /></AuthContext.Provider>)

describe('Notices & Guests', () => {
  it('is for leadership only', () => {
    page(false)
    expect(screen.getByText(/for WoW guild leadership/)).toBeInTheDocument()
    expect(fetchSpy).not.toHaveBeenCalled()
  })

  it('lists claims and name clashes, and approves or dismisses a claim', async () => {
    const user = userEvent.setup()
    page()
    expect(await screen.findByText('Notices (2)')).toBeInTheDocument()
    expect(screen.getByText(/asks to claim/)).toHaveTextContent('pugsley asks to claim Aldric Stone (PvP)')
    expect(screen.getByText(/Level 60 Shaman: pugsley .guest./)).toBeInTheDocument()
    expect(screen.getByText(/Level 60 Shaman: Jakob .guild member./)).toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: 'Approve claim on Aldric Stone' }))
    await user.click(screen.getByRole('button', { name: 'Yes' }))
    await waitFor(() => expect(calls.find(c => c.url.endsWith('/guild/characters/p1/assign'))?.body).toEqual({ user_id: 'u7' }))
    expect(await screen.findByText('Notices (1)')).toBeInTheDocument()
  })

  it('dismisses a claim', async () => {
    page()
    await userEvent.setup().click(await screen.findByRole('button', { name: 'Dismiss claim on Aldric Stone' }))
    await waitFor(() => expect(calls.some(c => c.method === 'DELETE' && c.url.endsWith('/guild/characters/p1/claim'))).toBe(true))
  })

  it('pauses registrations, blocks a guest and unblocks one', async () => {
    const user = userEvent.setup()
    page()
    await user.click(await screen.findByRole('checkbox', { name: 'Pause new guest registrations' }))
    await waitFor(() => expect(calls.find(c => c.method === 'PUT')?.body).toEqual({ paused: true, blocked: ['u9'] }))

    // Only guests can be blocked: the guild member is not offered.
    await user.click(screen.getByRole('combobox', { name: 'Guest to block' }))
    expect(screen.queryByRole('option', { name: /Jakob/ })).not.toBeInTheDocument()
    await user.click(screen.getByRole('option', { name: 'pugsley (pugs)' }))
    await user.click(screen.getByRole('button', { name: 'Block' }))
    await waitFor(() => expect(calls.filter(c => c.method === 'PUT').pop()?.body).toEqual({ paused: true, blocked: ['u9', 'u7'] }))

    await user.click(await screen.findByRole('button', { name: 'Unblock griefer' }))
    await waitFor(() => expect(calls.filter(c => c.method === 'PUT').pop()?.body).toEqual({ paused: true, blocked: ['u7'] }))
  })
})
