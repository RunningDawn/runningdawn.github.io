import { useState } from 'react'
import { signUp, withdraw, type ApiBoss, type ApiEventDetail, type ApiItem } from './api'
import { SpecPills } from './eventUi'
import { ReservePicks } from './ReservePicks'
import { MAX_LEVEL, capFull, eventCaps, roleFor } from './roster'

const AREA = 'bg-[#1a1d27] border border-[#2a2d3a] text-[#e2e4ed] rounded px-3 py-1.5 text-sm w-full focus:outline-none focus:border-[#c4af64] placeholder-[#6b7280]'

interface Props {
  event: ApiEventDetail
  charId: string | null
  // The chosen character's level; raids need max level to sign up.
  level?: number
  // Its class and its specs (main first); with two, they pick which one they come as.
  cls?: string
  specs?: string[]
  // The raid's loot when the page already has it, for the reserve picker.
  bosses?: ApiBoss[]
  onChanged: () => void | Promise<void>
}

// Sign-up status and actions for one character on one event. Mount with key={charId} so drafts reset.
export function SignupCard({ event, charId, level, cls = '', specs = [], bosses, onChanged }: Props) {
  const [note, setNote] = useState('')
  const [reason, setReason] = useState('')
  const [spec, setSpec] = useState(specs[0] ?? '')
  // Reserves chosen on the form; null until the picker has loaded (the server then copies presets).
  const [picks, setPicks] = useState<ApiItem[] | null>(null)
  const [leaving, setLeaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const word = event.kind === 'raid' ? 'raid' : 'event'
  const mine = event.attendance.find(a => a.character.id === charId)
  const signed = !!mine && mine.status !== 'withdrawn'
  const tooLow = event.kind === 'raid' && level !== undefined && level < MAX_LEVEL
  // Mirrors the server: members can't change anything once it starts or leadership marks attendance.
  const started = Date.parse(event.starts_at) <= Date.now()
  const waiting = mine?.status === 'waitlist'
  const recorded = !!mine && !['signed', 'accepted', 'waitlist', 'withdrawn'].includes(mine.status)
  const full = eventCaps(event.data, event.attendance).filter(capFull)
  const closed = event.locked || started || recorded

  const withRole = (s: string) => (roleFor(cls, s) ? `${s} (${roleFor(cls, s)})` : s)
  // The spec they are signed up as.
  const asSpec = mine?.character.spec ?? ''

  async function doSwitch(to: string) {
    if (to === asSpec) return
    setError(null)
    const res = await signUp(event.id, charId!, mine!.note ?? null, to)
    if (res.status !== 'ok') { setError(`Switching failed: ${res.message}`); return }
    const listed = res.payload.attendance?.find(a => a.character.id === charId)?.status === 'waitlist'
    setNotice(listed ? `${withRole(to)} is full, so you are on the waitlist.` : `Switched to ${withRole(to)}. Leadership will accept you again.`)
    await onChanged()
  }

  async function doSignUp() {
    setError(null)
    const res = await signUp(event.id, charId!, note.trim() || null, specs.length > 1 ? spec : undefined, picks?.map(i => i.id))
    if (res.status !== 'ok') { setError(`Signing up failed: ${res.message}`); return }
    const n = res.payload.added
    const out = res.payload.left_out ?? []
    const listed = res.payload.attendance?.find(a => a.character.id === charId)?.status === 'waitlist'
    const copied = n > 0 ? ` ${n} ${picks ? '' : 'preset '}reserve${n === 1 ? '' : 's'} ${picks ? 'placed' : 'copied in'}.` : ''
    const skipped = out.length > 0 ? ` This raid allows ${event.reserve_limit} per character, so these were left out: ${out.join(', ')}.` : ''
    setNotice(listed ? 'That spot is full, so you are on the waitlist.' : `Signed up.${copied}${skipped}`)
    setNote('')
    await onChanged()
  }

  async function doLeave() {
    setError(null)
    setNotice(null)
    const res = await withdraw(event.id, charId!, reason.trim())
    if (res.status !== 'ok') { setError(`Leaving failed: ${res.message}`); return }
    setLeaving(false)
    setReason('')
    await onChanged()
  }

  return (
    <div className="space-y-3">
      {mine
        ? (
          <p className="text-sm text-[#9ca3af]">
            {waiting ? <span className="text-amber-400">On the waitlist</span> : mine.status === 'accepted' ? <span className="text-green-400">Accepted</span> : signed ? 'Signed up' : `Left this ${word}`}{signed && specs.length > 1 && asSpec && <> as <span className="text-[#e2e4ed]">{withRole(asSpec)}</span></>} <span className="text-xs text-[#6b7280]">({mine.status})</span>
            {waiting && (
              <span className="block text-xs text-amber-400/80">
                {full.filter(c => c.fits(mine.character)).map(c => `${c.label} ${c.have}/${c.want}`).join(', ') || 'Your spot'} full. Leadership will pull you in if a spot opens; reserves open then.
              </span>
            )}
            {mine.status === 'signed' && <span className="block text-xs text-[#6b7280]">Waiting for leadership to accept you.</span>}
            {mine.status === 'accepted' && <span className="block text-xs text-[#6b7280]">Leadership confirmed your spot.</span>}
            {mine.note && <span className="block text-xs text-[#6b7280] whitespace-pre-wrap">{mine.note}</span>}
          </p>
        )
        : <p className="text-sm text-[#6b7280]">Not signed up.</p>}
      {closed && (
        <p className="text-sm text-[#6b7280]">
          {event.locked ? `Sign-ups are locked for this ${word}.` : recorded ? `Leadership marked you ${mine!.status}.` : `This ${word} has started.`}
          {' '}Ask leadership if something needs changing.
        </p>
      )}
      {!closed && !signed && tooLow && <p className="text-sm text-amber-400">This character is level {level}. Raid sign-ups need level {MAX_LEVEL}.</p>}
      {!closed && !signed && !tooLow && (
        <div className="flex gap-3 items-end flex-wrap">
          {specs.length > 1 && <SpecPills label="Come as" specs={specs} value={spec} onPick={setSpec} text={withRole} className="basis-full" />}
          {charId && event.kind === 'raid' && event.raid_id && event.reserve_limit > 0 && (
            <ReservePicks eventId={event.id} raidId={event.raid_id} charId={charId} spec={specs.length > 1 ? spec : undefined} limit={event.reserve_limit} myClass={cls} bosses={bosses} value={picks} onChange={setPicks} />
          )}
          <label className="flex flex-col gap-1 flex-1 min-w-48"><span className="forge-label">Note (optional)</span>
            <textarea aria-label="Sign-up note" value={note} onChange={e => setNote(e.target.value)} rows={2} maxLength={500} placeholder="Late by 10 min, bringing consumables..." className={AREA} />
          </label>
          <button type="button" disabled={!charId} onClick={doSignUp} className="forge-btn-active cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">Sign up</button>
          {full.length > 0 && <p className="basis-full text-xs text-amber-400/80">Full: {full.map(c => c.label).join(', ')}. Signing up for a full spot puts you on the waitlist.</p>}
        </div>
      )}
      {!closed && signed && !leaving && specs.length > 1 && (
        <div className="space-y-1">
          <SpecPills label="Come as" specs={specs} value={asSpec} onPick={doSwitch} text={withRole} />
          <p className="text-xs text-[#6b7280]">Switching is a new request, and your reserves follow that spec's list when it has one for this raid.</p>
        </div>
      )}
      {!closed && signed && !leaving && (
        <button type="button" onClick={() => setLeaving(true)} className="text-xs text-[#6b7280] hover:text-red-400 cursor-pointer">Leave this {word}</button>
      )}
      {!closed && signed && leaving && (
        <div className="flex gap-3 items-end flex-wrap">
          <label className="flex flex-col gap-1 flex-1 min-w-48"><span className="forge-label">Reason (required)</span>
            <textarea aria-label="Leave reason" value={reason} onChange={e => setReason(e.target.value)} rows={2} maxLength={500} placeholder="Why you cannot make it" className={AREA} />
          </label>
          <button type="button" onClick={() => { setLeaving(false); setReason('') }} className="forge-btn cursor-pointer">Back</button>
          <button type="button" disabled={!reason.trim()} onClick={doLeave} className="px-3 py-1.5 rounded text-sm font-medium text-white bg-red-600/80 hover:bg-red-600 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed">Confirm leave</button>
        </div>
      )}
      {error && <p className="text-sm text-red-400">{error}</p>}
      {notice && <p className="text-sm text-[#c4af64]">{notice}</p>}
    </div>
  )
}
