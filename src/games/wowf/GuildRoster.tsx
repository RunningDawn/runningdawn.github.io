import { useCallback, useEffect, useMemo, useState } from 'react'
import { ConfirmDialogButton } from '../../components/ConfirmDialog'
import { DataTable, type Column } from '../../components/DataTable'
import { Modal } from '../../components/Modal'
import { Select, type SelectOption } from '../../components/Select'
import { STORAGE_KEYS } from '../../config/storageKeys'
import {
  assignCharacter, createPickup, getArmorySync, getGuildRoster, getPresets, guildCreateCharacter, guildDeleteCharacter, guildRestorePickup,
  guildUpdateCharacter, startArmorySync, type ApiItem, type ArmorySync, type GuildRosterEntry,
} from './api'
import { useWowfAccess } from './access'
import { CharacterForm } from './CharacterForm'
import { ProfessionSelect } from './ProfessionSelect'
import { ArmoryLink, ItemThumb, RoleBadge, SpecIcon } from './eventUi'
import { ItemTooltip } from './ItemTooltip'
import {
  CLASSES, CLASS_COLORS, FACTIONS, MAX_LEVEL, ROLES, RULESETS, fromApi, newCharacter, timeAgo, toApi,
  type WowfCharacter,
} from './roster'

// ownerId null = pickup player (no account yet).
interface Row extends WowfCharacter {
  owner: string
  ownerId: string | null
  discord: string
  nickname: string | null
  hasRole: boolean
  isMember: boolean
}

const ALL = ''

function Filter({ label, all, value, options, onChange }: {
  label: string; all: string; value: string; options: readonly string[]; onChange: (v: string) => void
}) {
  const opts: SelectOption[] = [
    { value: ALL, label: all },
    ...options.map(o => ({ value: o, label: o })),
  ]
  return (
    <div className="w-40">
      <Select aria-label={label} options={opts} value={opts.find(o => o.value === value) ?? opts[0]} onChange={o => onChange(o?.value ?? ALL)} />
    </div>
  )
}

function memberLabel(e: GuildRosterEntry) {
  return e.nickname ? `${e.nickname} (${e.username})` : e.username
}

function flatten(entries: GuildRosterEntry[]): Row[] {
  return entries.flatMap(entry =>
    entry.characters.map(c => ({
      ...fromApi(c),
      owner: entry.username,
      ownerId: entry.user_id,
      discord: entry.discord_username ?? '',
      nickname: entry.nickname,
      hasRole: entry.has_role,
      isMember: entry.is_member,
    })))
}

// A character's default reserves (what sign-up fills in), read-only: one list per spec, by raid, in priority order.
function Reserves({ row, onClose }: { row: Row; onClose: () => void }) {
  const [lists, setLists] = useState<{ spec: string; items: ApiItem[] }[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  useEffect(() => {
    const specs = [row.mainSpec, row.secondSpec].filter(Boolean)
    Promise.all((specs.length ? specs : ['']).map((spec, i) => getPresets(row.id, i ? spec : undefined))).then(all => {
      const bad = all.find(r => r.status !== 'ok')
      if (bad) setError(bad.message)
      else setLists(all.map((r, i) => ({ spec: specs[i] ?? '', items: r.status === 'ok' ? r.payload : [] })))
    })
  }, [row])
  return (
    <Modal open onClose={onClose} title={`Default reserves: ${row.name}`} maxWidth={row.secondSpec ? 'max-w-3xl' : 'max-w-md'}>
      <div className={`px-5 py-4 grid grid-cols-1 gap-6 ${row.secondSpec ? 'md:grid-cols-2' : ''}`}>
        {error && <p className="text-sm text-red-400">{error}</p>}
        {!lists && !error && <p className="text-sm text-[#6b7280]">Loading</p>}
        {lists?.map((l, n) => {
          const raids = [...new Set(l.items.flatMap(i => i.bosses.map(b => b.raid.name)))]
          return (
            <section key={l.spec} className="space-y-3 min-w-0">
              {l.spec && (
                <h3 className="flex items-center gap-2 text-sm font-semibold text-[#e2e4ed] border-b border-[#2a2d3a] pb-2">
                  <SpecIcon cls={row.class} spec={l.spec} size={22} />{l.spec}
                  <span className="ml-auto text-[10px] uppercase tracking-widest text-[#6b7280]">{n ? 'Off spec' : 'Main spec'}</span>
                </h3>
              )}
              {l.items.length === 0 && <p className="text-sm text-[#6b7280]">None set.</p>}
              {raids.map(raid => (
                <div key={raid} className="space-y-1">
                  <p className="text-sm font-medium text-[#c4af64]">{raid}</p>
                  {l.items.filter(i => i.bosses.some(b => b.raid.name === raid)).map(i => (
                    <div key={i.id} className="flex items-center gap-2 text-sm text-[#e2e4ed]">
                      <ItemThumb item={i} />
                      <ItemTooltip item={i}>{i.name}</ItemTooltip>
                      <span className="ml-auto text-xs text-[#6b7280]">{i.bosses.filter(b => b.raid.name === raid).map(b => b.name).join(', ')}</span>
                    </div>
                  ))}
                </div>
              ))}
            </section>
          )
        })}
      </div>
    </Modal>
  )
}

// Leadership's check of everyone against Blizzard's armory. It runs on the server for
// a minute or so: level and professions follow the armory, anything else is listed.
function ArmorySyncBox({ onDone }: { onDone: () => void }) {
  const [report, setReport] = useState<ArmorySync | null>(null)
  const [error, setError] = useState<string | null>(null)
  const load = useCallback(async () => {
    const res = await getArmorySync()
    if (res.status === 'ok') setReport(res.payload)
    return res.status === 'ok' ? res.payload : null
  }, [])
  useEffect(() => { load() }, [load])
  // While one runs, look again every few seconds; the roster reloads when it ends.
  useEffect(() => {
    if (!report?.running) return
    const timer = setTimeout(async () => {
      const next = await load()
      if (next && !next.running) onDone()
    }, 3000)
    return () => clearTimeout(timer)
  }, [report, load, onDone])

  async function start() {
    setError(null)
    const res = await startArmorySync()
    if (res.status === 'ok') setReport(res.payload)
    else setError(res.message)
  }

  const r = report
  const lists: [string, string[]][] = r && !r.running ? [
    ['Different on the armory (fix by hand)', (r.mismatched ?? []).map(m => `${m.name}: ${m.field} is ${m.site} here, ${m.armory} on the armory`)],
    ['No armory page (typo, or too low a level)', r.missing ?? []],
    ['In the guild on the armory, not on the site', r.not_on_site ?? []],
  ] : []
  return (
    <div className="text-xs text-[#9ca3af] space-y-1">
      <div className="flex items-center gap-3 flex-wrap">
        <button type="button" onClick={start} disabled={!!r?.running} className="forge-btn cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
          {r?.running ? 'Syncing with the armory' : 'Sync from armory'}
        </button>
        {r?.running && <span>Checking every character; this takes a minute or two.</span>}
        {r && !r.running && r.error && <span className="text-red-400">{r.error}</span>}
        {r && !r.running && !r.error && r.finished_at && (
          <span>Last sync {timeAgo(r.finished_at)}: {r.checked} checked, {r.updated?.length ?? 0} updated.</span>
        )}
        {error && <span className="text-red-400">{error}</span>}
      </div>
      {lists.filter(([, names]) => names.length > 0).map(([title, names]) => (
        <details key={title}>
          <summary className="cursor-pointer select-none">{title} ({names.length})</summary>
          <ul className="pl-4 py-1 text-[#6b7280]">{names.map(n => <li key={n}>{n}</li>)}</ul>
        </details>
      ))}
    </div>
  )
}

const dim = <span className="text-[#3a3d4a]">-</span>

// A checkbox filter remembered in this browser.
function useStoredFlag(key: string) {
  const [on, setOn] = useState(() => localStorage.getItem(key) === '1')
  const set = (v: boolean) => { localStorage.setItem(key, v ? '1' : '0'); setOn(v) }
  return [on, set] as const
}

function Table() {
  const [entries, setEntries] = useState<GuildRosterEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [faction, setFaction] = useState(ALL)
  const [cls, setCls] = useState(ALL)
  const [ruleset, setRuleset] = useState(ALL)
  const [role, setRole] = useState(ALL)
  const [mainsOnly, setMainsOnly] = useStoredFlag(STORAGE_KEYS.wowfGuildMainsOnly)
  const [maxOnly, setMaxOnly] = useStoredFlag(STORAGE_KEYS.wowfGuildMaxOnly)
  const [showArchived, setShowArchived] = useState(false)
  const [professions, setProfessions] = useState<string[]>([])
  // Editing an existing row, or adding a new character for `addFor`.
  const [editing, setEditing] = useState<Row | null>(null)
  const [addFor, setAddFor] = useState<GuildRosterEntry | null>(null)
  const [addPickup, setAddPickup] = useState(false)
  // Handing a pickup character to a member.
  const [assigning, setAssigning] = useState<Row | null>(null)
  const [viewing, setViewing] = useState<Row | null>(null)
  const [assignTo, setAssignTo] = useState<string | null>(null)

  const rows = useMemo(() => flatten(entries), [entries])

  const reload = useCallback(async () => {
    const res = await getGuildRoster()
    if (res.status === 'ok') setEntries(res.payload)
    else setError(res.message || 'Failed to load')
  }, [])

  useEffect(() => {
    let cancelled = false
    getGuildRoster()
      .then(res => {
        if (cancelled) return
        if (res.status !== 'ok') { setError(res.message || 'Failed to load'); return }
        setEntries(res.payload)
      })
      .catch(e => { if (!cancelled) setError(e instanceof Error ? e.message : 'Failed to load') })
      .finally(() => { if (!cancelled) setLoading(false) })
    return () => { cancelled = true }
  }, [])

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return rows.filter(r =>
      (!q || r.name.toLowerCase().includes(q) || r.owner.toLowerCase().includes(q)
        || r.discord.toLowerCase().includes(q) || (r.nickname ?? '').toLowerCase().includes(q))
      && (!faction || r.faction === faction)
      && (!cls || r.class === cls)
      && (!ruleset || r.ruleset === ruleset)
      && (!role || r.role === role)
      && (!mainsOnly || r.main)
      && (!maxOnly || r.level === MAX_LEVEL)
      && (showArchived || !r.archived)
      && (professions.length === 0 || professions.some(p => r.professions.includes(p))))
  }, [rows, search, faction, cls, ruleset, role, mainsOnly, maxOnly, showArchived, professions])

  const members = entries.filter(e => e.user_id !== null)
  const activeChars = (e: GuildRosterEntry) => e.characters.filter(c => !c.archived)
  const noRole = members.filter(e => !e.has_role && activeChars(e).length > 0)
  const unregistered = members.filter(e => e.has_role && activeChars(e).length === 0)
  // Guests can be given characters too (a pickup handed to the account behind it).
  const addable = members
  const addOpts: SelectOption[] = addable.map(e => ({ value: e.user_id!, label: memberLabel(e) }))

  // Every mutation goes to forge-api and the roster reloads, so what you see is what it holds.
  // Returns the API's message for errors the open form should show (e.g. a name clash).
  async function run(action: () => Promise<{ status: string; message?: string }>, what: string, inForm = false): Promise<string | null> {
    setSaveError(null)
    const res = await action()
    let formError: string | null = null
    if (res.status !== 'ok') {
      if (inForm && res.message !== 'conflict') formError = res.message ?? 'Failed'
      else setSaveError(res.message === 'conflict'
        ? `${what} was dropped: that character changed since you loaded it. Showing the latest.`
        : `${what} failed: ${res.message}`)
    }
    await reload()
    return formError
  }

  async function saveEdit(char: WowfCharacter) {
    const failed = await run(() => guildUpdateCharacter(char.id, toApi(char, editing!.updatedAt)), 'The edit', true)
    if (!failed) setEditing(null)
    return failed
  }

  async function saveNew(char: WowfCharacter) {
    const failed = await run(() => guildCreateCharacter(addFor!.user_id!, toApi(char)), 'The new character', true)
    if (!failed) setAddFor(null)
    return failed
  }

  async function savePickup(char: WowfCharacter) {
    const failed = await run(() => createPickup(toApi(char)), 'The pickup character', true)
    if (!failed) setAddPickup(false)
    return failed
  }

  function assign() {
    const row = assigning!
    const target = assignTo!
    setAssigning(null)
    setAssignTo(null)
    run(() => assignCharacter(row.id, target), 'The assignment')
  }

  function remove(row: Row, hard: boolean) {
    run(() => guildDeleteCharacter(row.id, hard), hard ? 'The deletion' : 'The archive')
  }

  if (loading) return <div className="flex items-center justify-center py-16"><div className="w-6 h-6 border-2 border-[#c4af64] border-t-transparent rounded-full animate-spin" role="status" aria-label="Loading" /></div>
  if (error) return <p className="text-sm text-red-400 text-center py-8">Failed to load guild roster: {error}</p>

  const columns: Column<Row>[] = [
    { key: 'owner', label: 'Member', sortKey: r => r.owner.toLowerCase(), render: r => r.ownerId === null ? <span className="text-[#c4af64]">Pickup</span> : (
      <span className="flex flex-col leading-tight">
        <span className={r.hasRole ? 'text-[#e2e4ed]' : 'text-amber-300'} title={r.hasRole ? undefined : (r.isMember ? 'No WoW guild role' : 'Not in the Discord server')}>
          {r.owner}{!r.hasRole && <span className="ml-1.5 text-[10px] uppercase tracking-widest">guest</span>}
        </span>
        <span className="text-xs text-[#6b7280]">{r.discord}{r.nickname && ` · ${r.nickname}`}</span>
      </span>
    ) },
    { key: 'name', label: 'Character', sortKey: r => r.name.toLowerCase(), render: r => (
      <span className="font-medium" style={{ color: CLASS_COLORS[r.class] ?? '#e2e4ed' }}>
        {r.name}{r.main && <span className="ml-1.5 text-[10px] uppercase tracking-widest text-[#c4af64]">main</span>}{r.archived && <span className="ml-1.5 text-[10px] uppercase tracking-widest text-[#6b7280]">archived</span>}
        {r.armoryGuild !== undefined && (
          <span title={`The armory shows ${r.armoryGuild ? `this character in ${r.armoryGuild}` : 'no guild for this character'}`}
            className={`ml-1.5 text-[10px] font-normal ${r.armoryGuild === 'Running Dawn' ? 'text-emerald-400' : 'text-amber-300'}`}>
            {r.armoryGuild === 'Running Dawn' ? '✓ guild' : r.armoryGuild || 'no guild'}
          </span>
        )}
        <span className="ml-2"><ArmoryLink name={r.name} /></span>
      </span>
    ) },
    // Guild members are known by their Discord role; anything else is what was typed in.
    { key: 'guild', label: 'Guild', sortKey: r => (r.hasRole ? 'running dawn' : (r.guild ?? '').toLowerCase()), render: r => (r.hasRole
      ? <span className="text-green-400" title="Holds the WoW guild role on Discord">Running Dawn ✓</span>
      : r.guild ? <span className="text-[#9ca3af]" title="Typed in by them or leadership; not checked">{r.guild} <span className="text-[10px] text-[#6b7280]">self-reported</span></span> : dim) },
    { key: 'level', label: 'Lvl', sortKey: r => r.level, render: r => <>{r.level}</>, className: 'text-right' },
    { key: 'class', label: 'Class', sortKey: r => r.class, render: r => <>{r.class}</> },
    { key: 'role', label: 'Role', sortKey: r => r.role, render: r => r.role ? <RoleBadge role={r.role} /> : dim },
    { key: 'mainSpec', label: 'Main Spec', sortKey: r => r.mainSpec, render: r => r.mainSpec ? <span className="flex items-center gap-1.5"><SpecIcon cls={r.class} spec={r.mainSpec} size={18} />{r.mainSpec}</span> : dim },
    { key: 'offSpec', label: 'Off Spec', sortKey: r => r.secondSpec, render: r => r.secondSpec ? <span className="flex items-center gap-1.5 text-[#9ca3af]"><SpecIcon cls={r.class} spec={r.secondSpec} size={18} />{r.secondSpec}</span> : dim },
    { key: 'race', label: 'Race', sortKey: r => r.race, render: r => <>{r.race}</> },
    { key: 'faction', label: 'Faction', sortKey: r => `${r.faction} ${r.ruleset}`, render: r => <span className="text-[#9ca3af]">{r.faction} <span className="text-[#4b5563]">·</span> {r.ruleset}</span> },
    { key: 'professions', label: 'Professions', sortKey: r => r.professions.join(' '), render: r => <span className="text-[#9ca3af]">{r.professions.join(' · ') || dim}</span> },
    { key: 'updated', label: 'Updated', sortKey: r => r.updatedAt ?? '', render: r => <span className="text-[#6b7280]" title={r.updatedAt ?? undefined}>{r.updatedAt ? timeAgo(r.updatedAt) : dim}</span> },
    { key: 'actions', label: '', render: r => (
      <span className="flex items-center gap-2 justify-end">
        {r.ownerId === null && !r.archived && <button type="button" onClick={() => { setAssigning(r); setAssignTo(null) }} aria-label={`Assign ${r.name}`} className="text-xs text-[#c4af64] hover:text-[#e2e4ed] cursor-pointer">Assign</button>}
        {!r.archived && <button type="button" onClick={() => setViewing(r)} aria-label={`Reserves of ${r.name}`} className="text-xs text-[#4b5563] hover:text-[#c4af64] cursor-pointer">Reserves</button>}
        {!r.archived && <button type="button" onClick={() => setEditing(r)} aria-label={`Edit ${r.name}`} className="text-xs text-[#4b5563] hover:text-[#c4af64] cursor-pointer">Edit</button>}
        {r.archived && r.ownerId === null && <button type="button" onClick={() => run(() => guildRestorePickup(r.id), 'The restore')} aria-label={`Restore ${r.name}`} className="text-xs text-[#c4af64] hover:text-[#e2e4ed] cursor-pointer">Restore</button>}
        {r.archived
          ? (
            <ConfirmDialogButton
              label="Delete permanently"
              ariaLabel={`Delete ${r.name} permanently`}
              title="Delete permanently"
              message={<>Permanently delete <b className="text-[#e2e4ed]">{r.name}</b>? Its reserves and attendance are removed; loot it received stays in the history under its name. This can't be undone.</>}
              onConfirm={() => remove(r, true)}
            />
          )
          : (
            <ConfirmDialogButton
              label="Archive"
              ariaLabel={`Archive ${r.name}`}
              title="Archive character"
              message={<>Archive <b className="text-[#e2e4ed]">{r.name}</b> from {r.ownerId === null ? 'the pickups' : `${r.owner}'s roster`}? It leaves the roster and can't sign up or reserve, but keeps its loot history. {r.ownerId === null ? 'You can restore it from Show archived.' : 'Its owner can restore it.'}</>}
              onConfirm={() => remove(r, false)}
            />
          )}
      </span>
    ), className: 'w-44' },
  ]

  return (
    <div className="space-y-3">
      <div className="flex items-end gap-4 flex-wrap">
        <div className="flex-1 min-w-0">
          <h1 className="text-xl font-semibold text-[#e2e4ed]">Guild Roster</h1>
        </div>
        <div className="w-64">
          <Select
            aria-label="Add character for"
            placeholder="Add character for…"
            options={addOpts}
            value={null}
            isSearchable
            onChange={o => { if (o) setAddFor(addable.find(e => e.user_id === o.value) ?? null) }}
          />
        </div>
        <button type="button" onClick={() => setAddPickup(true)} className="forge-btn cursor-pointer">+ Pickup</button>
      </div>
      <ArmorySyncBox onDone={reload} />
      {noRole.length > 0 && (
        <p className="text-xs text-amber-300/90">
          Guests (no WoW guild role) on the roster: {noRole.map(memberLabel).join(', ')}.
        </p>
      )}
      {unregistered.length > 0 && (
        <p className="text-xs text-[#6b7280]">
          Registered without characters: {unregistered.map(memberLabel).join(', ')}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <input
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
          placeholder="Search character or member…"
          aria-label="Search"
          className="bg-[#1a1d27] border border-[#2a2d3a] text-[#e2e4ed] rounded px-3 py-1.5 text-xs w-56 focus:outline-none focus:border-[#c4af64] placeholder-[#6b7280]"
        />
        <Filter label="Faction" all="All factions" value={faction} options={FACTIONS} onChange={setFaction} />
        <Filter label="Class" all="All classes" value={cls} options={CLASSES} onChange={setCls} />
        <Filter label="Ruleset" all="All rulesets" value={ruleset} options={RULESETS} onChange={setRuleset} />
        <Filter label="Role" all="All roles" value={role} options={ROLES} onChange={setRole} />
        <div className="w-44">
          <ProfessionSelect compact label="Filter by profession" placeholder="Any profession" value={professions} onChange={setProfessions} />
        </div>
        <label className="flex items-center gap-1.5 text-xs text-[#9ca3af] cursor-pointer">
          <input type="checkbox" checked={mainsOnly} onChange={e => setMainsOnly(e.target.checked)} />
          Mains only
        </label>
        <label className="flex items-center gap-1.5 text-xs text-[#9ca3af] cursor-pointer">
          <input type="checkbox" checked={maxOnly} onChange={e => setMaxOnly(e.target.checked)} />
          {MAX_LEVEL}s Only
        </label>
        <label className="flex items-center gap-1.5 text-xs text-[#9ca3af] cursor-pointer">
          <input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} />
          Show archived
        </label>
      </div>
      {saveError && <p className="text-sm text-red-400">{saveError}</p>}
      {rows.length === 0
        ? <p className="text-sm text-[#6b7280] text-center py-8">No characters registered yet.</p>
        : filtered.length === 0
          ? <p className="text-sm text-[#6b7280] py-6 text-center">No characters match.</p>
          : (
            <DataTable
              columns={columns}
              data={filtered}
              rowKey={r => r.id}
              rowClass={(_r, i) => (i % 2 === 0 ? '#0f1117' : '#111420')}
              defaultSort="owner"
              defaultSortDir="asc"
              footer={`${filtered.length} of ${showArchived ? rows.length : rows.filter(r => !r.archived).length} characters · ${members.length} members`}
            />
          )}
      {editing && (
        <CharacterForm
          key={editing.id}
          initial={editing}
          isNew={false}
          confirmSave={`Save changes to ${editing.owner}'s ${editing.name}?`}
          canSetMain={editing.ownerId !== null}
          guildField={editing.hasRole ? undefined : 'optional'}
          onSave={saveEdit}
          onClose={() => setEditing(null)}
        />
      )}
      {addFor && (
        <CharacterForm
          key={`new:${addFor.user_id}`}
          initial={newCharacter(activeChars(addFor).length === 0)}
          isNew
          confirmSave={`Add this character to ${memberLabel(addFor)}'s roster?`}
          canSetMain
          onSave={saveNew}
          onClose={() => setAddFor(null)}
        />
      )}
      {addPickup && (
        <CharacterForm
          key="pickup"
          initial={newCharacter(false)}
          isNew
          guildField="optional"
          confirmSave="Add this pickup character? It has no owner until you assign it."
          onSave={savePickup}
          onClose={() => setAddPickup(false)}
        />
      )}
      {viewing && <Reserves row={viewing} onClose={() => setViewing(null)} />}
      {assigning && (
        <Modal open onClose={() => setAssigning(null)} title={`Assign ${assigning.name}`}>
          <div className="px-5 py-4 space-y-4">
            <p className="text-sm text-[#9ca3af]">Hand this pickup character to the account of the player behind it (a guild member, or a guest who has logged in and made a character). It goes to the end of their roster.</p>
            <Select aria-label="Assign to" placeholder="Member or guest" options={addOpts} isSearchable value={addOpts.find(o => o.value === assignTo) ?? null} onChange={o => setAssignTo(o?.value ?? null)} />
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setAssigning(null)} className="forge-btn cursor-pointer">Cancel</button>
              <button type="button" onClick={assign} disabled={!assignTo} className="forge-btn-active cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">Assign</button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  )
}

export function GuildRoster() {
  const { leadership } = useWowfAccess()
  return (
    <div className="space-y-6">
      {!leadership && <h1 className="text-xl font-semibold text-[#e2e4ed]">Guild Roster</h1>}
        {leadership
          ? <Table />
          : <p className="text-sm text-red-400">This page is for WoW guild leadership.</p>}
    </div>
  )
}
