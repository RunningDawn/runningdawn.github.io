import { useEffect, useMemo, useState } from 'react'
import { Select, type SelectOption } from '../../components/Select'
import { bossNames, getSignupPicks, itemGroups, listRaids, type ApiBoss, type ApiItem, type ApiSignupPicks, type ItemOption } from './api'
import { formatWhen } from './eventTime'
import { ItemOptionLabel, ItemThumb } from './eventUi'
import { ItemTooltip } from './ItemTooltip'

interface Props {
  eventId: string
  raidId: string
  charId: string
  // The spec they come as (presets are per spec); undefined = main.
  spec?: string
  limit: number
  myClass?: string
  // The raid's loot when the page already has it; otherwise fetched when they add an item.
  bosses?: ApiBoss[]
  // null until the offer has loaded.
  value: ApiItem[] | null
  onChange: (items: ApiItem[]) => void
}

// Reserves chosen while signing up: starts from what the character reserved last time at this raid
// (or its presets), and says which +X a swap would give up.
export function ReservePicks({ eventId, raidId, charId, spec, limit, myClass, bosses, value, onChange }: Props) {
  const [offer, setOffer] = useState<ApiSignupPicks | null>(null)
  const [fetched, setFetched] = useState<ApiBoss[] | null>(null)
  const loot = bosses ?? fetched

  useEffect(() => {
    let live = true
    getSignupPicks(eventId, charId, spec).then(res => {
      if (!live || res.status !== 'ok' || !res.payload) return
      // Last time's reserves first (they may carry a bonus), then presets in order for any slot left.
      const kept = (res.payload.last?.items ?? []).filter(i => !i.hard_reserved)
      const next = res.payload.presets.filter(p => !p.hard_reserved && !kept.some(k => k.id === p.id))
      setOffer(res.payload)
      onChange([...kept, ...next].slice(0, limit))
    })
    return () => { live = false }
  }, [eventId, charId, spec, limit, onChange])

  const groups = useMemo(() => itemGroups(loot ?? []), [loot])
  if (!offer || !value) return null

  const last = offer.last
  const chosen = new Set(value.map(i => i.id))
  const full = value.length >= limit
  const plusOf = (id: string) => last?.items.find(i => i.id === id)?.plus ?? 0
  const dropped = (last?.items ?? []).filter(i => !chosen.has(i.id))
  const losing = dropped.filter(i => i.plus > 0)
  const again = (last?.items ?? []).filter(i => !i.hard_reserved).slice(0, limit)
  const add = (id: string) => {
    const item = (loot ?? []).flatMap(b => b.items).find(i => i.id === id)
    if (item && !full && !chosen.has(id)) onChange([...value, item])
  }
  const loadLoot = () => listRaids().then(res => {
    if (res.status === 'ok') setFetched(res.payload.find(r => r.id === raidId)?.bosses ?? [])
  })

  return (
    <div className="basis-full space-y-2 rounded border border-[#2a2d3a] bg-[#0f1117] p-3" role="group" aria-label="Reserves for this raid">
      <div className="flex items-baseline gap-3 flex-wrap">
        <span className="forge-label">Your reserves</span>
        <span className="text-xs text-[#6b7280]">{value.length}/{limit}</span>
        {last && offer.presets.length > 0 && (
          <span className="ml-auto flex gap-3 text-xs">
            <button type="button" onClick={() => onChange(again)} className="text-[#6b7280] hover:text-[#c4af64] cursor-pointer">Same as last time</button>
            <button type="button" onClick={() => onChange(offer.presets.slice(0, limit))} className="text-[#6b7280] hover:text-[#c4af64] cursor-pointer">Use my presets</button>
          </span>
        )}
      </div>
      <p className="text-xs text-[#6b7280]">
        {last ? `Last time (${last.event.name}, ${formatWhen(last.event.starts_at)}) you reserved these; free slots are filled from your presets. Keep them or swap some out.`
          : offer.presets.length > 0 ? 'Filled in from your presets. Keep them or swap some out.'
          : 'Pick what you want to reserve, or add reserves after signing up.'}
      </p>
      {value.map(i => (
        <div key={i.id} className="flex items-center gap-2 text-sm">
          <ItemThumb item={i} />
          <span className="min-w-0 truncate text-[#e2e4ed]"><ItemTooltip item={i}>{i.name}</ItemTooltip>{i.bosses.length > 0 && <span className="text-xs text-[#6b7280]"> · {bossNames(i)}</span>}</span>
          {plusOf(i.id) > 0 && <span className="text-xs text-[#c4af64] shrink-0">+{plusOf(i.id)}</span>}
          <button type="button" aria-label={`Swap out ${i.name}`} onClick={() => onChange(value.filter(x => x.id !== i.id))} className="ml-auto text-xs text-[#6b7280] hover:text-red-400 cursor-pointer shrink-0">Swap out</button>
        </div>
      ))}
      {dropped.map(i => (
        <div key={i.id} className="flex items-center gap-2 text-sm opacity-70">
          <ItemThumb item={i} />
          <span className="min-w-0 truncate text-[#9ca3af] line-through"><ItemTooltip item={i}>{i.name}</ItemTooltip></span>
          {i.plus > 0 && <span className="text-xs text-[#c4af64] shrink-0">+{i.plus}</span>}
          {i.hard_reserved
            ? <span className="ml-auto text-xs text-[#6b7280] shrink-0">now hard reserved</span>
            : <button type="button" aria-label={`Keep ${i.name}`} disabled={full} title={full ? 'Swap one out first' : undefined} onClick={() => onChange([...value, i])} className="ml-auto text-xs text-[#c4af64] hover:underline cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed shrink-0">Keep</button>}
        </div>
      ))}
      {losing.map(i => (
        <p key={i.id} role="alert" className="text-xs text-amber-400">Swapping out {i.name} gives up its +{i.plus} roll bonus. The bonus only builds while you keep the same reserve.</p>
      ))}
      {loot
        ? (
          <Select<false>
            aria-label="Add a reserve"
            options={groups as unknown as SelectOption[]}
            placeholder={full ? `All ${limit} chosen; swap one out to pick something else` : 'Add an item'}
            isSearchable
            isDisabled={full}
            isOptionDisabled={o => (o as ItemOption).hardReserved || chosen.has(o.value)}
            value={null}
            onChange={o => o && add(o.value)}
            formatOptionLabel={o => <ItemOptionLabel option={o as ItemOption} myClass={myClass} />}
          />
        )
        : !full && <button type="button" onClick={loadLoot} className="text-xs text-[#c4af64] hover:underline cursor-pointer">Pick a different item</button>}
    </div>
  )
}
