import type { ReactNode } from 'react'
import { ItemTooltip } from './ItemTooltip'
import { bossNames, bossOrder, imageSrc, type ApiAttendance, type ApiBoss, type ApiDrop, type ApiItem, type ApiReserve, type ItemOption, type ApiRoleCount } from './api'
import { CLASS_COLORS, armoryUrl, capFull, eventCaps, specIcon, type ApiCharacter } from './roster'

export function KindBadge({ kind }: { kind: string }) {
  const tone = kind === 'raid' ? 'text-[#c4af64] bg-[#c4af64]/10' : kind === 'pvp' ? 'text-red-300 bg-red-900/30' : 'text-[#9ca3af] bg-[#2a2d3a]'
  return <span className={`text-[10px] uppercase tracking-widest px-1.5 py-0.5 rounded ${tone}`}>{kind}</span>
}

export function StyleBadge({ style }: { style: string | null }) {
  if (!style) return null
  return <span className="text-[10px] uppercase tracking-widest px-1.5 py-0.5 rounded text-sky-300 bg-sky-900/30">{style}</span>
}

// Spots taken per role, class and spec cap; green once a cap is full (further sign-ups are waitlisted).
export function CompositionLine({ data, attendance }: { data: Record<string, unknown>; attendance: ApiAttendance[] }) {
  const caps = eventCaps(data, attendance)
  if (caps.length === 0) return null
  return (
    <span className="flex items-center gap-3 flex-wrap text-xs" title="Spots taken. Sign-ups past a full one go on the waitlist.">
      {caps.map(c => (
        <span key={c.key} className={c.want === 0 ? 'text-[#9ca3af]' : capFull(c) ? 'text-green-400' : 'text-amber-400'}>{c.label} {c.have}/{c.want}</span>
      ))}
    </span>
  )
}

/** Head counts for people who don't get to see who is coming. */
export function SignupCounts({ signups }: { signups?: ApiRoleCount }) {
  if (!signups) return null
  const roles = [['tank', 'tank'], ['healer', 'healer'], ['dps', 'dps'], ['none', 'no role']] as const
  const parts = roles.filter(([k]) => signups[k] > 0).map(([k, label]) => `${signups[k]} ${label}`)
  return (
    <span className="text-xs text-[#6b7280]">
      {signups.total} signed up{parts.length > 0 && ` (${parts.join(', ')})`}{(signups.waitlist ?? 0) > 0 && `, ${signups.waitlist} on the waitlist`}.
    </span>
  )
}

export function CancelledBadge() {
  return <span className="text-[10px] uppercase tracking-widest px-1.5 py-0.5 rounded text-red-300 bg-red-900/30">Cancelled</span>
}

export function HardReserveBadge({ note }: { note?: string | null }) {
  return <span title={note ?? undefined} className="text-[10px] uppercase tracking-widest px-1.5 py-0.5 rounded text-amber-300 bg-amber-900/30">Guild hard reserve</span>
}

export function Spinner() {
  return (
    <div className="flex items-center justify-center py-16">
      <div className="w-6 h-6 border-2 border-[#c4af64] border-t-transparent rounded-full animate-spin" role="status" aria-label="Loading" />
    </div>
  )
}

export function OutcomeTag({ outcome }: { outcome: string }) {
  const tone = outcome === 'won' ? 'text-green-400' : outcome === 'lost' ? 'text-[#9ca3af]' : outcome === 'absent' ? 'text-red-400' : 'text-[#6b7280]'
  return <span className={`text-xs ${tone}`}>{outcome}</span>
}

// Recommended-class dots in class colours; `highlight` marks the viewer's class.
export function ClassBadges({ classes, highlight }: { classes: string[]; highlight?: string }) {
  if (classes.length === 0) return null
  return (
    <span className="flex items-center gap-1" title={classes.join(', ')}>
      {classes.map(c => (
        <span key={c} className={`text-[10px] px-1 rounded ${highlight === c ? 'ring-1 ring-[#c4af64]' : ''}`} style={{ color: CLASS_COLORS[c] ?? '#e2e4ed', background: `${CLASS_COLORS[c] ?? '#2a2d3a'}22` }}>
          {c.slice(0, 3)}
        </span>
      ))}
    </span>
  )
}

// Spec icon (Wowhead art) with the spec name as tooltip.
export function SpecIcon({ cls, spec, size = 20, className = '' }: { cls: string; spec: string; size?: number; className?: string }) {
  const src = specIcon(cls, spec)
  if (!src) return null
  return <img src={src} alt={spec} title={`${spec} ${cls}`} width={size} height={size} loading="lazy" className={`rounded border border-[#2a2d3a] shrink-0 ${className}`} style={{ width: size, height: size }} />
}

/** Pick one of a character's specs. */
export function SpecPills({ label, specs, value, onPick, text = s => s, className = '' }: {
  label: string; specs: string[]; value: string; onPick: (spec: string) => void; text?: (spec: string) => string; className?: string
}) {
  return (
    <div className={`flex flex-col gap-1 ${className}`} role="radiogroup" aria-label={label}><span className="forge-label">{label}</span>
      <div className="flex gap-2 flex-wrap">
        {specs.map(s => (
          <button key={s} type="button" role="radio" aria-checked={s === value} onClick={() => onPick(s)}
            className={`px-3 py-1.5 rounded border text-sm cursor-pointer transition-colors ${s === value ? 'border-[#c4af64] bg-[#c4af64]/10 text-[#c4af64]' : 'border-[#2a2d3a] text-[#9ca3af] hover:text-[#e2e4ed] hover:border-[#3a4060]'}`}>{text(s)}</button>
        ))}
      </div>
    </div>
  )
}

const ROLE_TONE: Record<string, string> = {
  Tank: 'text-sky-300 bg-sky-900/30', Healer: 'text-green-300 bg-green-900/30',
  'Melee DPS': 'text-red-300 bg-red-900/30', 'Ranged DPS': 'text-violet-300 bg-violet-900/30',
}

export function RoleBadge({ role }: { role: string }) {
  if (!role) return null
  return <span className={`text-[10px] uppercase tracking-widest px-1.5 py-0.5 rounded ${ROLE_TONE[role] ?? 'text-[#9ca3af] bg-[#2a2d3a]'}`}>{role}</span>
}

// Character pick in a Select: coloured name, spec icon, class/spec, main pill.
export function CharacterOptionLabel({ c }: { c: ApiCharacter }) {
  return (
    <span className="flex items-center gap-2 min-w-0">
      {c.main_spec && <SpecIcon cls={c.class} spec={c.main_spec} size={18} />}
      <span className="font-medium truncate" style={{ color: CLASS_COLORS[c.class] }}>{c.name}</span>
      <span className="text-xs text-[#9ca3af] truncate">{c.main_spec ? `${c.main_spec} ${c.class}` : c.class}</span>
      {c.is_main && <span className="text-[10px] uppercase tracking-widest px-1.5 py-0.5 rounded text-[#c4af64] bg-[#c4af64]/10 ml-auto">main</span>}
    </span>
  )
}


// A character's name in its class colour; click to inspect it on the armory (new tab).
export function CharacterName({ character }: { character: { name: string; class: string } }) {
  const color = CLASS_COLORS[character.class] ?? '#e2e4ed'
  const url = armoryUrl(character.name)
  if (!url) return <span style={{ color }}>{character.name}</span>
  return <a href={url} target="_blank" rel="noopener noreferrer" title="Open on the armory" onClick={e => e.stopPropagation()} style={{ color }} className="hover:underline">{character.name}</a>
}

export function ArmoryLink({ name }: { name: string }) {
  const url = armoryUrl(name)
  if (!url) return null
  return <a href={url} target="_blank" rel="noopener noreferrer" aria-label={`${name} on the armory`} onClick={e => e.stopPropagation()} className="text-[10px] font-normal uppercase tracking-widest text-[#6b7280] hover:text-[#c4af64]">Armory ↗</a>
}

export function ItemThumb({ item }: { item: Pick<ApiItem, 'image_url' | 'name' | 'tooltip' | 'quality'> }) {
  const src = imageSrc(item as ApiItem)
  return src
    ? <ItemTooltip item={item} className="flex shrink-0"><img src={src} alt="" className="w-8 h-8 rounded object-cover border border-[#2a2d3a] shrink-0" /></ItemTooltip>
    : <span className="w-8 h-8 rounded bg-[#1a1d27] border border-[#2a2d3a] shrink-0" />
}



// The raid's loot by boss, with the reserves the viewer is allowed to see marked on each item.
// SR+ is blind, so for members that is only their own; nothing says how many others reserved.
// Each boss is folded shut until opened; `mine` (a character id) marks the bosses that character reserved from.
export function LootTable({ bosses, reserves, renderActions, mine }: {
  bosses: ApiBoss[]
  reserves: ApiReserve[]
  renderActions?: (r: ApiReserve) => ReactNode
  mine?: string | null
}) {
  const byItem = reserves.reduce<Record<string, ApiReserve[]>>((acc, r) => {
    (acc[r.item.id] ??= []).push(r)
    return acc
  }, {})
  const ordered = bossOrder(bosses).filter(b => b.items.length > 0)
  if (ordered.length === 0) return <p className="text-sm text-[#6b7280]">No loot entered for this raid yet.</p>
  return (
    <>
      {ordered.map(b => {
        const yours = b.items.filter(i => byItem[i.id]?.some(r => r.character.id === mine)).length
        return (
        <details key={b.id} className="forge-card py-3 group">
          <summary className="flex items-baseline gap-3 cursor-pointer list-none text-sm">
            <span className="text-[#6b7280] group-open:rotate-90 transition-transform">&#9656;</span>
            <h4 className="font-semibold text-[#c4af64]">{b.name}</h4>
            <span className="text-xs text-[#6b7280]">{b.items.length} item{b.items.length === 1 ? '' : 's'}</span>
            {yours > 0 && <span className="text-xs text-[#c4af64]">{yours} yours</span>}
          </summary>
          <div className="space-y-2 pt-3">
          {b.items.map(i => {
            const rs = byItem[i.id] ?? []
            return (
              <div key={i.id} className="flex items-start gap-2">
                <ItemThumb item={i} />
                <div className="flex-1 min-w-0 space-y-0.5">
                  <p className="flex items-center gap-2 text-sm text-[#e2e4ed]"><ItemTooltip item={i}>{i.name}</ItemTooltip><ClassBadges classes={i.recommended_classes} />{i.hard_reserved && <HardReserveBadge note={i.hard_reserve_note} />}</p>
                  {i.hard_reserved || rs.length === 0
                    ? null
                    : (
                      <div className="flex flex-wrap gap-x-4 gap-y-1">
                        {rs.map(r => (
                          <span key={r.id} className="flex items-center gap-1.5 text-sm">
                            <CharacterName character={r.character} />
                            <span className="text-xs text-[#c4af64]">+{r.plus}</span>
                            {r.outcome !== 'reserved' && <OutcomeTag outcome={r.outcome} />}
                            {renderActions?.(r)}
                          </span>
                        ))}
                      </div>
                    )}
                </div>
              </div>
            )
          })}
          </div>
        </details>
        )
      })}
    </>
  )
}

// Reserves grouped by item; `renderActions` adds per-row controls (outcome select, remove).
// Reserves by item; with `drops` (raid night) the items sit under their boss,
// each boss folds, and a boss that already has loot recorded starts folded.
export function ReserveGroups({ reserves, renderActions, drops }: {
  reserves: ApiReserve[]
  renderActions?: (r: ApiReserve) => ReactNode
  drops?: ApiDrop[]
}) {
  const by = (key: (r: ApiReserve) => string, rows: ApiReserve[]) => Object.values(rows.reduce<Record<string, ApiReserve[]>>((acc, r) => {
    (acc[key(r)] ??= []).push(r)
    return acc
  }, {}))
  if (reserves.length === 0) return <p className="text-sm text-[#6b7280]">No reserves yet.</p>
  if (!drops) return <ReserveItems groups={by(r => r.item.id, reserves)} renderActions={renderActions} />
  const done = new Set(drops.map(d => d.boss?.id))
  return (
    <>
      {by(r => r.item.bosses[0]?.id ?? '', reserves).map(rows => {
        const boss = rows[0].item.bosses[0]
        return (
          <details key={boss?.id ?? ''} open={!done.has(boss?.id)} className="space-y-3">
            <summary className="cursor-pointer text-sm text-[#e2e4ed] select-none">
              {boss?.name ?? 'Other'} <span className="text-xs text-[#6b7280]">· {rows.length} reserve{rows.length === 1 ? '' : 's'}{done.has(boss?.id) ? ' · done' : ''}</span>
            </summary>
            <ReserveItems groups={by(r => r.item.id, rows)} renderActions={renderActions} />
          </details>
        )
      })}
    </>
  )
}

function ReserveItems({ groups, renderActions }: { groups: ApiReserve[][]; renderActions?: (r: ApiReserve) => ReactNode }) {
  return (
    <>
      {groups.map(group => {
        const item = group[0].item
        return (
          <div key={item.id} className="forge-card py-3 space-y-1">
            <div className="flex items-center gap-2">
              <ItemThumb item={item} />
              <p className="text-sm text-[#e2e4ed] font-medium">
                <ItemTooltip item={item}>{item.name}</ItemTooltip>{item.bosses.length > 0 && <span className="text-xs text-[#6b7280]"> · {bossNames(item)}</span>}
              </p>
              <ClassBadges classes={item.recommended_classes} />
              {item.hard_reserved && <HardReserveBadge />}
            </div>
            {group.map(r => (
              <div key={r.id} className="flex items-center gap-3 text-sm pl-10">
                <CharacterName character={r.character} />
                <span className="text-xs text-[#c4af64]">+{r.plus}</span>
                {renderActions ? renderActions(r) : <OutcomeTag outcome={r.outcome} />}
              </div>
            ))}
          </div>
        )
      })}
    </>
  )
}

// How a drop was awarded: SR win with the winner's +X, free roll, or nobody.
export function DropKind({ drop }: { drop: ApiDrop }) {
  if (!drop.character) return <span className="text-xs text-[#6b7280]">Disenchanted</span>
  if (drop.character.pug) return <span className="text-xs text-sky-300">PUG</span>
  if (drop.sr) return <span className="text-xs text-green-400">SR +{drop.plus}</span>
  if (drop.item.hard_reserved) return <span className="text-xs text-[#c4af64]">Guild hard reserve</span>
  return <span className="text-xs text-[#9ca3af]">Free roll</span>
}

// One recorded drop: item, who got it, how.
export function DropRow({ drop, children }: { drop: ApiDrop; children?: ReactNode }) {
  return (
    <div className="flex items-center gap-3 text-sm">
      <ItemThumb item={drop.item} />
      <span className="text-[#e2e4ed]"><ItemTooltip item={drop.item}>{drop.item.name}</ItemTooltip>{drop.boss && <span className="text-xs text-[#6b7280]"> · {drop.boss.name}</span>}</span>
      <span className="text-[#4b5563]">→</span>
      {drop.character
        ? <span style={{ color: CLASS_COLORS[drop.character.class] ?? '#e2e4ed' }}>{drop.character.name}</span>
        : <span className="text-[#6b7280]">nobody</span>}
      <DropKind drop={drop} />
      {children}
    </div>
  )
}

// Option row for an item picker: thumb, name, recommended classes (viewer's class outlined).
export function ItemOptionLabel({ option, myClass }: { option: ItemOption; myClass?: string }) {
  return (
    <ItemTooltip item={option} className="flex items-center gap-2">
      <ItemThumb item={{ image_url: option.image_url, name: option.label }} />
      <span>{option.label}</span>
      {option.bossNames?.length > 0 && <span className="text-xs text-[#6b7280]">{option.bossNames.join(', ')}</span>}
      <ClassBadges classes={option.classes ?? []} highlight={myClass} />
      {option.hardReserved && <HardReserveBadge />}
    </ItemTooltip>
  )
}
