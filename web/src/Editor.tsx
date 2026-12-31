import { useCallback, useContext, useEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as PE, type ReactNode } from 'react'
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalDistributeCenter, AlignStartHorizontal, AlignStartVertical, AlignVerticalDistributeCenter,
  ArrowDownToLine, ArrowUpToLine, CircleHelp, Copy, Eye, EyeOff, GripVertical, History, Lock, LockOpen, Magnet, Minus, Monitor, Plus, Redo2, Smartphone, Trash2, Undo2,
} from 'lucide-react'
import { localize } from '../../shared/templates.ts'
import { COLS, LIST_BLOCKS, MIN_SIZE, type Block, type BlockType, type Page, type PageLook, type Person } from '../../shared/types.ts'
import { useFill } from './blocks/design.tsx'
import { GROUPS, HOME_GROUP, SPECS } from './blocks/index.tsx'
import { STATS } from './blocks/team.tsx'
import { BlockView, lookStyle, PhoneCanvas, place, ROW, stacks, Thumb } from './Canvas.tsx'
import { OnlineCtx, SampleCtx, sayWhere, useData, useWs } from './api.ts'
import { ago, number, t } from './i18n.ts'
import { Inspector } from './Inspector.tsx'
import { Avatar, Button, Dialog, Empty, IconButton, ImageField, Library, Loading, MaybeColor, Reorder, Segments, Slider, Toggle, toast, upload } from './ui.tsx'
import { layoutsOf, listOf, makeBlocks, uid } from './sections.ts'

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))
const HANDLES = ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw'] as const
type Handle = (typeof HANDLES)[number]
type Box = { x: number; y: number; w: number; h: number }

const tidy = (n: number) => Math.round(n * 1000) / 1000
/** The closest multiple of the step. With 0 nothing is adjusted. */
export const snap = (n: number, step: number) => tidy(step > 0 ? Math.round(n / step) * step : n)
/** New position while dragging the body (no handle) or one of the eight handles. The side that moves goes to a multiple of the step. */
export function transform<T extends Box>(b: T, dx: number, dy: number, handle?: Handle, step = 1): T {
  // An axis that has not moved a step stays exactly where it was.
  const to = (v: number, d: number) => (Math.abs(d) < step / 2 ? v : snap(v + d, step))
  if (!handle) return { ...b, x: clamp(to(b.x, dx), 0, COLS - b.w), y: Math.max(0, to(b.y, dy)) }
  let { x, y, w, h } = b
  const least = Math.max(step, MIN_SIZE), minW = Math.min(b.w, least), minH = Math.min(b.h, least), right = x + w, bottom = y + h
  if (handle.includes('e')) w = clamp(to(right, dx), x + minW, COLS) - x
  if (handle.includes('s')) h = Math.max(to(bottom, dy), y + minH) - y
  if (handle.includes('w')) { x = clamp(to(x, dx), 0, right - minW); w = right - x }
  if (handle.includes('n')) { y = clamp(to(y, dy), 0, bottom - minH); h = bottom - y }
  return { ...b, x: tidy(x), y: tidy(y), w: tidy(w), h: tidy(h) }
}
export function bounds(list: Box[]): Box {
  const x = Math.min(...list.map((b) => b.x)), y = Math.min(...list.map((b) => b.y))
  return { x, y, w: Math.max(...list.map((b) => b.x + b.w)) - x, h: Math.max(...list.map((b) => b.y + b.h)) - y }
}
export type Align = 'left' | 'center' | 'right' | 'top' | 'middle' | 'bottom' | 'rowgap' | 'colgap'
/** Lines blocks up with each other, or with the canvas when there is only one. */
export function align(list: Block[], how: Align, step = 1): Block[] {
  const box = list.length > 1 ? bounds(list) : { x: 0, w: COLS, y: list[0].y, h: list[0].h }
  if (how === 'rowgap' || how === 'colgap') {
    const [at, size] = how === 'rowgap' ? (['x', 'w'] as const) : (['y', 'h'] as const), sorted = [...list].sort((a, b) => a[at] - b[at])
    const free = box[size] - sorted.reduce((s, b) => s + b[size], 0), space = free / Math.max(1, sorted.length - 1)
    let pos = box[at]
    const next = new Map(sorted.map((b) => { const p = snap(pos, step); pos += b[size] + space; return [b.id, p] }))
    return list.map((b) => ({ ...b, [at]: next.get(b.id)! }))
  }
  return list.map((b) => ({
    left: { ...b, x: box.x }, center: { ...b, x: snap(box.x + (box.w - b.w) / 2, step) }, right: { ...b, x: tidy(box.x + box.w - b.w) },
    top: { ...b, y: box.y }, middle: { ...b, y: snap(box.y + (box.h - b.h) / 2, step) }, bottom: { ...b, y: tidy(box.y + box.h - b.h) },
  })[how])
}

/** Lines where what moves lines up with the canvas or with another block. */
function guides(me: Box, others: Box[]) {
  const xs = new Set<number>(), ys = new Set<number>(), near = (list: number[], v: number) => list.some((n) => Math.abs(n - v) < 0.01)
  const mine = [me.x, me.x + me.w / 2, me.x + me.w], tall = [me.y, me.y + me.h / 2, me.y + me.h]
  if (near([mine[1]], COLS / 2)) xs.add(COLS / 2)
  for (const o of others) {
    for (const v of [o.x, o.x + o.w / 2, o.x + o.w]) if (near(mine, v) && v > 0 && v < COLS) xs.add(v)
    for (const v of [o.y, o.y + o.h / 2, o.y + o.h]) if (near(tall, v) && v > 0) ys.add(v)
  }
  return { xs: [...xs], ys: [...ys] }
}

/** How much things move each time, in studs. Each person has their own. */
const readStep = () => { try { const n = Number(localStorage.studs ?? 1); return Number.isFinite(n) && n >= 0 && n <= COLS / 2 ? n : 1 } catch { return 1 } }
export type Snap = { blocks: Block[]; look: PageLook }
let clipboard: Block[] = [], styleClip: Block['style'] | null = null
const isMac = /Mac|iPhone|iPad/.test(navigator.platform)
export const cmd = isMac ? '⌘' : 'Ctrl'

export function Editor({ page, sample = false, header, onDirty, form, only }: { page: Page; sample?: boolean; form?: string; only?: BlockType[]; onDirty?: (d: boolean) => void; header: (doc: Snap, dirty: boolean, saved: () => void) => ReactNode }) {
  const { ws, can } = useWs()
  const [blocks, setBlocks] = useState(page.blocks), [look, setLook] = useState(page.look)
  const [sel, setSel] = useState<string[]>([]), [writing, setWriting] = useState<string | null>(null)
  const [lines, setLines] = useState<{ xs: number[]; ys: number[] } | null>(null), [size, setSize] = useState(''), [marquee, setMarquee] = useState<Box | null>(null)
  const [tab, setTab] = useState<'layouts' | 'blocks' | 'layers'>(sample ? 'layouts' : 'blocks'), [phone, setPhone] = useState(false), [zoom, setZoom] = useState(100)
  const [library, setLibrary] = useState(false), [busy, setBusy] = useState(false), [menu, setMenu] = useState<{ x: number; y: number } | null>(null), [panel, setPanel] = useState<'history' | 'help' | null>(null)
  const [past, setPast] = useState<Snap[]>([]), [future, setFuture] = useState<Snap[]>([]), [clean, setClean] = useState<Snap>({ blocks: page.blocks, look: page.look })
  const [step, setStepNow] = useState(readStep), lastStep = useRef(step || 1), setStep = (n: number) => { const v = clamp(tidy(n), 0, COLS / 2); if (v) lastStep.current = v; setStepNow(v); try { localStorage.studs = String(v) } catch { /* private mode */ } }
  const board = useRef<HTMLDivElement>(null), area = useRef<HTMLDivElement>(null)
  const live = useRef(blocks); live.current = blocks
  const liveLook = useRef(look); liveLook.current = look
  const lastKey = useRef({ key: '', at: 0 })
  const dirty = blocks !== clean.blocks || look !== clean.look
  useEffect(() => { onDirty?.(dirty) }, [dirty])
  useEffect(() => { if (!dirty) return; const stop = (e: BeforeUnloadEvent) => e.preventDefault(); addEventListener('beforeunload', stop); return () => removeEventListener('beforeunload', stop) }, [dirty])
  // Let the others know this canvas is being edited.
  const at = sample ? '' : `edit:${page.id}`, here = useContext(OnlineCtx)
  useEffect(() => { if (!at) return; const say = () => sayWhere(ws.id, at); say(); const again = setInterval(say, 15_000); return () => { clearInterval(again); sayWhere(ws.id, '') } }, [at])

  /** Edits with the same key in quick succession (typing, a slider) become one undo step. */
  const remember = (key: string, before: Snap) => {
    const now = Date.now(), join = key && lastKey.current.key === key && now - lastKey.current.at < 900
    lastKey.current = { key, at: now }
    if (!join) setPast((p) => [...p.slice(-99), before])
    setFuture([])
  }
  const commit = useCallback((next: Block[], key = '', before = live.current) => { remember(key, { blocks: before, look: liveLook.current }); setBlocks(next) }, [])
  const changeLook = (x: PageLook) => { remember('look' + Object.keys(x).join(), { blocks: live.current, look }); setLook({ ...look, ...x }) }
  const put = (x: Snap) => { setBlocks(x.blocks); setLook(x.look); lastKey.current.key = ''; setSel((s) => s.filter((id) => x.blocks.some((b) => b.id === id))) }
  const undo = () => { const p = past.at(-1); if (p) { setPast(past.slice(0, -1)); setFuture([{ blocks: live.current, look }, ...future]); put(p) } }
  const redo = () => { const f = future[0]; if (f) { setFuture(future.slice(1)); setPast([...past, { blocks: live.current, look }]); put(f) } }

  const chosen = blocks.filter((b) => sel.includes(b.id)), one = chosen.length === 1 ? chosen[0] : undefined, free = chosen.filter((b) => !b.locked)
  const change = (ids: string[], f: (b: Block) => Block, key = '') => commit(live.current.map((b) => (ids.includes(b.id) ? f(b) : b)), key && ids.join() + key)
  const remove = () => { const ids = free.map((b) => b.id); if (ids.length) { commit(live.current.filter((b) => !ids.includes(b.id))); setSel([]) } }
  const insert = (list: Block[], dx = 1, dy = 1) => { const fresh = list.map((b) => ({ ...structuredClone(b), id: uid(), locked: undefined, x: clamp(b.x + dx, 0, COLS - b.w), y: b.y + dy })); commit([...live.current, ...fresh]); setSel(fresh.map((b) => b.id)); return fresh }
  const layer = (top: boolean) => { const rest = live.current.filter((b) => !sel.includes(b.id)); commit(top ? [...rest, ...chosen] : [...chosen, ...rest]) }
  const reveal = (id: string) => setTimeout(() => document.getElementById('edit-' + id)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 30)
  const add = (type: BlockType, spot?: { x: number; y: number }, props: Block['props'] = {}) => {
    const s = SPECS[type]
    const b: Block = { id: uid(), type, w: s.w, h: s.h, x: clamp(spot?.x ?? 0, 0, COLS - s.w), y: spot?.y ?? Math.max(0, ...live.current.map((o) => o.y + o.h)),
      props: { ...localize(s.props, t), ...props, ...(form && type === 'form' ? { formId: form } : {}), ...(LIST_BLOCKS.includes(type) ? { collectionId: listOf(page) ?? ws.collections[0]?.id ?? '' } : {}) }, style: { ...s.style } }
    commit([...live.current, b]); setSel([b.id]); reveal(b.id)
  }
  const arrange = (how: Align) => { const next = new Map(align(free, how, step).map((b) => [b.id, b])); commit(live.current.map((b) => next.get(b.id) ?? b)) }

  /** Pictures dropped or pasted on the canvas are uploaded and become blocks. */
  const addFiles = async (files: File[], spot?: { x: number; y: number }) => {
    setBusy(true)
    try { for (const [i, f] of files.filter((x) => x.type.startsWith('image/')).entries()) { const { url } = await upload(ws.id, f); add('image', spot && { x: spot.x + i, y: spot.y + i }, { src: url }) } }
    catch (x) { toast((x as Error).message, true) } finally { setBusy(false) }
  }

  // ---- Pointer: everything is measured on screen, so it works at any zoom ----
  const cell = () => { const r = board.current!.getBoundingClientRect(); return { r, w: r.width / COLS, h: (ROW * zoom) / 100 } }
  const track = (e: PE, onMove: (dx: number, dy: number, ev: PointerEvent) => void, onEnd: (moved: boolean) => void) => {
    const target = e.currentTarget as HTMLElement, x0 = e.clientX, y0 = e.clientY, s0 = area.current!.scrollTop, u = cell()
    target.setPointerCapture(e.pointerId)
    let moved = false
    const move = (ev: PointerEvent) => {
      const edge = area.current!.getBoundingClientRect()
      if (ev.clientY > edge.bottom - 36) area.current!.scrollTop += 14; else if (ev.clientY < edge.top + 24) area.current!.scrollTop -= 14
      const px = ev.clientX - x0, py = ev.clientY - y0 + area.current!.scrollTop - s0
      if (!moved && Math.hypot(px, py) < 4) return
      moved = true; onMove(px / u.w, py / u.h, ev)
    }
    const stop = () => { target.removeEventListener('pointermove', move); target.removeEventListener('pointerup', stop); target.removeEventListener('pointercancel', stop); setLines(null); setSize(''); onEnd(moved) }
    target.addEventListener('pointermove', move); target.addEventListener('pointerup', stop); target.addEventListener('pointercancel', stop)
  }
  const drag = (e: PE, b: Block, handle?: Handle) => {
    if (e.button !== 0 || writing === b.id) return
    e.stopPropagation(); setMenu(null)
    if (e.shiftKey && !handle) { setSel((s) => (s.includes(b.id) ? s.filter((x) => x !== b.id) : [...s, b.id])); return }
    const wasIn = sel.includes(b.id)
    if (!wasIn) setSel([b.id])
    if (b.locked) return
    const start = live.current
    let before = start, ids = (wasIn && !handle ? sel : [b.id]).filter((id) => !start.find((o) => o.id === id)?.locked), list = start.filter((o) => ids.includes(o.id))
    // Alt drags a copy and leaves the original where it was.
    if (e.altKey && !handle) { const copies = list.map((o) => ({ ...structuredClone(o), id: uid() })); before = [...start, ...copies]; list = copies; ids = copies.map((o) => o.id); setBlocks(before); setSel(ids) }
    const box = bounds(list), rest = before.filter((o) => !ids.includes(o.id) && !o.hidden)
    track(e, (fx, fy, ev) => {
      // Holding ⌘ or Ctrl moves freely for a moment.
      const by = ev.metaKey || ev.ctrlKey ? 0 : step, show = (at: Box) => setLines(by ? guides(at, rest) : null)
      let next: Map<string, Block>
      if (handle) { const n = transform(b, fx, fy, handle, by); next = new Map([[b.id, n]]); show(n); setSize(`${num(n.w)} × ${num(n.h)}`) }
      else { const to = transform(box, fx, fy, undefined, by); next = new Map(list.map((o) => [o.id, { ...o, x: tidy(o.x + to.x - box.x), y: tidy(o.y + to.y - box.y) }])); show(to); setSize(`x ${num(to.x)}   y ${num(to.y)}`) }
      setBlocks(before.map((o) => next.get(o.id) ?? o))
    }, (moved) => { if (moved || before !== start) commit(live.current, '', start); else if (wasIn && sel.length > 1) setSel([b.id]) })
  }
  const sweep = (e: PE) => {
    setMenu(null)
    if (e.button !== 0 || (e.target as HTMLElement).closest('.piece')) return
    setWriting(null)
    const { r, w, h } = cell(), x0 = (e.clientX - r.left) / w, y0 = (e.clientY - r.top) / h, keep = e.shiftKey ? sel : []
    if (!e.shiftKey) setSel([])
    ;(document.activeElement as HTMLElement | null)?.blur?.()
    track(e, (dx, dy) => {
      const m = { x: Math.min(x0, x0 + dx), y: Math.min(y0, y0 + dy), w: Math.abs(dx), h: Math.abs(dy) }
      setMarquee(m); setSel([...new Set([...keep, ...live.current.filter((b) => !b.hidden && !b.locked && b.x < m.x + m.w && m.x < b.x + b.w && b.y < m.y + m.h && m.y < b.y + b.h).map((b) => b.id)])])
    }, () => setMarquee(null))
  }

  const actions = {
    copy: () => { if (chosen.length) { clipboard = structuredClone(chosen); toast(t('Copied. Paste it in any section.')) } }, paste: () => clipboard.length && insert(clipboard), duplicate: () => chosen.length && insert(chosen),
    lock: () => change(sel, (b) => ({ ...b, locked: chosen.some((x) => !x.locked) || undefined })), hide: () => change(sel, (b) => ({ ...b, hidden: chosen.some((x) => !x.hidden) || undefined })),
    copyStyle: () => { if (one) { styleClip = structuredClone(one.style); toast(t('Style copied')) } }, pasteStyle: () => styleClip && change(sel, (b) => ({ ...b, style: structuredClone(styleClip!) })),
  }
  useEffect(() => {
    const keys = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement
      if (el.closest('input,textarea,select,dialog')) return
      const mod = e.metaKey || e.ctrlKey, k = e.key.toLowerCase(), eat = () => e.preventDefault()
      if (mod && k === 'z') { eat(); e.shiftKey ? redo() : undo(); return }
      if (mod && k === 'y') { eat(); redo(); return }
      if (mod && k === 'a') { eat(); setSel(blocks.filter((b) => !b.hidden && !b.locked).map((b) => b.id)); return }
      if (k === 'g' && !mod) { eat(); setStep(step ? 0 : lastStep.current); return }
      if (k === '?') { eat(); setPanel('help'); return }
      if (k === 'escape') { setSel([]); setMenu(null); return }
      if (!chosen.length) return
      if (mod && k === 'c') { if (getSelection()?.toString()) return; e.altKey || e.shiftKey ? actions.copyStyle() : actions.copy(); return }
      if (mod && k === 'x') { eat(); actions.copy(); remove(); return }
      if (mod && k === 'd') { eat(); actions.duplicate(); return }
      if (mod) return
      if (k === 'delete' || k === 'backspace') { eat(); remove(); return }
      if (k === ']' || k === '[') { eat(); layer(k === ']'); return }
      if (k === 'l') { eat(); actions.lock(); return }
      if (k === 'enter' && one?.type === 'text' && !el.closest('button')) { eat(); setWriting(one.id); return }
      const d = ({ arrowleft: [-1, 0], arrowright: [1, 0], arrowup: [0, -1], arrowdown: [0, 1] } as Record<string, [number, number]>)[k]
      if (!d || !free.length) return
      eat()
      // Without a step, each press is one pixel.
      const ids = free.map((b) => b.id), box = bounds(free), u = cell(), dx = d[0] * (step || 1 / u.w), dy = d[1] * (step || 1 / u.h)
      if (e.shiftKey && one) change(ids, (b) => transform(b, dx, dy, d[0] ? 'e' : 's', step), 'size')
      else { const to = transform(box, dx, dy, undefined, step), keep = { x: d[0] ? to.x : box.x, y: d[1] ? to.y : box.y }; change(ids, (b) => ({ ...b, x: tidy(b.x + keep.x - box.x), y: tidy(b.y + keep.y - box.y) }), 'move') }
    }
    const paste = (e: ClipboardEvent) => {
      if ((e.target as HTMLElement).closest('input,textarea,dialog')) return
      const files = [...(e.clipboardData?.files ?? [])]
      if (files.length) { e.preventDefault(); addFiles(files) } else if (clipboard.length) { e.preventDefault(); actions.paste() }
    }
    addEventListener('keydown', keys); addEventListener('paste', paste)
    return () => { removeEventListener('keydown', keys); removeEventListener('paste', paste) }
  })

  const rows = Math.ceil(Math.max(24, ...blocks.map((b) => b.y + b.h + 6))), pos = (n: number, unit: 'x' | 'y') => (unit === 'x' ? `${(n / COLS) * 100}%` : `${n * ROW}px`)
  const fill = useFill(), nameOf = (b: Block) => b.name || (b.type === 'text' ? fill(String(b.props.text)).slice(0, 34) || t('Text') : b.type === 'stat' ? String(b.props.title || t(STATS[b.props.metric as string] ?? 'Number')) : t(SPECS[b.type].label))
  const [find, setFind] = useState(''), plain = (x: string) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase(), home = HOME_GROUP[page.template]
  const shelves = (home ? [home, ...GROUPS.filter((g) => g !== home)] : [...GROUPS]).map((g) => [g, (Object.entries(SPECS) as [BlockType, (typeof SPECS)[BlockType]][]).filter(([k, x]) => x.group === g && (!only || only.includes(k)) && plain(t(x.label) + ' ' + t(g)).includes(plain(find.trim())))] as const).filter(([, l]) => l.length)
  const others = here.filter((x) => x.at === at && x.id !== ws.me.id)
  const tabs = [['layouts', t('Layouts')], ['blocks', t('Blocks')], ['layers', t('Layers')]] as const
  return (
    <div className="editor">
      <header className="editor-bar">{header({ blocks, look }, dirty, () => setClean({ blocks, look }))}</header>
      <aside className="editor-left" aria-label={t('Add to the canvas')}>
        <div className="tabs" role="tablist">{tabs.map(([k, l]) => <button key={k} type="button" role="tab" aria-selected={tab === k} onClick={() => setTab(k)}>{l}</button>)}</div>
        {tab === 'layouts' ? <div className="layouts">{[...layoutsOf(page), ...(page.template === 'custom' ? [] : [{ name: 'Blank', blocks: [] }])].map((l) => <button key={l.name} type="button" onClick={() => { commit(makeBlocks(l.blocks, listOf(page), form)); setSel([]) }}><Thumb blocks={l.blocks} /><span>{t(l.name)}</span></button>)}</div>
          : tab === 'layers' ? <Layers blocks={blocks} sel={sel} name={nameOf} select={(id, more) => { setSel(more ? (sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]) : [id]); reveal(id) }} commit={commit} />
          : <>{!only && <input type="search" className="find-block" aria-label={t('Search blocks')} placeholder={t('Search blocks')} value={find} onChange={(e) => setFind(e.target.value)} />}
            {shelves.map(([g, list]) => <section key={g}><h3>{t(g)}</h3><div className="palette">{list.map(([k, s]) => (
              <button key={k} type="button" draggable onDragStart={(e) => { e.dataTransfer.setData('text/block', k); e.dataTransfer.effectAllowed = 'copy' }} onClick={() => (k === 'image' ? setLibrary(true) : add(k))}><s.icon size={20} strokeWidth={1.8} aria-hidden /><span>{t(s.label)}</span></button>))}</div></section>)}
            {!shelves.length && <p className="muted">{t('No block matches.')}</p>}
            <p className="muted small-text">{busy ? t('Uploading…') : t('You can also drop images from your computer on the canvas, or paste them.')}</p></>}
      </aside>
      <main className={phone ? 'editor-area on-phone' : 'editor-area'} aria-label={t('Canvas')} ref={area} style={lookStyle(look)} onPointerDown={(e) => { if (!phone) sweep(e) }}
        onContextMenu={(e) => { if (phone) return; const id = (e.target as HTMLElement).closest('.piece')?.id.slice(5); e.preventDefault(); if (id && !sel.includes(id)) setSel([id]); if (!id) setSel([]); setMenu({ x: Math.min(e.clientX, innerWidth - 230), y: Math.min(e.clientY, innerHeight - 450) }) }}>
        <SampleCtx.Provider value={sample}>{phone ? <div className="phone-frame"><div inert><PhoneCanvas blocks={blocks} /></div></div>
          : <div className="canvas board" ref={board} data-free={step ? undefined : ''} style={{ '--row': `${ROW}px`, '--dot': step >= 0.25 ? Math.max(step, 0.5) : 1, minHeight: rows * ROW, maxWidth: look.width, zoom: zoom / 100 } as CSSProperties}
            onDragOver={(e) => { if (e.dataTransfer.types.some((x) => x === 'text/block' || x === 'Files')) e.preventDefault() }}
            onDrop={(e) => {
              const k = e.dataTransfer.getData('text/block') as BlockType, files = [...e.dataTransfer.files], { r, w, h } = cell(), wide = SPECS[k]?.w ?? SPECS.image.w
              const spot = { x: snap((e.clientX - r.left) / w - wide / 2, step), y: Math.max(0, snap((e.clientY - r.top) / h - 1, step)) }
              if (files.length) { e.preventDefault(); addFiles(files, spot) } else if (SPECS[k]) { e.preventDefault(); if (k === 'image') setLibrary(true); else add(k, spot) }
            }}>
            {blocks.map((b) => { const on = sel.includes(b.id); return b.hidden ? null : (
              <div key={b.id} id={'edit-' + b.id} className={`cell piece ${on ? 'on' : ''} ${b.locked ? 'locked-piece' : ''}`} style={place(b)} tabIndex={0} role="group" aria-label={`${nameOf(b)}. ${t('Arrow keys move it, Shift and arrows resize it.')}`}
                onFocus={(e) => { if (e.target === e.currentTarget && !sel.includes(b.id) && e.currentTarget.matches(':focus-visible')) setSel([b.id]) }} onPointerDown={(e) => drag(e, b)} onDoubleClick={() => b.type === 'text' && !b.locked && setWriting(b.id)}>
                {writing === b.id ? <textarea className="write" autoFocus value={b.props.text} aria-label={t('Text')} style={{ fontSize: b.props.size, fontWeight: b.props.weight, textAlign: b.props.align, fontFamily: b.props.heading ? 'var(--heading)' : undefined }}
                  onChange={(e) => change([b.id], (o) => ({ ...o, props: { ...o.props, text: e.target.value } }), 'text')} onBlur={() => setWriting(null)} onKeyDown={(e) => { if (e.key === 'Escape') setWriting(null) }} />
                  : <div className="piece-in" inert><BlockView block={b} /></div>}
                {on && !!size && <span className="size-tag">{size}</span>}
                {one?.id === b.id && writing !== b.id && !b.locked && HANDLES.map((h) => <span key={h} className={`handle ${h}`} onPointerDown={(e) => drag(e, b, h)} />)}
                {on && b.locked && <span className="lock-tag"><Lock size={13} /></span>}
              </div>) })}
            {lines?.xs.map((x) => <i key={'x' + x} className="guide v" style={{ left: pos(x, 'x') }} />)}{lines?.ys.map((y) => <i key={'y' + y} className="guide h" style={{ top: pos(y, 'y') }} />)}
            {marquee && <i className="marquee" style={{ left: pos(marquee.x, 'x'), top: pos(marquee.y, 'y'), width: pos(marquee.w, 'x'), height: pos(marquee.h, 'y') }} />}
            {!blocks.length && <p className="board-empty">{t('An empty canvas. Drag a block here or pick a layout.')}</p>}
          </div>}</SampleCtx.Provider>
      </main>
      <section className="editor-tools" aria-label={t('Canvas tools')}>
        <IconButton label={`${t('Undo')} (${cmd} Z)`} disabled={!past.length} onClick={undo}><Undo2 size={18} /></IconButton><IconButton label={`${t('Redo')} (${cmd} ⇧ Z)`} disabled={!future.length} onClick={redo}><Redo2 size={18} /></IconButton><hr />
        <IconButton label={t('See on a computer')} aria-pressed={!phone} onClick={() => setPhone(false)}><Monitor size={18} /></IconButton><IconButton label={t('See on a phone')} aria-pressed={phone} onClick={() => { setPhone(true); setSel([]) }}><Smartphone size={18} /></IconButton><hr />
        <span className="zoom-only"><IconButton label={t('Zoom out')} disabled={phone || zoom <= 50} onClick={() => setZoom(zoom - 25)}><Minus size={17} /></IconButton><button type="button" className="zoom" disabled={phone} title={t('Back to 100%')} onClick={() => setZoom(100)}>{zoom}%</button><IconButton label={t('Zoom in')} disabled={phone || zoom >= 200} onClick={() => setZoom(zoom + 25)}><Plus size={17} /></IconButton><hr /></span>
        <StepPicker step={step} onChange={setStep} /><hr />
        {!sample && !form && <IconButton label={t('Earlier versions')} onClick={() => setPanel('history')}><History size={18} /></IconButton>}<IconButton label={`${t('Shortcuts')} (?)`} onClick={() => setPanel('help')}><CircleHelp size={18} /></IconButton>
        {others.length > 0 && <Editing ids={others.map((x) => x.id)} />}
      </section>
      <aside className="editor-right" aria-label={t('Selected block')}>
        {phone ? <PhonePanel blocks={blocks} name={nameOf} commit={commit} /> : chosen.length > 0 ? <>
          <div className="row between"><h2 className="clip">{one ? t(SPECS[one.type].label) : t('{n} blocks', { n: chosen.length })}</h2><div className="row tight"><IconButton label={one?.locked ? t('Unlock') : t('Lock')} aria-pressed={!!one?.locked} onClick={actions.lock}>{one?.locked ? <Lock size={17} /> : <LockOpen size={17} />}</IconButton><IconButton label={t('Duplicate')} onClick={actions.duplicate}><Copy size={17} /></IconButton><IconButton label={t('Delete')} disabled={!free.length} onClick={remove}><Trash2 size={17} /></IconButton></div></div>
          <div className="align-bar">{([['left', AlignStartVertical, t('Align left')], ['center', AlignCenterVertical, t('Center')], ['right', AlignEndVertical, t('Align right')], ['top', AlignStartHorizontal, t('Align top')], ['middle', AlignCenterHorizontal, t('Align middle')], ['bottom', AlignEndHorizontal, t('Align bottom')], ['rowgap', AlignHorizontalDistributeCenter, t('Same space across')], ['colgap', AlignVerticalDistributeCenter, t('Same space down')]] as const).map(([k, I, l]) =>
            <IconButton key={k} label={l} disabled={!free.length || (chosen.length < 2 && ['top', 'middle', 'bottom'].includes(k)) || (chosen.length < 3 && k.endsWith('gap'))} onClick={() => arrange(k)}><I size={17} /></IconButton>)}</div>
          {one ? <Inspector block={one} patch={(f, key) => change([one.id], f, key)} /> : <><Slider label={t('Opacity')} min={5} max={100} unit="%" value={chosen[0].style.opacity ?? 100} onChange={(opacity) => change(sel, (b) => ({ ...b, style: { ...b.style, opacity } }), 'opacity')} /><Slider label={t('Corners')} min={0} max={200} value={chosen[0].style.radius ?? 14} onChange={(radius) => change(sel, (b) => ({ ...b, style: { ...b.style, radius } }), 'radius')} /><MaybeColor label={t('Text color')} value={chosen[0].style.text === 'on-accent' ? '' : chosen[0].style.text} fallback="#1B2A35" onChange={(text) => change(sel, (b) => ({ ...b, style: { ...b.style, text: text || undefined } }), 'text')} /></>}
        </> : <>
          <h2>{t('This section')}</h2>
          <MaybeColor label={t('Background color')} value={look.color} fallback="#EEF1F4" onChange={(color) => changeLook({ color })} />
          <ImageField label={t('Background image')} value={look.image ?? ''} onChange={(image) => changeLook({ image })} />
          {look.image && <><Segments label={t('Fit')} value={look.fit ?? 'cover'} onChange={(fit) => changeLook({ fit: fit as 'cover' })} options={[['cover', t('Fill')], ['tile', t('Repeat')]]} /><Slider label={t('Darken')} unit="%" min={0} max={95} value={look.dim ?? 0} onChange={(dim) => changeLook({ dim })} /></>}
          <Slider label={t('Maximum width')} min={700} max={2400} value={look.width ?? ws.theme.width} onChange={(width) => changeLook({ width })} />
          <Toggle label={t('Take away empty space')} value={!look.exact} onChange={(v) => changeLook({ exact: !v })} /><small className="muted">{t('Lists that have little inside get shorter, and what is below moves up. You see it outside the editor.')}</small>
          <hr /><div className="muted hints"><p>{t('Select a block to change it, or drag around several.')}</p><p>{t('Double-click a text to write on it.')}</p><p>{t('Hold Alt while dragging to make a copy.')}</p></div></>}
      </aside>
      {menu && <div className="popover context" style={{ left: menu.x, top: menu.y }} role="menu" onClick={() => setMenu(null)}>{([
        [t('Copy'), `${cmd} C`, actions.copy, !chosen.length], [t('Paste'), `${cmd} V`, actions.paste, !clipboard.length], [t('Duplicate'), `${cmd} D`, actions.duplicate, !chosen.length], null,
        [t('Copy style'), '', actions.copyStyle, !one], [t('Paste style'), '', actions.pasteStyle, !chosen.length || !styleClip], null,
        [t('Bring to front'), ']', () => layer(true), !chosen.length], [t('Send to back'), '[', () => layer(false), !chosen.length], [one?.locked ? t('Unlock') : t('Lock'), 'L', actions.lock, !chosen.length], [t('Hide'), '', actions.hide, !chosen.length], null,
        [t('Delete'), '⌫', remove, !free.length] ] as ([string, string, () => unknown, boolean] | null)[]).map((x, i) => x ? <button key={i} type="button" role="menuitem" disabled={x[3]} onClick={x[2]}><span>{x[0]}</span><kbd>{x[1]}</kbd></button> : <hr key={i} />)}</div>}
      {library && <Library onClose={() => setLibrary(false)} onPick={(src) => { add('image', undefined, { src }); setLibrary(false) }} />}
      {panel === 'help' && <Help onClose={() => setPanel(null)} />}
      {panel === 'history' && can('design') !== undefined && <Versions page={page.id} onClose={() => setPanel(null)} onPick={(v) => { remember('', { blocks: live.current, look }); setBlocks(v.blocks); setLook(v.look); setSel([]); setPanel(null); toast(t('Version loaded. Save to keep it, or undo.')) }} />}
    </div>
  )
}

const num = (n: number) => number(Math.round(n * 100) / 100)
/** How far things move each time, like in Roblox Studio. */
function StepPicker({ step, onChange }: { step: number; onChange: (n: number) => void }) {
  const [open, set] = useState(false), [text, setText] = useState(number(step)), box = useRef<HTMLDivElement>(null)
  useEffect(() => setText(number(step)), [step])
  useEffect(() => { if (!open) return; const out = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) set(false) }; addEventListener('pointerdown', out, true); addEventListener('keydown', out, true); return () => { removeEventListener('pointerdown', out, true); removeEventListener('keydown', out, true) } }, [open])
  const type = (s: string) => { setText(s); const n = Number(s.replace(',', '.')); if (s.trim() && Number.isFinite(n) && n >= 0) onChange(n) }
  return <div className="step-picker" ref={box}><button type="button" className="zoom" aria-expanded={open} title={t('How much things move each time')} onClick={() => set(!open)}><Magnet size={16} aria-hidden className={step ? '' : 'faint-icon'} />{step ? (step === 1 ? t('1 stud') : t('{n} studs', { n: number(step) })) : t('Free')}</button>
    {open && <div className="popover up step-pop"><label htmlFor="studs">{t('Move and resize every')}</label><div className="row"><input id="studs" inputMode="decimal" autoFocus value={text} onFocus={(e) => e.target.select()} onChange={(e) => type(e.target.value)} onBlur={() => setText(number(step))} onKeyDown={(e) => { if (e.key === 'Enter') set(false); const d = { ArrowUp: 0.1, ArrowDown: -0.1 }[e.key]; if (d) { e.preventDefault(); onChange(Math.max(0, tidy(step + d))) } }} /><span>{t('studs')}</span></div>
      <div className="chips">{[0, 0.1, 0.25, 0.5, 1, 2].map((n) => <button type="button" key={n} aria-pressed={n === step} onClick={() => onChange(n)}>{number(n)}</button>)}</div>
      <small className="muted">{step ? t('One stud is one square of the canvas. With 0 nothing holds the blocks.') : t('Blocks go exactly where you leave them. The arrow keys move them one pixel.')}</small></div>}</div>
}

function Editing({ ids }: { ids: number[] }) {
  const people = useData<Person[]>('/people'), who = (people.data ?? []).filter((p) => ids.includes(p.id))
  return who.length ? <><hr /><span className="row tight editing" title={t('{who} is editing this section too', { who: who.map((p) => p.displayName).join(', ') })}>{who.map((p) => <Avatar key={p.id} p={p} size={26} />)}</span></> : null
}

/** What is on the canvas, the top one first. */
function Layers({ blocks, sel, name, select, commit }: { blocks: Block[]; sel: string[]; name: (b: Block) => string; select: (id: string, more: boolean) => void; commit: (b: Block[], key?: string) => void }) {
  const [drag, setDrag] = useState<string | null>(null), [rename, setRename] = useState<string | null>(null), list = [...blocks].reverse()
  const set = (id: string, x: Partial<Block>) => commit(blocks.map((b) => (b.id === id ? { ...b, ...x } : b)))
  if (!list.length) return <Empty>{t('The canvas is empty.')}</Empty>
  return <ul className="layers">{list.map((b) => { const I = SPECS[b.type].icon; return (
    <li key={b.id} className={`${sel.includes(b.id) ? 'on' : ''} ${b.hidden ? 'off' : ''} ${drag === b.id ? 'dragging' : ''}`} draggable={rename !== b.id} onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/layer', b.id); setDrag(b.id) }} onDragEnd={() => setDrag(null)}
      onDragOver={(e) => { if (!drag) return; e.preventDefault(); if (drag === b.id) return; const n = [...blocks], from = n.findIndex((x) => x.id === drag), to = n.findIndex((x) => x.id === b.id); n.splice(to, 0, ...n.splice(from, 1)); commit(n, 'layers') }}>
      <GripVertical size={14} className="muted" aria-hidden /><I size={16} strokeWidth={1.8} aria-hidden />
      {rename === b.id ? <input autoFocus aria-label={t('Name')} defaultValue={name(b)} maxLength={60} onBlur={(e) => { set(b.id, { name: e.target.value.trim() || undefined }); setRename(null) }} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); if (e.key === 'Escape') setRename(null) }} />
        : <button type="button" className="clip" onClick={(e) => select(b.id, e.shiftKey || e.metaKey || e.ctrlKey)} onDoubleClick={() => setRename(b.id)} title={t('Double-click to rename')}>{name(b)}</button>}
      <IconButton label={b.locked ? t('Unlock') : t('Lock')} className={b.locked ? '' : 'faint'} onClick={() => set(b.id, { locked: !b.locked || undefined })}>{b.locked ? <Lock size={14} /> : <LockOpen size={14} />}</IconButton>
      <IconButton label={b.hidden ? t('Show') : t('Hide')} className={b.hidden ? '' : 'faint'} onClick={() => set(b.id, { hidden: !b.hidden || undefined })}>{b.hidden ? <EyeOff size={14} /> : <Eye size={14} />}</IconButton>
    </li>) })}</ul>
}

/** Order and visibility on phones, where blocks go one under another. */
function PhonePanel({ blocks, name, commit }: { blocks: Block[]; name: (b: Block) => string; commit: (b: Block[], key?: string) => void }) {
  const groups = useMemo(() => stacks(blocks.map((b) => ({ ...b, phone: { ...b.phone, hide: undefined } }))), [blocks]), title = (g: Block[]) => name(g.find((b) => b.type === 'text' && b.props.heading) ?? g.find((b) => b.type === 'text') ?? g.at(-1)!)
  const off = (g: Block[]) => g.every((b) => blocks.find((x) => x.id === b.id)?.phone?.hide)
  return <div className="phone-panel"><h2>{t('On phones')}</h2><p className="muted small-text">{t('Blocks go one under another, and the ones that overlap stay together. Change the order or hide what is not needed.')}</p>
    <Reorder items={groups.map((g) => ({ key: g[0].id, g }))} onChange={(list) => { const order = new Map(list.flatMap((x, i) => x.g.map((b) => [b.id, i] as const))); commit(blocks.map((b) => (order.has(b.id) ? { ...b, phone: { ...b.phone, order: order.get(b.id)! } } : b)), 'phone') }}>
      {({ g }) => <><span className={`clip grow-1 ${off(g) ? 'muted' : ''}`}>{title(g)}</span><IconButton label={off(g) ? t('Show') : t('Hide')} onClick={() => { const ids = g.map((b) => b.id), hide = !off(g) || undefined; commit(blocks.map((b) => (ids.includes(b.id) ? { ...b, phone: { ...b.phone, hide } } : b))) }}>{off(g) ? <EyeOff size={16} /> : <Eye size={16} />}</IconButton></>}</Reorder>
    <Button small kind="quiet" onClick={() => commit(blocks.map(({ phone, ...b }) => b))}>{t('Back to the automatic order')}</Button></div>
}

function Versions({ page, onClose, onPick }: { page: string; onClose: () => void; onPick: (v: Snap) => void }) {
  const data = useData<(Snap & { id: number; person: Person; at: number })[]>(`/pages/${page}/versions`)
  return <Dialog wide title={t('Earlier versions')} onClose={onClose}>{!data.data ? data.error ? <p>{data.error}</p> : <Loading /> : data.data.length ? <div className="versions">{data.data.map((v, i) => <button type="button" key={v.id} onClick={() => onPick(v)}><Thumb blocks={v.blocks} /><span className="row"><Avatar p={v.person} size={26} /><span><b>{i ? ago(v.at) : t('Now')}</b><small>{v.person.displayName}</small></span></span></button>)}</div> : <Empty>{t('Versions appear here every time someone saves.')}</Empty>}</Dialog>
}

function Help({ onClose }: { onClose: () => void }) {
  const list: [string, string][] = [[t('Select several'), `⇧ ${t('click')}`], [t('Select everything'), `${cmd} A`], [t('Copy, cut and paste'), `${cmd} C / X / V`], [t('Duplicate'), `${cmd} D`], [t('Drag a copy'), `Alt ${t('drag')}`], [t('Move'), '← ↑ → ↓'], [t('Move without a step'), `${cmd} ${t('drag')}`], [t('Turn the step on or off'), 'G'], [t('Resize'), '⇧ ← ↑ → ↓'], [t('Undo and redo'), `${cmd} Z / ⇧ Z`], [t('Bring to front or send to back'), '] / ['], [t('Lock'), 'L'], [t('Write on a text'), '↵'], [t('Delete'), '⌫'], [t('Stop selecting'), 'Esc'], [t('This list'), '?']]
  return <Dialog title={t('Shortcuts')} onClose={onClose}><dl className="keys">{list.map(([l, k]) => <div key={l}><dt>{l}</dt><dd><kbd>{k}</kbd></dd></div>)}</dl></Dialog>
}
