// Sections are drawn with room to spare. Once their content is in, rows that every block above them can give up are taken away.
import { useLayoutEffect, useRef, type RefObject } from 'react'
import type { Block, BlockType } from '../../shared/types.ts'

/** Blocks made of lists: they need the height of what they have and no more. */
const LISTS = new Set<BlockType>(['wall', 'sessions', 'quotas', 'leaderboard', 'notices', 'staff', 'docs', 'collection', 'forms', 'online', 'pinned', 'groups', 'quota-done', 'next-session', 'hosts', 'birthdays', 'newcomers', 'ranks', 'times', 'career', 'to-sign', 'signatures', 'answers', 'top-entries', 'proposals', 'sanctions', 'ready', 'tasks', 'courses', 'departments', 'report', 'cases', 'today', 'links'])
export type Need = { from: number; to: number; /** How much of its height it could lose, in pixels. */ spare: number }
/** The height of each row after taking away what nobody needs. Blocks that shared an edge still do. */
export function squeeze(needs: Need[], row: number): number[] {
  const end = Math.max(0, ...needs.map((n) => n.to)), rows = Array<number>(end).fill(row), spare = needs.map((n) => Math.max(0, n.spare)), edges = [...new Set(needs.flatMap((n) => [n.from, n.to]))].sort((a, b) => a - b)
  for (let i = edges.length - 2; i >= 0; i--) {
    const [a, b] = [edges[i], edges[i + 1]], over = needs.flatMap((n, k) => (n.from <= a && n.to >= b ? [k] : []))
    if (!over.length) continue
    const less = Math.min((b - a) * row, ...over.map((k) => spare[k]))
    if (less < 6) continue
    for (let r = a; r < b; r++) rows[r] = row - less / (b - a)
    for (const k of over) spare[k] -= less
  }
  return rows
}
function spareOf(cell: HTMLElement, b: Block, row: number): number {
  const body = cell.querySelector<HTMLElement>('.panel-body')
  if (!LISTS.has(b.type) || !body || body.querySelector('.skeleton, .board, .calendar')) return 0
  const top = body.getBoundingClientRect().top - body.scrollTop, bare = body.querySelector(':scope > .empty')
  const inside = bare ? 118 : Math.max(0, ...[...body.children].map((x) => x.getBoundingClientRect().bottom - top)), around = cell.offsetHeight - body.offsetHeight
  return b.h * row - Math.max(5 * row, around + inside + 4)
}
export function useFit(ref: RefObject<HTMLDivElement | null>, blocks: Block[], row: number, on: boolean) {
  const last = useRef('')
  useLayoutEffect(() => {
    const el = ref.current
    last.current = ''
    if (!el) return
    if (!on) { el.style.gridTemplateRows = ''; return }
    let wait = 0
    const look = () => {
      const needs = [...el.querySelectorAll<HTMLElement>(':scope > .cell')].flatMap((cell) => { const b = blocks.find((x) => x.id === cell.dataset.id); return b ? [{ from: Math.floor(b.y + 0.0005), to: Math.ceil(b.y + b.h - 0.0005), spare: b.style.rotate ? 0 : spareOf(cell, b, row) }] : [] })
      const next = squeeze(needs, row).map((h) => `minmax(${Math.round(h * 10) / 10}px,auto)`).join(' ')
      if (next !== last.current) { last.current = next; el.style.gridTemplateRows = next }
    }
    const soon = () => { cancelAnimationFrame(wait); wait = requestAnimationFrame(look) }
    look()
    const seen = new MutationObserver(soon), size = new ResizeObserver(soon)
    seen.observe(el, { childList: true, subtree: true, characterData: true }); size.observe(el); el.addEventListener('load', soon, true); el.addEventListener('toggle', soon, true)
    return () => { cancelAnimationFrame(wait); seen.disconnect(); size.disconnect(); el.removeEventListener('load', soon, true); el.removeEventListener('toggle', soon, true) }
  }, [blocks, row, on])
}
