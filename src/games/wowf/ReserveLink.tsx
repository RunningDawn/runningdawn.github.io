import { useCallback, useEffect, useState } from 'react'
import { API_URLS } from '../../config/apiUrls'
import type { Envelope } from '../../lib/api'
import { bossOrder, type ApiBoss, type ApiReserve } from './api'
import { formatWhen } from './eventTime'
import { ClassBadges, HardReserveBadge, ItemThumb, Spinner } from './eventUi'
import { ItemTooltip, ItemTooltipCard } from './ItemTooltip'

const KEY = 'wowf_reserve_link'

interface LinkPage {
  event: { id: string; name: string; starts_at: string; ruleset: string; raid: { name: string } | null; reserve_limit: number; locked: boolean; cancelled: boolean }
  character: { id: string; name: string; class: string }
  status: string | null
  reserves: ApiReserve[]
  bosses: ApiBoss[]
}

// The key arrives after the # (never sent to a server); keep it for this tab only and take it out of the address bar.
function takeKey() {
  const fresh = window.location.hash.slice(1)
  if (fresh) window.history.replaceState(null, '', window.location.pathname)
  // Storage can be blocked (private windows); the page then works until it is reloaded.
  try {
    if (fresh) sessionStorage.setItem(KEY, fresh)
    return fresh || sessionStorage.getItem(KEY) || ''
  } catch {
    return fresh
  }
}

// Not forgeFetch: this page runs on the link's key, not a login, and a refused key must not sign the visitor out of the site.
async function linkFetch<T>(key: string, path = '', init?: RequestInit): Promise<Envelope<T>> {
  try {
    const res = await fetch(`${API_URLS.forgeAPI}/game/wowf/link${path}`, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Link ${key}` } })
    const body = await res.json().catch(() => null)
    if (body && typeof body === 'object' && 'status' in body) return body
    return { status: 'error', message: String(body?.detail ?? body?.message ?? `Request failed (${res.status})`) }
  } catch {
    return { status: 'error', message: 'Network error; check your connection and try again' }
  }
}

// Opened from Discord's "Pick in browser": one character's reserves for one raid, with item tooltips and no login.
export function ReserveLink() {
  const [key] = useState(takeKey)
  const [page, setPage] = useState<LinkPage | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [shown, setShown] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const reload = useCallback(async () => {
    if (!key) return setError('Open this page from the Reserves button in Discord.')
    const res = await linkFetch<LinkPage>(key)
    if (res.status === 'ok') setPage(res.payload)
    else setError(res.message)
  }, [key])
  useEffect(() => { reload() }, [reload])

  async function change(path: string, init: RequestInit) {
    setBusy(true)
    setError(null)
    const res = await linkFetch<unknown>(key, path, init)
    await reload()
    // After the reload, so its own outcome cannot hide why the change was refused.
    if (res.status !== 'ok') setError(res.message)
    setBusy(false)
  }

  if (!page) return error ? <p className="text-sm text-red-400" role="alert">{error}</p> : <Spinner />

  const { event, character, reserves } = page
  const held = new Set(reserves.map(r => r.item.id))
  const full = reserves.length >= event.reserve_limit
  // The server refuses these too; this only saves a pointless press.
  const closed = busy || event.locked || event.cancelled

  return (
    <div className="max-w-3xl space-y-6">
      <div className="forge-card space-y-1">
        <h2 className="text-lg font-semibold text-[#e2e4ed]">{event.name}</h2>
        <p className="text-sm text-[#9ca3af]">{formatWhen(event.starts_at)} &middot; {event.ruleset}{event.raid && <> &middot; {event.raid.name}</>}</p>
        <p className="text-sm text-[#9ca3af]">Reserves for <b className="text-[#e2e4ed]">{character.name}</b>{page.status && <> &middot; {page.status}</>}</p>
        {(event.locked || event.cancelled) && <p className="text-xs uppercase tracking-widest text-red-400">{event.cancelled ? 'cancelled' : 'locked: reserves can no longer change'}</p>}
      </div>

      {error && <p className="text-sm text-red-400" role="alert">{error}</p>}

      <section className="space-y-3">
        <h3 className="forge-label">Your reserves<span className="ml-2 normal-case tracking-normal text-[#6b7280]">{reserves.length}/{event.reserve_limit}</span></h3>
        <div className="forge-card space-y-2">
          {reserves.length === 0 && <p className="text-sm text-[#6b7280]">Nothing reserved yet. Pick from the loot below.</p>}
          {reserves.map(r => (
            <div key={r.id} className="flex items-center gap-2 text-sm">
              <ItemThumb item={r.item} />
              <span className="min-w-0 truncate text-[#e2e4ed]"><ItemTooltip item={r.item}>{r.item.name}</ItemTooltip></span>
              <span className="text-xs text-[#c4af64] shrink-0">+{r.plus}</span>
              {r.outcome === 'reserved' && <button type="button" disabled={closed} aria-label={`Remove ${r.item.name}`} onClick={() => change(`/reserves/${r.id}`, { method: 'DELETE' })} className="ml-auto text-xs text-[#6b7280] hover:text-red-400 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">Remove{r.plus > 0 ? ` (gives up +${r.plus})` : ''}</button>}
            </div>
          ))}
          {full && <p className="text-xs text-[#6b7280]">All {event.reserve_limit} used; remove one to pick something else.</p>}
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="forge-label">Raid loot</h3>
        <p className="text-xs text-[#6b7280]">Hover an item for its stats, or tap its name.</p>
        {page.bosses.length === 0 && <p className="text-sm text-[#6b7280]">No loot entered for this raid yet.</p>}
        {bossOrder(page.bosses).map(b => (
          <details key={b.id} className="forge-card">
            <summary className="cursor-pointer text-sm text-[#e2e4ed]">{b.name}<span className="ml-2 text-xs text-[#6b7280]">{b.items.length}</span></summary>
            <div className="mt-3 space-y-1.5">
              {b.items.map(i => (
                <div key={i.id}>
                  <div className="flex items-center gap-2 text-sm">
                    <ItemThumb item={i} />
                    <button type="button" aria-expanded={shown === i.id} onClick={() => setShown(shown === i.id ? null : i.id)} className="flex-1 min-w-0 truncate text-left text-[#e2e4ed] cursor-pointer"><ItemTooltip item={i}>{i.name}</ItemTooltip></button>
                    <ClassBadges classes={i.recommended_classes} highlight={character.class} />
                    {i.hard_reserved && <HardReserveBadge note={i.hard_reserve_note} />}
                    {held.has(i.id)
                      ? <span className="text-xs text-[#c4af64] shrink-0">reserved</span>
                      : <button type="button" disabled={closed || full || i.hard_reserved} aria-label={`Reserve ${i.name}`} onClick={() => change('/reserves', { method: 'POST', body: JSON.stringify({ item_id: i.id }) })} className="forge-btn-active cursor-pointer text-xs shrink-0 disabled:opacity-40 disabled:cursor-not-allowed">Reserve</button>}
                  </div>
                  {shown === i.id && i.tooltip && <div className="mt-1 ml-10"><ItemTooltipCard tooltip={i.tooltip} quality={i.quality} /></div>}
                </div>
              ))}
            </div>
          </details>
        ))}
      </section>
    </div>
  )
}
