import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { ConfirmButton } from '../../components/ConfirmButton'
import { ConfirmDialogButton } from '../../components/ConfirmDialog'
import { Select, type SelectOption } from '../../components/Select'
import {
  bossOrder, createAdjustment, createReserve, deleteAdjustment, deleteEvent, deleteReserve, getEvent, getGuildRoster, itemGroups, listRaids, putAttendance,
  removeAttendance, setReserveOutcome, updateEvent,
  type ApiEventDetail, type ApiRaid, type EventBody, type ItemOption, type ReserveCharacter,
} from './api'
import { useWowfAccess } from './access'
import { STORAGE_KEYS } from '../../config/storageKeys'
import { CollapseHeading } from './Collapse'
import { useCollapse } from './useCollapse'
import { DropRecorder } from './DropRecorder'
import { EventForm } from './EventForm'
import { fmtDuration, formatWhen } from './eventTime'
import { CancelledBadge, CharacterName, CompositionLine, ItemOptionLabel, KindBadge, ReserveGroups, SpecIcon, Spinner, StyleBadge } from './eventUi'
import { ATTENDANCE_STATUSES, MAX_LEVEL, RESERVE_OUTCOMES, ROLES, eventStyle } from './roster'

const opt = (v: string): SelectOption => ({ value: v, label: v })
const OUTCOME_OPTS = RESERVE_OUTCOMES.map(opt)
const STATUS_OPTS = ATTENDANCE_STATUSES.map(opt)

function bodyOf(e: ApiEventDetail): EventBody {
  return {
    kind: e.kind, name: e.name, starts_at: e.starts_at, duration_minutes: e.duration_minutes, ruleset: e.ruleset, raid_id: e.raid_id,
    reserve_limit: e.reserve_limit, notes: e.notes, locked: e.locked, cancelled: e.cancelled, data: e.data,
  }
}

// Leadership places a reserve for anyone on the event (a late sign-up, a fixed duplicate).
// The server checks the limit and repeats.
function AddReserve({ event, raid, run }: { event: ApiEventDetail; raid: ApiRaid | null; run: (action: () => Promise<{ status: string; message?: string }>, what: string) => void }) {
  const [charId, setCharId] = useState<string | null>(null)
  const [itemId, setItemId] = useState<string | null>(null)
  const groups = useMemo(() => itemGroups(raid?.bosses ?? []), [raid])
  const items = useMemo(() => groups.flatMap(g => g.options), [groups])
  const people = event.attendance.filter(a => a.status !== 'withdrawn')
  const chars = people.map(a => ({ value: a.character.id, label: a.character.name }))
  const cls = people.find(a => a.character.id === charId)?.character.class
  return (
    <div className="grid grid-cols-1 sm:grid-cols-[1fr_1fr_auto] gap-3 items-end">
      <label className="flex flex-col gap-1 min-w-0"><span className="forge-label">Add a reserve for</span>
        <Select aria-label="Reserve for" options={chars} placeholder="Character" isSearchable value={chars.find(o => o.value === charId) ?? null} onChange={o => setCharId(o?.value ?? null)} />
      </label>
      <label className="flex flex-col gap-1 min-w-0"><span className="forge-label">Item</span>
        <Select<false> aria-label="Reserve item" options={groups as unknown as SelectOption[]} placeholder="Item" isSearchable
          isOptionDisabled={o => (o as ItemOption).hardReserved}
          value={items.find(o => o.value === itemId) ?? null} onChange={o => setItemId(o?.value ?? null)}
          formatOptionLabel={o => <ItemOptionLabel option={o as ItemOption} myClass={cls} />} />
      </label>
      <button type="button" disabled={!charId || !itemId} className="forge-btn-active cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
        onClick={() => { run(() => createReserve(event.id, charId!, itemId!), 'Reserving'); setItemId(null) }}>
        Reserve
      </button>
    </div>
  )
}

// Manual corrections to a character's SR+ bonus on one of this event's reserves.
function Adjustments({ event, reload }: { event: ApiEventDetail; reload: () => Promise<void> }) {
  const [open, toggle] = useCollapse(STORAGE_KEYS.wowfEventCorrectionsCollapsed)
  const [reserveId, setReserveId] = useState<string | null>(null)
  const [amount, setAmount] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState<string | null>(null)
  const opts = useMemo<SelectOption[]>(() => event.reserves.map(r => ({ value: r.id, label: `${r.character.name} - ${r.item.name}` })), [event.reserves])
  const amt = Math.trunc(Number(amount))
  const valid = !!reserveId && Number.isFinite(amt) && amt !== 0 && Math.abs(amt) <= 100 && reason.trim().length > 0

  async function add() {
    const r = event.reserves.find(x => x.id === reserveId)
    if (!r) return
    setError(null)
    const res = await createAdjustment(event.id, { character_id: r.character.id, item_id: r.item.id, amount: amt, reason: reason.trim() })
    if (res.status !== 'ok') { setError(res.message); return }
    setReserveId(null); setAmount(''); setReason('')
    await reload()
  }

  async function remove(id: string) {
    setError(null)
    const res = await deleteAdjustment(id)
    if (res.status !== 'ok') setError(res.message)
    await reload()
  }

  return (
    <section className="space-y-3">
      <CollapseHeading open={open} onToggle={toggle}>Bonus corrections{event.adjustments?.length ? ` (${event.adjustments.length})` : ''}</CollapseHeading>
      <div hidden={!open} className={`forge-card space-y-3 ${open ? '' : 'hidden'}`}>
        <p className="text-xs text-[#6b7280]">Add or subtract SR+ bonus for a character's reserve. It carries into later raids while the reserve streak holds.</p>
        <div className="grid grid-cols-1 md:grid-cols-[2fr_6rem_2fr_auto] gap-3 items-end">
          <label className="flex flex-col gap-1"><span className="forge-label">Reserve</span>
            <Select aria-label="Corrected reserve" options={opts} placeholder={opts.length ? 'Reserve' : 'No reserves'} isSearchable value={opts.find(o => o.value === reserveId) ?? null} onChange={o => setReserveId(o?.value ?? null)} />
          </label>
          <label className="flex flex-col gap-1"><span className="forge-label">Amount</span>
            <input type="number" aria-label="Correction amount" placeholder="+10" value={amount} onChange={e => setAmount(e.target.value)} className="forge-input" />
          </label>
          <label className="flex flex-col gap-1"><span className="forge-label">Reason</span>
            <input type="text" aria-label="Correction reason" maxLength={500} value={reason} onChange={e => setReason(e.target.value)} className="forge-input" />
          </label>
          <button type="button" onClick={add} disabled={!valid} className="forge-btn-active cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">Add correction</button>
        </div>
        {error && <p className="text-sm text-red-400">{error}</p>}
        {(event.adjustments ?? []).map(a => (
          <div key={a.id} className="flex items-center gap-3 text-sm border-t border-[#2a2d3a] pt-2">
            <CharacterName character={a.character} />
            <span className="text-[#9ca3af]">{a.item.name}</span>
            <span className={`text-xs ${a.amount > 0 ? 'text-green-400' : 'text-red-400'}`}>{a.amount > 0 ? '+' : ''}{a.amount}</span>
            <span className="text-xs text-[#6b7280] truncate">{a.reason}</span>
            <ConfirmButton label="Remove" ariaLabel={`Remove correction ${a.character.name} ${a.item.name}`} confirmPrompt="Remove?" onConfirm={() => remove(a.id)} className="ml-auto text-xs text-[#4b5563] hover:text-red-400" />
          </div>
        ))}
      </div>
    </section>
  )
}

// Leadership view of one event: edit, add people, lock reserves, run attendance.
function Manage({ eventId }: { eventId: string }) {
  const navigate = useNavigate()
  const [event, setEvent] = useState<ApiEventDetail | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [editing, setEditing] = useState(false)
  // Roster folded away on raid night to keep loot near the top.
  const [showPeople, togglePeople] = useCollapse(STORAGE_KEYS.wowfEventPeopleCollapsed)
  const [guild, setGuild] = useState<(ReserveCharacter & { ruleset: string; spec: string | null; level: number; main: boolean; owner: string | null })[]>([])
  const [marks, setMarks] = useState<Record<string, string>>({})
  const [raid, setRaid] = useState<ApiRaid | null>(null)
  // The one note being edited: character id + draft text.
  const [noting, setNoting] = useState<{ id: string; text: string } | null>(null)

  const reload = useCallback(async () => {
    const res = await getEvent(eventId)
    if (res.status !== 'ok') { setError(res.message); return }
    setEvent(res.payload)
    // marks = unsaved edits only; keep those that still differ from the server.
    setMarks(prev => Object.fromEntries(res.payload.attendance
      .filter(a => prev[a.character.id] !== undefined && prev[a.character.id] !== a.status)
      .map(a => [a.character.id, prev[a.character.id]])))
  }, [eventId])

  useEffect(() => { reload() }, [reload])
  useEffect(() => {
    if (!event?.raid_id) return
    listRaids().then(res => {
      if (res.status === 'ok') setRaid(res.payload.find(r => r.id === event.raid_id) ?? null)
    })
  }, [event?.raid_id])
  useEffect(() => {
    getGuildRoster().then(res => {
      if (res.status !== 'ok') return
      setGuild(res.payload.flatMap(m => m.characters.filter(c => !c.archived).map(c => ({
        id: c.id, name: `${c.name} (${m.nickname ?? m.username})`, class: c.class, user_id: c.user_id, ruleset: c.ruleset,
        spec: c.main_spec, level: c.level, main: c.is_main, owner: c.user_id ? m.nickname ?? m.username : 'Pickup',
      }))))
    })
  }, [])

  async function run(action: () => Promise<{ status: string; message?: string }>, what: string) {
    setError(null)
    setNotice(null)
    const res = await action()
    if (res.status !== 'ok') setError(`${what} failed: ${res.message}`)
    await reload()
  }

  // One character per member, on the event's realm (the server enforces both).
  const addOpts = useMemo<SelectOption[]>(() => {
    const here = event?.attendance ?? []
    const chars = new Set(here.map(a => a.character.id))
    const members = new Set(here.filter(a => a.status !== 'withdrawn').map(a => a.character.user_id))
    return guild.filter(c => !chars.has(c.id) && !(c.user_id && members.has(c.user_id)) && c.ruleset === event?.ruleset).map(c => ({ value: c.id, label: c.name }))
  }, [guild, event])
  const bosses = useMemo(() => bossOrder(raid?.bosses ?? []).filter(b => b.items.length > 0), [raid])

  if (error && !event) return <p className="text-sm text-red-400">{error}</p>
  if (!event) return <Spinner />

  const dirty = event.attendance.some(a => (marks[a.character.id] ?? a.status) !== a.status)
  // People by role; withdrawn, denied and absent sit apart so the role counts match who is coming.
  const out = (status: string) => ['withdrawn', 'denied', 'absent'].includes(status)
  // Sign-up order (first come, first served): earliest first, numbered across everyone coming.
  const bySignup = [...event.attendance].sort((a, b) => (a.signed_at ?? '').localeCompare(b.signed_at ?? ''))
  const coming = bySignup.filter(a => !out(a.status) && a.status !== 'waitlist')
  // Waiting for a spot (their role, class or spec was full); numbered on their own.
  const waitlist = bySignup.filter(a => a.status === 'waitlist')
  // Signed up but not yet accepted by leadership.
  const pending = coming.filter(a => a.status === 'signed')
  // Outside the guild: a guest account, or a pickup leadership added. Guild members go first.
  const outside = (a: (typeof coming)[number]) => !!a.character.guest || a.character.user_id === null
  const membersFirst = (list: typeof coming) => [...list].sort((a, b) => Number(outside(a)) - Number(outside(b)))
  const pendingMembers = pending.filter(a => !outside(a))
  const place = new Map([...coming, ...waitlist].map((a, i) => [a.character.id, i < coming.length ? i + 1 : i - coming.length + 1]))
  const groups = [
    ...ROLES.map(r => ({ label: r, people: membersFirst(coming.filter(a => a.character.role === r)) })),
    { label: 'No role', people: membersFirst(coming.filter(a => !ROLES.includes(a.character.role ?? ''))) },
    { label: 'Waitlist', people: waitlist },
    { label: 'Not coming', people: event.attendance.filter(a => out(a.status)) },
  ].filter(g => g.people.length > 0)
  const info = new Map(guild.map(c => [c.id, c]))
  const srOf = (id: string) => event.reserves.filter(r => r.character.id === id)

  function addPerson(characterId: string) {
    run(() => putAttendance(event!.id, [{ character_id: characterId, status: 'accepted' }]), 'Adding the person')
  }

  // Sends the saved status back unchanged, so unsaved attendance marks stay unsaved.
  function saveNote(characterId: string, status: string) {
    const note = noting!.text.trim() || null
    setNoting(null)
    run(() => putAttendance(event!.id, [{ character_id: characterId, status, note }]), 'Saving the note')
  }

  function saveAttendance() {
    const entries = event!.attendance
      .filter(a => (marks[a.character.id] ?? a.status) !== a.status)
      .map(a => ({ character_id: a.character.id, status: marks[a.character.id] }))
    run(async () => {
      const res = await putAttendance(event!.id, entries)
      if (res.status === 'ok') {
        setMarks({})
        setNotice(`Attendance saved for ${res.payload.applied} characters.`)
      }
      return res
    }, 'Saving attendance')
  }

  return (
    <div className="space-y-6">
      <Link to="/wow-forever/events" className="text-xs text-[#6b7280] hover:text-[#c4af64]">← All events</Link>
      <div className="forge-card space-y-2">
        <div className="flex items-center gap-3 flex-wrap">
          <KindBadge kind={event.kind} />
          <StyleBadge style={eventStyle(event.data)} />
          <h2 className="text-lg font-semibold text-[#e2e4ed]">{event.name}</h2>
          {event.locked && <span className="text-[10px] uppercase tracking-widest text-red-400">locked</span>}
          {event.finished && <span className="text-[10px] uppercase tracking-widest text-[#6b7280]">finished</span>}
          {event.cancelled && <CancelledBadge />}
          <CompositionLine data={event.data} attendance={event.attendance} />
          <span className="ml-auto flex items-center gap-3 text-xs">
            {/* The raid starts when leadership says so (it may run late): reserves freeze and sign-ups close. */}
            {event.kind === 'raid' && !event.cancelled && (
              <button type="button" title={event.started ? 'Reserves open up again; sign-ups stay as they are' : 'Freezes reserves and closes sign-ups. Reopen sign-ups to let a late pug in.'}
                onClick={() => run(() => updateEvent(event.id, { ...bodyOf(event), started: !event.started }), event.started ? 'Undoing the start' : 'Starting the raid')}
                className={`cursor-pointer ${event.started ? 'text-[#9ca3af] hover:text-[#c4af64]' : 'text-[#c4af64] hover:text-[#e2e4ed] font-semibold'}`}>
                {event.started ? 'Undo start' : 'Start raid'}
              </button>
            )}
            {/* Over: the sign-up posts come off Discord. A raid is started first; other events have no start. */}
            {!event.cancelled && !event.finished && (event.started || event.kind !== 'raid') && (
              <ConfirmDialogButton label="Finish" title="Finish event" confirmLabel="Finish" cancelLabel="Not yet" className="text-[#c4af64] hover:text-[#e2e4ed] font-semibold cursor-pointer"
                message={<>Finish <b className="text-[#e2e4ed]">{event.name}</b>? Its sign-up posts are removed from Discord. Sign-ups, attendance and loot stay here, and you can undo this.</>}
                onConfirm={() => run(() => updateEvent(event.id, { ...bodyOf(event), finished: true }), 'Finishing the event')} />
            )}
            {event.finished && (
              <ConfirmDialogButton label="Undo finish" title="Undo finish" confirmLabel="Put them back" cancelLabel="Leave it finished" className="text-[#9ca3af] hover:text-[#c4af64] cursor-pointer"
                message={<>Reopen <b className="text-[#e2e4ed]">{event.name}</b>? Its sign-up posts go back up on Discord, as new messages at the bottom of each channel.</>}
                onConfirm={() => run(() => updateEvent(event.id, { ...bodyOf(event), finished: false }), 'Undoing the finish')} />
            )}
            {/* Nothing closes sign-ups by itself, not even the start time: this does, and reopens them. */}
              <button type="button" title="Closing also locks everyone's reserves" onClick={() => run(() => updateEvent(event.id, { ...bodyOf(event), locked: !event.locked }), event.locked ? 'Reopening sign-ups' : 'Closing sign-ups')} className="text-[#9ca3af] hover:text-[#c4af64] cursor-pointer">
                {event.locked ? 'Reopen sign-ups' : 'Close sign-ups'}
              </button>
            <button type="button" onClick={() => run(() => updateEvent(event.id, { ...bodyOf(event), cancelled: !event.cancelled }), event.cancelled ? 'Uncancelling' : 'Cancelling')} className="text-[#9ca3af] hover:text-[#c4af64] cursor-pointer">
              {event.cancelled ? 'Uncancel' : 'Cancel event'}
            </button>
            <button type="button" onClick={() => setEditing(true)} className="text-[#9ca3af] hover:text-[#c4af64] cursor-pointer">Edit</button>
            {event.drops.length === 0 && (
              <ConfirmDialogButton label="Delete" title="Delete event" message={<>Delete <b className="text-[#e2e4ed]">{event.name}</b> with its reserves and attendance? This can't be undone.</>} className="text-xs text-[#6b7280] hover:text-red-400 cursor-pointer"
                onConfirm={async () => {
                  const res = await deleteEvent(event.id)
                  if (res.status === 'ok') navigate('/wow-forever/events')
                  else setError(`Deleting failed: ${res.message}`)
                }} />
            )}
          </span>
        </div>
        <p className="text-sm text-[#9ca3af]">
          {formatWhen(event.starts_at)} ({fmtDuration(event.duration_minutes)}) · {event.ruleset}{event.raid && <> · {event.raid.name}</>}{event.kind === 'raid' && <> · {event.reserve_limit} reserve{event.reserve_limit === 1 ? '' : 's'} per character</>}
        </p>
        {event.notes && <p className="text-sm text-[#6b7280] whitespace-pre-wrap">{event.notes}</p>}
      </div>

      {error && <p className="text-sm text-red-400">{error}</p>}
      {notice && <p className="text-sm text-[#c4af64]">{notice}</p>}

      <section className="space-y-3">
        <div className="flex items-center gap-3 flex-wrap">
          <CollapseHeading open={showPeople} onToggle={togglePeople}>People{event.attendance.length > 0 && ` (${coming.length} coming${pending.length ? `, ${pending.length} to accept` : ''}${waitlist.length ? `, ${waitlist.length} waitlisted` : ''})`}</CollapseHeading>
          {pendingMembers.length > 1 && (
            <button type="button" className="forge-btn cursor-pointer text-xs ml-auto" title={pendingMembers.length < pending.length ? 'Guests are accepted one by one' : undefined}
              onClick={() => run(() => putAttendance(event.id, pendingMembers.map(a => ({ character_id: a.character.id, status: 'accepted' }))), 'Accepting')}>Accept all {pendingMembers.length}{pendingMembers.length < pending.length ? ' guild members' : ''}</button>
          )}
          <div className={`w-64 ${pendingMembers.length > 1 ? '' : 'ml-auto'}`}>
            <Select aria-label="Add person" placeholder="Add person…" options={addOpts} value={null} isSearchable onChange={o => { if (o) addPerson(o.value) }} />
          </div>
        </div>
        <div hidden={!showPeople} className={`forge-card space-y-2 ${showPeople ? '' : 'hidden'}`}>
          {event.attendance.length === 0 && <p className="text-sm text-[#6b7280]">Nobody added yet. Add people, then mark attendance after the event.</p>}
          {groups.map(g => (
            <div key={g.label} role="group" aria-label={g.label} className="space-y-2">
              <p className="forge-label border-b border-[#2a2d3a] pb-1">{g.label} ({g.people.length})</p>
              {g.people.map(a => {
                const c = info.get(a.character.id)
                const srs = srOf(a.character.id)
                const sr = srs.length
                // The spec they come as, and the other one leadership can move them to.
                const cameAs = a.character.spec ?? c?.spec
                const otherSpec = (a.character.specs ?? []).find(s => s !== a.character.spec)
                return (
                  <div key={a.character.id} className={out(a.status) ? 'opacity-60' : ''}>
                  <div className="flex items-center gap-3 text-sm">
                    <span className="w-6 shrink-0 text-xs text-[#6b7280] text-right" title="Sign-up order">{place.has(a.character.id) ? `#${place.get(a.character.id)}` : ''}</span>
                    <span className="w-5 shrink-0">{cameAs && <SpecIcon cls={a.character.class} spec={cameAs} />}</span>
                    <span className="flex-1 min-w-0 truncate">
                      <CharacterName character={a.character} />
                      {outside(a) && <span className="ml-2 text-[10px] uppercase tracking-widest px-1 rounded text-amber-300 bg-amber-900/30" title={a.character.guest ? 'Guest: signed up with their own account, not in the guild' : 'Pickup: added by leadership, no account'}>PUG</span>}
                      {outside(a) && a.character.guild && <span className="ml-1.5 text-xs text-[#6b7280]" title="Self-reported; not checked">&lt;{a.character.guild}&gt;</span>}
                      <span className="ml-2 text-xs text-[#9ca3af]">{cameAs ? `${cameAs} ` : ''}{a.character.class}</span>
                      {otherSpec && (
                        <button type="button" aria-label={`Switch ${a.character.name} to ${otherSpec}`} title="Change the spec they come as. Open reserves follow that spec's presets when it has any for this raid."
                          onClick={() => run(() => putAttendance(event.id, [{ character_id: a.character.id, status: a.status, spec: otherSpec }]), 'Changing the spec')}
                          className="ml-2 text-xs text-[#6b7280] hover:text-[#c4af64] cursor-pointer">⇄ {otherSpec}</button>
                      )}
                      {c && <span className={`ml-2 text-xs ${c.level < MAX_LEVEL ? 'text-amber-400' : 'text-[#6b7280]'}`}>Lv {c.level}</span>}
                      {c && !c.main && c.user_id && <span className="ml-2 text-[10px] uppercase tracking-widest text-[#9ca3af]">alt</span>}
                      {c?.owner && <span className="ml-2 text-xs text-[#6b7280]">{c.owner}</span>}
                    </span>
                    {event.kind === 'raid' && (
                      <span className={`text-xs shrink-0 ${sr === 0 ? 'text-amber-400' : 'text-[#c4af64]'}`} title={sr ? srs.map(r => r.item.name).join(', ') : 'No soft reserves yet'}>{sr}/{event.reserve_limit} SR</span>
                    )}
                    {a.status === 'accepted' && <span className="text-[10px] uppercase tracking-widest text-green-400 shrink-0">accepted</span>}
                    {a.status === 'signed' && (
                      <button type="button" aria-label={`Accept ${a.character.name}`} className="forge-btn-active cursor-pointer text-xs shrink-0"
                        onClick={() => run(() => putAttendance(event.id, [{ character_id: a.character.id, status: 'accepted' }]), 'Accepting')}>Accept</button>
                    )}
                    {a.status === 'waitlist' && (
                      <button type="button" aria-label={`Pull in ${a.character.name}`} title="Accept them into a spot; their preset reserves are copied in" className="forge-btn-active cursor-pointer text-xs shrink-0"
                        onClick={() => run(() => putAttendance(event.id, [{ character_id: a.character.id, status: 'accepted' }]), 'Pulling them in')}>Pull in</button>
                    )}
                    <div className="w-32">
                      <Select aria-label={`Attendance ${a.character.name}`} options={STATUS_OPTS} value={opt(marks[a.character.id] ?? a.status)} onChange={o => o && setMarks(m => ({ ...m, [a.character.id]: o.value }))} />
                    </div>
                    <ConfirmButton label="Remove" ariaLabel={`Remove ${a.character.name} from event`} confirmPrompt="Remove?" onConfirm={() => run(() => removeAttendance(event.id, a.character.id), 'Removing the person')} className="text-xs text-[#4b5563] hover:text-red-400" />
                  </div>
                  {a.signed_at && (
                    <p className="pl-[3.75rem] text-xs text-[#6b7280]">
                      {a.self_signed ? 'Signed up' : 'Added by leadership'} {formatWhen(a.signed_at)}
                    </p>
                  )}
                  {noting?.id === a.character.id
                    ? (
                      <form className="flex items-center gap-2 pl-[3.75rem] mt-1" onSubmit={e => { e.preventDefault(); saveNote(a.character.id, a.status) }}>
                        <input type="text" aria-label={`Note for ${a.character.name}`} maxLength={500} autoFocus value={noting.text}
                          onChange={e => setNoting({ id: a.character.id, text: e.target.value })} onKeyDown={e => { if (e.key === 'Escape') setNoting(null) }} className="forge-input flex-1 text-xs" />
                        <button type="submit" className="forge-btn-active cursor-pointer text-xs">Save note</button>
                        <button type="button" onClick={() => setNoting(null)} className="text-xs text-[#6b7280] hover:text-[#e2e4ed] cursor-pointer">Cancel</button>
                      </form>
                    )
                    : (
                      <button type="button" aria-label={`Edit note for ${a.character.name}`} onClick={() => setNoting({ id: a.character.id, text: a.note ?? '' })}
                        className="block text-left pl-[3.75rem] text-xs cursor-pointer whitespace-pre-wrap break-words text-[#9ca3af] hover:text-[#c4af64]">
                        {a.note ? <span className="italic">{a.note}</span> : <span className="text-[#4b5563]">+ note</span>}
                      </button>
                    )}
                  </div>
                )
              })}
            </div>
          ))}
          {event.attendance.length > 0 && (
            <button type="button" onClick={saveAttendance} disabled={!dirty} className="forge-btn-active cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">Save attendance</button>
          )}
        </div>
      </section>

      {event.kind === 'raid' && (
        <section className="space-y-3">
          <h3 className="forge-label">Loot drops</h3>
          <DropRecorder event={event} bosses={bosses} run={run} />
        </section>
      )}

      {event.kind === 'raid' && (
        <section className="space-y-3">
          <div className="flex items-center gap-3">
            <h3 className="forge-label">Reserves</h3>
            <Link to={`/wow-forever/loot/${event.id}`} className="ml-auto text-xs text-[#6b7280] hover:text-[#c4af64]">Loot by boss →</Link>
            <Link to={`/wow-forever/sr-admin?event=${event.id}`} className="text-xs text-[#6b7280] hover:text-[#c4af64]">Open in SR+ Admin →</Link>
          </div>
          <ReserveGroups reserves={event.reserves} drops={event.drops} renderActions={r => (
            <>
              <div className="w-32"><Select aria-label={`Outcome for ${r.character.name}`} options={OUTCOME_OPTS} value={opt(r.outcome)} onChange={o => o && run(() => setReserveOutcome(r.id, o.value), 'Setting the outcome')} /></div>
              <ConfirmButton label="Remove" ariaLabel={`Remove reserve ${r.character.name} ${r.item.name}`} confirmPrompt="Remove?" onConfirm={() => run(() => deleteReserve(r.id), 'Removing the reserve')} className="ml-auto text-xs text-[#4b5563] hover:text-red-400" />
            </>
          )} />
          {event.raid_id && event.reserve_limit > 0 && <AddReserve event={event} raid={raid} run={run} />}
        </section>
      )}

      {event.kind === 'raid' && <Adjustments event={event} reload={reload} />}

      {editing && (
        <EventForm initial={bodyOf(event)} onClose={() => setEditing(false)}
          onSave={async body => {
            const res = await updateEvent(event.id, body)
            if (res.status !== 'ok') return res.message
            setEditing(false)
            await reload()
            return null
          }} />
      )}
    </div>
  )
}

export function EventManage() {
  const { eventId = '' } = useParams()
  const { leadership } = useWowfAccess()
  return (
    <div className="max-w-3xl space-y-6">
        {leadership ? <Manage eventId={eventId} /> : <p className="text-sm text-red-400">This page is for WoW guild leadership.</p>}
    </div>
  )
}
