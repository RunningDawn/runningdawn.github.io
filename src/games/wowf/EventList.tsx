import { Link } from 'react-router'
import type { ApiEvent } from './api'
import { fmtDuration, formatWhen } from './eventTime'
import { CancelledBadge, KindBadge, StyleBadge } from './eventUi'
import { BUCKETS, BUCKET_LABELS, eventComposition, eventStyle } from './roster'

// Upcoming / past split used by both the member Loot page and the leadership Events page.
// `collapsePast` tucks past events into a closed dropdown.
export function EventList({ events, linkBase, emptyText, collapsePast = false }: { events: ApiEvent[]; linkBase: string; emptyText: string; collapsePast?: boolean }) {
  const cutoff = Date.now() - 6 * 3600_000
  // Over once leadership presses Finish, else six hours after the start.
  const over = (e: ApiEvent) => e.finished || Date.parse(e.starts_at) < cutoff
  const upcoming = events.filter(e => !over(e)).reverse()
  const past = events.filter(over)

  const row = (e: ApiEvent) => {
    const wanted = eventComposition(e.data)
    const s = e.signups
    return (
      <Link key={e.id} to={`${linkBase}/${e.id}`} aria-label={e.name} className="forge-card flex items-center gap-4 py-3 hover:border-[#3a4060] transition-colors">
        <div className="w-36 shrink-0 text-xs text-[#9ca3af]">{formatWhen(e.starts_at)}<span className="block text-[#6b7280]">{fmtDuration(e.duration_minutes)}</span></div>
        <KindBadge kind={e.kind} />
        <StyleBadge style={eventStyle(e.data)} />
        <div className="flex-1 min-w-0">
          <p className="text-sm text-[#e2e4ed] truncate">{e.name}</p>
          <p className="text-xs text-[#6b7280]">{e.ruleset}{e.raid && <> &middot; {e.raid.name}</>}</p>
          {e.notes && <p className="text-xs text-[#6b7280] italic truncate" title={e.notes}>{e.notes}</p>}
        </div>
        {s && (
          <div className="text-xs text-right shrink-0">
            <p className="text-[#e2e4ed]">{s.total} signed{!!s.accepted && <span className="text-green-400"> &middot; {s.accepted} accepted</span>}{!!s.waitlist && <span className="text-amber-400"> &middot; {s.waitlist} waitlisted</span>}</p>
            <p className="flex gap-2 justify-end">
              {BUCKETS.map(b => (
                <span key={b} className={!wanted ? 'text-[#9ca3af]' : s[b] >= wanted[b] ? 'text-green-400' : 'text-amber-400'}>{BUCKET_LABELS[b]} {wanted ? `${s[b]}/${wanted[b]}` : s[b]}</span>
              ))}
              {s.none > 0 && <span className="text-[#6b7280]">No role {s.none}</span>}
            </p>
          </div>
        )}
        {e.kind === 'raid' && (
          <span className="text-xs text-[#6b7280] text-right shrink-0">{e.reserve_limit} SR each{e.reserve_count !== undefined && <span className="block">{e.reserve_count} reserved</span>}</span>
        )}
        {e.locked && <span className="text-[10px] uppercase tracking-widest text-red-400">locked</span>}
        {e.cancelled && <CancelledBadge />}
      </Link>
    )
  }

  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <h2 className="forge-label">Upcoming</h2>
        {upcoming.length === 0 && <p className="text-sm text-[#6b7280]">{emptyText}</p>}
        {upcoming.map(row)}
      </section>
      {past.length > 0 && (collapsePast
        ? (
          <details>
            <summary className="forge-label cursor-pointer select-none">Past events ({past.length})</summary>
            <div className="space-y-2 mt-2">{past.map(row)}</div>
          </details>
        )
        : (
          <section className="space-y-2">
            <h2 className="forge-label">Past</h2>
            {past.map(row)}
          </section>
        ))}
    </div>
  )
}
