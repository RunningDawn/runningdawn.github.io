import { useState, type CSSProperties, type MouseEvent, type ReactNode } from 'react'

// In-game item quality colours: poor, common, uncommon, rare, epic, legendary.
const QUALITY = ['#9d9d9d', '#ffffff', '#1eff00', '#0070dd', '#a335ee', '#ff8000']
const GOLD = '#ffd100'
const GREEN = '#1eff00'
const GREY = '#9d9d9d'

// The stored text is one line per tooltip row, so the game's right-aligned half
// (armour type, weapon type, speed) is split back off here.
const RIGHT = /^(.+) (Cloth|Leather|Mail|Plate|Shield|Sword|Mace|Axe|Dagger|Staff|Polearm|Fist Weapon|Bow|Gun|Crossbow|Wand|Thrown|Libram|Idol|Totem|Speed [\d.]+)$/
// Wowhead extras that the game tooltip doesn't show.
const SKIP = /^(Dropped by|Drop Chance):/
const COINS = [['#ffd700', 'g'], ['#c7c7cf', 's'], ['#eda55f', 'c']] as const

function SellPrice({ amounts }: { amounts: string[] }) {
  const coins = COINS.slice(COINS.length - amounts.length)
  return (
    <>Sell Price: {amounts.map((n, i) => <span key={i} className="ml-1">{n}<span style={{ color: coins[i]?.[0] }}>{coins[i]?.[1]}</span></span>)}</>
  )
}

interface Tipped { tooltip?: string | null; quality?: number | null }

/** The tooltip card itself, styled after the in-game item tooltip. */
export function ItemTooltipCard({ tooltip, quality }: { tooltip: string; quality?: number | null }) {
  const [name, ...lines] = tooltip.split('\n').filter(l => !SKIP.test(l))
  let inSet = false
  return (
    <span className="block w-max max-w-[min(20rem,calc(100vw-16px))] rounded-md border border-[#8b8b8b] bg-[#070b1c]/95 px-2.5 py-2 text-left text-[13px] leading-[1.35] font-normal normal-case tracking-normal text-white whitespace-normal shadow-[0_2px_10px_rgba(0,0,0,0.8)]">
      <span className="block text-[15px]" style={{ color: QUALITY[quality ?? 4] ?? QUALITY[4] }}>{name}</span>
      {lines.map((line, i) => {
        const setName = /^.+ \(\d+\/\d+\)$/.test(line)
        const setBonus = /^\(\d+\) Set ?:/.test(line)
        if (setName) inSet = true
        const sell = /^Sell Price: ([\d ]+)$/.exec(line)
        const split = RIGHT.exec(line)
        const color = setName || /^Item Level /.test(line) || /^".*"$/.test(line) ? GOLD
          : /^(Equip|Use|Chance on hit):/.test(line) ? GREEN
          : setBonus || inSet ? GREY
          : undefined
        return (
          <span key={i} className={`flex justify-between gap-4 ${setName ? 'mt-2' : ''} ${inSet && !setName && !setBonus ? 'pl-2' : ''}`} style={{ color }}>
            {sell ? <span><SellPrice amounts={sell[1].trim().split(' ')} /></span>
              : split ? <><span>{split[1]}</span><span>{split[2]}</span></>
              : <span>{line}</span>}
          </span>
        )
      })}
    </span>
  )
}

/** Wraps anything showing an item; hovering it shows the item's tooltip by the cursor. */
export function ItemTooltip({ item, className, children }: { item: Tipped; className?: string; children: ReactNode }) {
  const [at, setAt] = useState<CSSProperties | null>(null)
  if (!item.tooltip) return <>{children}</>
  // Follows the cursor like the game does; fixed so tables, menus and scroll areas can't clip it.
  const follow = (e: MouseEvent<HTMLElement>) => {
    const left = Math.max(8, Math.min(e.clientX + 16, window.innerWidth - 336))
    setAt(e.clientY > window.innerHeight / 2 ? { left, bottom: window.innerHeight - e.clientY + 12 } : { left, top: e.clientY + 16 })
  }
  return (
    <span className={className} onMouseEnter={follow} onMouseMove={follow} onMouseLeave={() => setAt(null)}>
      {children}
      {at && <span role="tooltip" style={at} className="fixed z-[9999] pointer-events-none"><ItemTooltipCard tooltip={item.tooltip} quality={item.quality} /></span>}
    </span>
  )
}
