import type { ReactNode } from 'react'

// Section heading that folds its section; hide the body with `hidden` when not open.
export function CollapseHeading({ open, onToggle, children }: { open: boolean; onToggle: () => void; children: ReactNode }) {
  return (
    <h3 className="forge-label">
      <button type="button" aria-expanded={open} onClick={onToggle} className="cursor-pointer uppercase tracking-[inherit] hover:text-[#e2e4ed]">
        <span aria-hidden className="inline-block w-4">{open ? '▾' : '▸'}</span>{children}
      </button>
    </h3>
  )
}
