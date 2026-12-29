import { useState } from 'react'
import { Modal } from '../../components/Modal'
import { Select, type SelectOption } from '../../components/Select'
import { getArmoryCharacter, type ArmoryCharacter } from './api'
import { ProfessionSelect } from './ProfessionSelect'
import {
  CLASS_SPECS, FACTIONS, FACTION_RACES, MAX_GUILD_NAME, MAX_LEVEL, MAX_PROFESSIONS, RULESETS,
  clampLevel, classesFor, roleFor, validName, type WowfCharacter,
} from './roster'

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1 min-w-0">
      <span className="forge-label">{label}</span>
      {children}
    </label>
  )
}

const opts = (list: readonly string[]): SelectOption[] => [...list].sort().map(v => ({ value: v, label: v }))
const find = (list: SelectOption[], v: string) => list.find(o => o.value === v) ?? null

const FACTION_OPTS = opts(FACTIONS)
const RULESET_OPTS = opts(RULESETS)

interface Props {
  initial: WowfCharacter
  isNew: boolean
  // Resolves to an error message to keep the modal open, or null/void when done.
  onSave: (char: WowfCharacter) => Promise<string | null | void>
  onClose: () => void
  // When set, Save first asks this question (used for editing someone else's character).
  confirmSave?: string
  // Leadership only: members can't move their own main.
  canSetMain?: boolean
  // Ask which guild the character is in: guests must say, leadership may note it for a pickup.
  guildField?: 'required' | 'optional'
  // Lead with the armory: the details stay hidden until they are fetched or asked for by hand.
  armoryFirst?: boolean
}

// Add / edit modal. Edits a draft; nothing reaches the roster until Save.
export function CharacterForm({ initial, isNew, onSave, onClose, confirmSave, canSetMain, guildField, armoryFirst }: Props) {
  const [draft, setDraft] = useState<WowfCharacter>(initial)
  const [confirming, setConfirming] = useState(false)
  const [saveError, setSaveError] = useState<string | null>(null)
  const set = (patch: Partial<WowfCharacter>) => setDraft(d => ({ ...d, ...patch }))
  // What the armory showed for the typed name; while set, it stands in for the detail fields.
  const [seen, setSeen] = useState<ArmoryCharacter | null>(null)
  const [byHand, setByHand] = useState(!armoryFirst)
  const [fetching, setFetching] = useState(false)
  const [note, setNote] = useState<string | null>(null)

  async function fetchArmory() {
    setFetching(true)
    setNote(null)
    const res = await getArmoryCharacter(draft.name.trim())
    setFetching(false)
    if (res.status !== 'ok') { setNote(res.message); setByHand(true); return }
    const a = res.payload
    if (!a) { setNote('The armory has no page for that name (new, or still a low level?). Check the spelling, or fill it in below.'); setByHand(true); return }
    const faction = FACTIONS.find(f => f === a.faction)
    const known = !!faction && !!a.race && !!a.class && classesFor(faction, a.race).includes(a.class)
    setDraft(d => ({
      ...d,
      name: a.name,
      ...(a.level ? { level: a.level } : {}),
      ...(RULESETS.some(r => r === a.ruleset) ? { ruleset: a.ruleset as WowfCharacter['ruleset'] } : {}),
      professions: a.professions,
      // A changed class can't keep its specs.
      ...(known ? { faction, race: a.race!, class: a.class!, ...(a.class !== d.class ? { mainSpec: '', secondSpec: '', role: '' } : {}) } : {}),
      ...(guildField ? { guild: a.guild ?? 'None' } : {}),
    }))
    if (known) { setSeen(a); return }
    setNote(`The armory shows ${[a.race, a.class].filter(Boolean).join(' ') || 'a character this site does not know'}; pick the closest below.`)
    setByHand(true)
  }
  const details = byHand && !seen

  const raceOpts = opts(FACTION_RACES[draft.faction])
  const classOpts = opts(classesFor(draft.faction, draft.race))
  const specOpts = opts(CLASS_SPECS[draft.class] ?? [])

  function setRace(race: string) {
    const keep = classesFor(draft.faction, race).includes(draft.class)
    set(keep ? { race } : { race, class: '', mainSpec: '', secondSpec: '' })
  }

  // Rows 1 and 2 are required; specs and professions are optional.
  const canSave = validName(draft.name) && !!draft.race && !!draft.class && (guildField !== 'required' || !!draft.guild?.trim())
  async function submit() {
    setSaveError(null)
    const failed = await onSave({ ...draft, name: draft.name.trim() })
    if (failed) { setSaveError(failed); setConfirming(false) }
  }
  const nameHint = draft.name.trim() !== '' && !validName(draft.name)

  return (
    <Modal open onClose={onClose} title={isNew ? 'Add character' : 'Edit character'} maxWidth="max-w-2xl">
      <div className="px-5 py-4 space-y-4">
        <div className="grid grid-cols-[1fr_auto] sm:grid-cols-[1fr_auto_auto] gap-3 items-end">
          <div className="col-span-2 sm:col-span-1">
          <Field label="Character name">
            <input
              type="text"
              aria-label="Character name"
              placeholder="Firstname Lastname"
              value={draft.name}
              onChange={e => set({ name: e.target.value })}
              className="forge-input"
              autoFocus
            />
            {nameHint && <span className="text-xs text-red-400">Use Firstname Lastname: two names, letters only.</span>}
          </Field>
          {/* On every form: a new character leads with it, an edit can refresh from it. */}
          {!seen && (
            <button type="button" onClick={fetchArmory} disabled={!validName(draft.name) || fetching} className="forge-btn mt-2 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">
              {fetching ? 'Fetching' : 'Fetch from armory'}
            </button>
          )}
          </div>
          {details && <Field label={`Level (1-${MAX_LEVEL})`}>
            <input
              type="number"
              inputMode="numeric"
              min={1}
              max={MAX_LEVEL}
              aria-label="Level"
              value={draft.level}
              onChange={e => set({ level: clampLevel(Number(e.target.value)) })}
              className="forge-input w-24"
            />
          </Field>}
          {canSetMain && (
            <label className="flex items-center gap-1.5 text-xs text-[#9ca3af] pb-2 cursor-pointer" title={initial.main ? 'Pick another character to move the main' : 'Make this the main character'}>
              <input
                type="checkbox"
                checked={draft.main}
                disabled={initial.main}
                onChange={e => set({ main: e.target.checked })}
              />
              Main
            </label>
          )}
        </div>

        {seen && (
          <div className="rounded border border-[#c4af64]/40 bg-[#0f1117] px-3 py-2 text-sm text-[#e2e4ed]" role="status">
            <p>From the armory: level {draft.level} {seen.race} {seen.class}, {seen.faction}, {draft.ruleset}{seen.guild ? ` · ${seen.guild}` : ''}</p>
            <p className="text-xs text-[#9ca3af]">{seen.professions.length ? seen.professions.map(p => `${p} ${seen.skills[p] ?? ''}`.trim()).join(', ') : 'No professions'}. Level and professions stay up to date from the armory.</p>
            <button type="button" onClick={() => { setSeen(null); setByHand(true) }} className="text-xs text-[#6b7280] hover:text-[#c4af64] cursor-pointer">Not right? Fill it in by hand</button>
          </div>
        )}
        {!details && !seen && (
          <p className="text-sm text-[#6b7280]">
            {note ?? 'Type the name as it is in game and fetch the rest from the armory.'}{' '}
            <button type="button" onClick={() => setByHand(true)} className="text-[#9ca3af] hover:text-[#c4af64] cursor-pointer underline">Fill it in by hand</button>
          </p>
        )}
        {details && note && <p className="text-sm text-amber-300">{note}</p>}
        {details && <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Field label="Faction">
            <Select aria-label="Faction" options={FACTION_OPTS} value={find(FACTION_OPTS, draft.faction)} onChange={o => o && set({ faction: o.value as WowfCharacter['faction'], race: '' })} />
          </Field>
          <Field label="Ruleset">
            <Select aria-label="Ruleset" options={RULESET_OPTS} value={find(RULESET_OPTS, draft.ruleset)} onChange={o => o && set({ ruleset: o.value as WowfCharacter['ruleset'] })} />
          </Field>
          <Field label="Race">
            <Select aria-label="Race" options={raceOpts} placeholder="Race" value={find(raceOpts, draft.race)} onChange={o => o && setRace(o.value)} />
          </Field>
          <Field label="Class">
            <Select aria-label="Class" options={classOpts} placeholder={draft.race ? 'Class' : 'Pick a race first'} isDisabled={!draft.race} value={find(classOpts, draft.class)} onChange={o => o && set({ class: o.value, mainSpec: '', secondSpec: '', role: '' })} />
          </Field>
        </div>}

        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          <Field label="Main spec">
            <Select aria-label="Main spec" options={specOpts} placeholder="Spec" isDisabled={!draft.class} isClearable value={find(specOpts, draft.mainSpec)} onChange={o => set({ mainSpec: o?.value ?? '', role: roleFor(draft.class, o?.value ?? '') })} />
          </Field>
          <Field label="Second spec">
            <Select aria-label="Second spec" options={specOpts} placeholder="Spec" isDisabled={!draft.class} isClearable value={find(specOpts, draft.secondSpec)} onChange={o => set({ secondSpec: o?.value ?? '' })} />
          </Field>
          {details && <div className="col-span-2 flex flex-col gap-1 min-w-0">
            <span className="forge-label">Professions (up to {MAX_PROFESSIONS})</span>
            <ProfessionSelect label="Professions" value={draft.professions} max={MAX_PROFESSIONS} onChange={professions => set({ professions })} />
          </div>}
        </div>

        {guildField && !seen && (
          <Field label={guildField === 'required' ? 'Guild (type None if unguilded)' : 'Guild (optional)'}>
            <input type="text" aria-label="Guild" maxLength={MAX_GUILD_NAME} placeholder="Your in-game guild" value={draft.guild ?? ''} onChange={e => set({ guild: e.target.value })} className="forge-input md:w-1/2" />
          </Field>
        )}

        {saveError && <p className="text-sm text-red-400">{saveError}</p>}
        <div className="flex justify-end items-center gap-2 pt-2 border-t border-[#2a2d3a]">
          {confirming ? (
            <>
              <span className="text-xs text-[#e2e4ed] mr-auto">{confirmSave}</span>
              <button type="button" onClick={() => setConfirming(false)} className="forge-btn cursor-pointer">Back</button>
              <button
                type="button"
                onClick={submit}
                className="forge-btn-active cursor-pointer"
              >
                Confirm
              </button>
            </>
          ) : (
            <>
              <button type="button" onClick={onClose} className="forge-btn cursor-pointer">Cancel</button>
              <button
                type="button"
                onClick={() => (confirmSave ? setConfirming(true) : submit())}
                disabled={!canSave}
                className="forge-btn-active cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {isNew ? 'Add' : 'Save'}
              </button>
            </>
          )}
        </div>
      </div>
    </Modal>
  )
}
