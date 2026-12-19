import { useCallback, useEffect, useMemo, useState } from 'react'
import { ConfirmButton } from '../../components/ConfirmButton'
import { Select, type SelectOption } from '../../components/Select'
import {
  assignCharacter, dismissClaim, getAccess, getGuildRoster, getNotices, putAccess,
  type ApiAccess, type ApiNotice, type GuildRosterEntry,
} from './api'
import { useWowfAccess } from './access'
import { ArmoryLink, Spinner } from './eventUi'

// Leadership: requests and clashes to settle, and the lock on guests.
function Board() {
  const [notices, setNotices] = useState<ApiNotice[] | null>(null)
  const [access, setAccess] = useState<ApiAccess | null>(null)
  const [roster, setRoster] = useState<GuildRosterEntry[]>([])
  const [error, setError] = useState<string | null>(null)
  const [pick, setPick] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const [n, a, r] = await Promise.all([getNotices(), getAccess(), getGuildRoster()])
    if (n.status === 'ok') setNotices(n.payload); else setError(n.message)
    if (a.status === 'ok') setAccess(a.payload); else setError(a.message)
    if (r.status === 'ok') setRoster(r.payload)
  }, [])
  useEffect(() => { reload() }, [reload])

  async function run(action: () => Promise<{ status: string; message?: string }>, what: string) {
    setError(null)
    const res = await action()
    if (res.status !== 'ok') setError(`${what} failed: ${res.message}`)
    await reload()
  }

  const owners = useMemo(() => new Map(roster.flatMap(e => (e.user_id ? [[e.user_id, e] as const] : []))), [roster])
  const ownerOf = (userId: string | null) => (userId === null ? 'Pickup (made by leadership)' : owners.get(userId)?.has_role ? `${owners.get(userId)!.username} (guild member)` : `${owners.get(userId)?.username ?? 'Unknown'} (guest)`)
  const blockedIds = useMemo(() => new Set((access?.blocked ?? []).map(b => b.user_id)), [access])
  // Accounts outside the guild that have a character and are not blocked yet.
  const guestOpts = useMemo<SelectOption[]>(() => roster.filter(e => e.user_id && !e.has_role && !blockedIds.has(e.user_id)).map(e => ({ value: e.user_id!, label: `${e.username}${e.discord_username ? ` (${e.discord_username})` : ''}` })), [roster, blockedIds])

  if (!notices || !access) return error ? <p className="text-sm text-red-400">{error}</p> : <Spinner />
  const save = (paused: boolean, blocked: string[], what: string) => run(() => putAccess(paused, blocked), what)
  const ids = access.blocked.map(b => b.user_id)

  return (
    <div className="space-y-6">
      {error && <p className="text-sm text-red-400">{error}</p>}

      <section className="space-y-3">
        <h3 className="forge-label">Notices ({notices.length})</h3>
        {notices.length === 0 && <p className="text-sm text-[#6b7280]">Nothing to look at.</p>}
        {notices.map(n => (
          <div key={`${n.kind}:${n.characters.map(c => c.id).join()}`} className="forge-card space-y-2">
            {n.kind === 'claim'
              ? (
                <>
                  <p className="text-sm text-[#e2e4ed]"><b>{n.username ?? 'Someone'}</b> asks to claim <b>{n.name}</b> ({n.ruleset}), a character leadership made. <ArmoryLink name={n.name} /></p>
                  <p className="text-xs text-[#6b7280]">Approving moves the character to their account with its raid history and SR+ bonus. Check it is really theirs first.</p>
                  <div className="flex gap-2">
                    <ConfirmButton label="Approve" ariaLabel={`Approve claim on ${n.name}`} confirmPrompt="Hand it over?" onConfirm={() => run(() => assignCharacter(n.characters[0].id, n.user_id!), 'Approving the claim')} className="forge-btn-active cursor-pointer text-xs" />
                    <button type="button" aria-label={`Dismiss claim on ${n.name}`} onClick={() => run(() => dismissClaim(n.characters[0].id), 'Dismissing the claim')} className="forge-btn cursor-pointer text-xs">Dismiss</button>
                  </div>
                </>
              )
              : (
                <>
                  <p className="text-sm text-[#e2e4ed]">Two characters are called <b>{n.name}</b> on {n.ruleset}. <ArmoryLink name={n.name} /></p>
                  <ul className="text-xs text-[#9ca3af] space-y-0.5">
                    {n.characters.map(c => <li key={c.id}>Level {c.level} {c.class}: {ownerOf(c.user_id)}{c.archived ? ', archived' : ''}</li>)}
                  </ul>
                  <p className="text-xs text-[#6b7280]">A guild member took a name a guest already had. Talk to them, then delete the wrong one on the Guild Roster.</p>
                </>
              )}
          </div>
        ))}
      </section>

      <section className="space-y-3">
        <h3 className="forge-label">Guest access</h3>
        <div className="forge-card space-y-4">
          <label className="flex items-start gap-2 text-sm text-[#e2e4ed] cursor-pointer">
            <input type="checkbox" aria-label="Pause new guest registrations" checked={access.paused} onChange={e => save(e.target.checked, ids, 'Saving the pause')} className="mt-1" />
            <span>Pause new guest registrations<span className="block text-xs text-[#6b7280]">New accounts from outside the guild are turned away. Guests who already have a character carry on, and guild members are never affected.</span></span>
          </label>
          <div className="space-y-2 border-t border-[#2a2d3a] pt-3">
            <p className="text-sm text-[#e2e4ed]">Blocked accounts ({access.blocked.length})</p>
            <p className="text-xs text-[#6b7280]">A blocked account loses all guest access straight away: characters, sign-ups, reserves, availability. Their existing sign-ups stay until you remove them from the event.</p>
            <div className="flex items-end gap-2 flex-wrap">
              <div className="w-72"><Select aria-label="Guest to block" placeholder="Guest account…" options={guestOpts} isSearchable value={guestOpts.find(o => o.value === pick) ?? null} onChange={o => setPick(o?.value ?? null)} /></div>
              <button type="button" disabled={!pick} onClick={() => { save(access.paused, [...ids, pick!], 'Blocking'); setPick(null) }} className="px-3 py-1.5 rounded text-sm font-medium text-white bg-red-600/80 hover:bg-red-600 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">Block</button>
            </div>
            {access.blocked.map(b => (
              <div key={b.user_id} className="flex items-center gap-3 text-sm">
                <span className="text-red-300">{b.username ?? b.user_id}</span>
                <button type="button" aria-label={`Unblock ${b.username ?? b.user_id}`} onClick={() => save(access.paused, ids.filter(i => i !== b.user_id), 'Unblocking')} className="text-xs text-[#9ca3af] hover:text-[#c4af64] cursor-pointer">Unblock</button>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  )
}

export function Notices() {
  const { leadership } = useWowfAccess()
  return (
    <div className="max-w-3xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-[#e2e4ed]">Notices &amp; Guests</h1>
        <p className="text-sm text-[#6b7280]">Requests and name clashes to settle, and who from outside the guild may use the site.</p>
      </div>
      {leadership ? <Board /> : <p className="text-sm text-red-400">This page is for WoW guild leadership.</p>}
    </div>
  )
}
