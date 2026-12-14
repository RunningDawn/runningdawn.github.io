import { useState } from 'react'

// Open/closed state for a page section, remembered in this browser under `key`.
export function useCollapse(key: string): [boolean, () => void] {
  const [open, setOpen] = useState(() => {
    try { return localStorage.getItem(key) !== '1' } catch { return true }
  })
  const toggle = () => setOpen(was => {
    try { localStorage.setItem(key, was ? '1' : '0') } catch { /* private mode: just don't remember */ }
    return !was
  })
  return [open, toggle]
}
