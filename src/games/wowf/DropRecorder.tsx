import { useMemo, useState } from 'react'
import { ConfirmButton } from '../../components/ConfirmButton'
import { Select, type SelectOption } from '../../components/Select'
import { deleteDrop, recordDrop, type ApiBoss, type ApiEventDetail } from './api'
import { CharacterName, ClassBadges, DropRow, HardReserveBadge, ItemThumb, OutcomeTag } from './eventUi'
import { ItemTooltip } from './ItemTooltip'

interface Props {
  event: ApiEventDetail
  // The raid's bosses that have loot, in kill order.
  bosses: ApiBoss[]
  run: (action: () => Promise<{ status: string; message?: string }>, what: string) => void
}

// Raid-night loot: tap the boss, tap what dropped, tap who gets it.
export function DropRecorder({ event, bosses, run }: Props) {
  const [bossId, setBossId] = useState<string | null>(null)
  const [itemId, setItemId] = useState<string | null>(null)
  const [winnerId, setWinnerId] = useState<string | null>(null)
  const [pug, setPug] = useState('')

  const boss = bosses.find(b => b.id === bossId) ?? null
  const item = boss?.items.find(i => i.id === itemId) ?? null
  const winnerOpts = useMemo<SelectOption[]>(() => event.attendance.filter(a => a.status !== 'withdrawn').map(a => ({ value: a.character.id, label: a.character.name })), [event])
  const reserversOf = (id: string) => event.reserves.filter(r => r.item.id === id).sort((a, b) => b.plus - a.plus)
  const droppedAt = (id: string) => event.drops.filter(d => d.boss?.id === id).length
  // Outside the guild (guest account or pickup), so the raid lead can weigh it.
  const pugs = useMemo(() => new Set(event.attendance.filter(a => a.character.guest || a.character.user_id === null).map(a => a.character.id)), [event])

  function award(characterId: string | null, pugName?: string) {
    run(() => recordDrop(event.id, itemId!, characterId, bossId ?? undefined, pugName), 'Recording the drop')
    setItemId(null)
    setWinnerId(null)
    setPug('')
  }

  return (
    <div className="forge-card space-y-3">
      {bosses.length === 0 && <p className="text-sm text-[#6b7280]">No loot entered for this raid yet.</p>}
      {bosses.length > 0 && (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Boss">
          {bosses.map(b => (
            <button key={b.id} type="button" aria-pressed={b.id === bossId} onClick={() => { setBossId(b.id); setItemId(null) }}
              className={`px-3 py-1.5 rounded border text-sm cursor-pointer transition-colors ${b.id === bossId ? 'border-[#c4af64] bg-[#c4af64]/10 text-[#c4af64]' : 'border-[#2a2d3a] text-[#9ca3af] hover:text-[#e2e4ed] hover:border-[#3a4060]'}`}>
              {b.name}{droppedAt(b.id) > 0 && <span className="ml-1.5 text-xs text-[#6b7280]">{droppedAt(b.id)}</span>}
            </button>
          ))}
        </div>
      )}
      {bosses.length > 0 && !boss && <p className="text-sm text-[#6b7280]">Pick the boss you just killed.</p>}

      {boss && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-1.5" role="group" aria-label="Dropped item">
          {boss.items.map(i => {
            const reserved = reserversOf(i.id).length
            const dropped = event.drops.filter(d => d.item.id === i.id).length
            return (
              <button key={i.id} type="button" aria-pressed={i.id === itemId} aria-label={i.name} onClick={() => { setItemId(i.id === itemId ? null : i.id); setWinnerId(null); setPug('') }}
                className={`flex items-center gap-2 px-2 py-1.5 rounded border text-left text-sm cursor-pointer transition-colors ${i.id === itemId ? 'border-[#c4af64] bg-[#c4af64]/10' : reserved ? 'border-[#c4af64]/40 hover:border-[#c4af64]' : 'border-[#2a2d3a] hover:border-[#3a4060]'}`}>
                <ItemThumb item={i} />
                <span className="flex-1 min-w-0 truncate text-[#e2e4ed]"><ItemTooltip item={i}>{i.name}</ItemTooltip></span>
                <ClassBadges classes={i.recommended_classes} />
                {i.hard_reserved && <HardReserveBadge />}
                {reserved > 0 && <span className="text-xs text-[#c4af64] shrink-0">{reserved} SR</span>}
                {dropped > 0 && <span className="text-xs text-[#6b7280] shrink-0">dropped{dropped > 1 ? ` ×${dropped}` : ''}</span>}
              </button>
            )
          })}
        </div>
      )}

      {item && (() => {
        const reservers = reserversOf(item.id)
        return (
          <div className="space-y-3 rounded border border-[#c4af64]/40 bg-[#0f1117] p-3">
            <p className="text-sm text-[#e2e4ed]">Who gets <b>{item.name}</b>?</p>
            {reservers.length > 0 && (
              <div className="space-y-1.5">
                <p className="forge-label">Soft reserved by</p>
                {reservers.map(r => (
                  <div key={r.id} className="flex items-center gap-3 text-sm">
                    <CharacterName character={r.character} />
                    {pugs.has(r.character.id) && <span className="text-[10px] uppercase tracking-widest px-1 rounded text-amber-300 bg-amber-900/30">PUG</span>}
                    <span className="text-xs text-[#c4af64]">+{r.plus}</span>
                    {r.outcome !== 'reserved' && <OutcomeTag outcome={r.outcome} />}
                    <button type="button" onClick={() => award(r.character.id)} aria-label={`Won ${r.character.name}`} className="ml-auto forge-btn-active cursor-pointer text-xs">Won</button>
                  </div>
                ))}
              </div>
            )}
            {reservers.length === 0 && (
              <div className="flex items-end gap-3 flex-wrap">
                <label className="flex flex-col gap-1 w-56"><span className="forge-label">{item.hard_reserved ? 'Guild hard reserve: give it to' : 'Free roll: nobody reserved this'}</span>
                  <Select aria-label="Winner" options={winnerOpts} placeholder="Someone on the event" isSearchable value={winnerOpts.find(o => o.value === winnerId) ?? null} onChange={o => setWinnerId(o?.value ?? null)} />
                </label>
                <button type="button" disabled={!winnerId} onClick={() => award(winnerId)} className="forge-btn-active cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">Record</button>
              </div>
            )}
            <div className="flex items-end gap-3 flex-wrap border-t border-[#2a2d3a] pt-3">
              <label className="flex flex-col gap-1 w-56"><span className="forge-label">Not on the event (PUG)</span>
                <input type="text" aria-label="PUG name" maxLength={40} placeholder="Name (optional)" value={pug} onChange={e => setPug(e.target.value)} className="forge-input" />
              </label>
              <button type="button" onClick={() => award(null, pug.trim() || 'PUG')} className="forge-btn cursor-pointer">Give to PUG</button>
              <button type="button" onClick={() => award(null)} className="ml-auto text-xs text-[#6b7280] hover:text-[#e2e4ed] cursor-pointer pb-2">Nobody / disenchanted</button>
            </div>
          </div>
        )
      })()}

      {event.drops.length > 0 && (
        <div className="space-y-2 border-t border-[#2a2d3a] pt-3">
          <p className="forge-label">Recorded tonight</p>
          {event.drops.map(d => (
            <DropRow key={d.id} drop={d}>
              <ConfirmButton label="Remove" ariaLabel={`Remove drop ${d.item.name}`} confirmPrompt="Remove?" onConfirm={() => run(() => deleteDrop(d.id), 'Removing the drop')} className="ml-auto text-xs text-[#4b5563] hover:text-red-400" />
            </DropRow>
          ))}
        </div>
      )}
    </div>
  )
}
