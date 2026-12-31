import { Suspense, useRef, useSyncExternalStore, type CSSProperties } from 'react'
import { COLS, type Block, type PageLook } from '../../shared/types.ts'
import { SPECS } from './blocks/index.tsx'
import { useFit } from './fit.ts'
import { Skeleton } from './ui.tsx'
import { fontCss, onColor, picture, readable, SHADOWS } from './theme.ts'

export const ROW = 26

export function frameStyle(b: Block): CSSProperties {
  const s = b.style, fill = s.fill ?? 'card'
  const bg = { card: 'var(--surface)', none: 'transparent', accent: 'var(--accent)', ink: '#1B2A35', custom: s.color ?? 'var(--surface)', image: 'var(--soft)', gradient: '' }[fill]
  const auto = { card: undefined, none: undefined, accent: 'var(--on-accent)', ink: '#FFFFFF', custom: s.color ? onColor(s.color) : undefined, image: (s.dim ?? 0) > 25 ? '#FFFFFF' : undefined, gradient: onColor(s.color ?? '#0D69AC') }[fill]
  const card = fill === 'card' && b.type !== 'text' && b.type !== 'image'
  const out: Record<string, unknown> = {
    backgroundColor: bg || undefined, color: s.text === 'on-accent' ? 'var(--on-accent)' : s.text ?? auto,
    borderRadius: s.radius, opacity: s.opacity !== undefined ? s.opacity / 100 : undefined,
    border: s.borderWidth ? `${s.borderWidth}px solid ${s.borderColor ?? 'var(--line-strong)'}` : card && s.borderWidth === undefined ? 'var(--card-border) solid var(--line-strong)' : undefined,
    boxShadow: s.shadow ? SHADOWS[s.shadow] : card ? 'var(--card-shadow)' : undefined, rotate: s.rotate ? `${s.rotate}deg` : undefined, fontFamily: s.font ? fontCss(s.font) : undefined,
  }
  if (fill === 'gradient') out.backgroundImage = `linear-gradient(${s.angle ?? 120}deg, ${s.color ?? '#0D69AC'}, ${s.color2 ?? '#6B327C'})`
  if (fill === 'image' && s.image) Object.assign(out, picture(s.image, s.dim, s.fit))
  if (s.padding !== undefined) out['--pad'] = `${s.padding}px`
  if (s.titleSize) out['--title'] = `${s.titleSize}px`
  if (s.font) out['--heading'] = fontCss(s.font)
  if (s.accent) Object.assign(out, { '--accent': s.accent, '--on-accent': onColor(s.accent), '--button': s.accent, '--on-button': onColor(s.accent), '--accent-ink': readable(s.accent, document.documentElement.dataset.mode === 'dark' ? '#1B2630' : '#FFFFFF') })
  return out as CSSProperties
}
export function BlockView({ block }: { block: Block }) {
  const View = SPECS[block.type].view
  return <div className={`frame ${block.type} fill-${block.style.fill ?? 'card'}`} style={frameStyle(block)}><Suspense fallback={<div className="panel"><Skeleton rows={3} /></div>}><View block={block} /></Suspense></div>
}
/** The squares a block touches, and margins for the part of the first and last ones it leaves free. */
export function place({ x, y, w, h }: Pick<Block, 'x' | 'y' | 'w' | 'h'>): CSSProperties {
  const e = 0.0005, x0 = Math.floor(x + e), x1 = Math.ceil(x + w - e), y0 = Math.floor(y + e), y1 = Math.ceil(y + h - e), side = (n: number) => (n > e ? `${(n / (x1 - x0)) * 100}%` : 0), px = (n: number) => (n > e ? n * ROW : 0)
  return { gridColumn: `${x0 + 1} / span ${x1 - x0}`, gridRow: `${y0 + 1} / span ${y1 - y0}`, marginLeft: side(x - x0), marginRight: side(x1 - x - w), marginTop: px(y - y0), marginBottom: px(y1 - y - h) }
}

// Blocks placed by hand can overlap by a hair: that is not being one on top of the other.
const hit = (a: Block, b: Block) => Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.3 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.3
/** On phones, blocks that touch each other on the canvas stay together and everything else is stacked in reading order. */
export function stacks(blocks: Block[]): Block[][] {
  const left = blocks.filter((b) => !b.hidden && !b.phone?.hide), out: Block[][] = []
  while (left.length) {
    const group = [left.shift()!]
    for (let i = 0; i < group.length; i++) for (let j = left.length - 1; j >= 0; j--) if (hit(group[i], left[j])) group.push(...left.splice(j, 1))
    out.push(group.sort((a, b) => a.y - b.y || a.x - b.x))
  }
  const top = (g: Block[]) => Math.min(...g.map((b) => b.y)), side = (g: Block[]) => Math.min(...g.map((b) => b.x))
  const natural = out.sort((a, b) => top(a) - top(b) || side(a) - side(b))
  // Blocks added after choosing an order go where they would naturally fall.
  const rank = new Map(natural.map((g, i) => [g, Math.min(...g.map((b) => b.phone?.order ?? Infinity)) === Infinity ? i + 0.5 : Math.min(...g.map((b) => b.phone?.order ?? Infinity))]))
  return natural.sort((a, b) => rank.get(a)! - rank.get(b)!)
}
const backdrop = (b: Block) => b.type === 'shape' || b.type === 'image'

export const lookStyle = (l: PageLook): CSSProperties => ({ backgroundColor: l.color, ...(l.image ? { ...picture(l.image, l.dim, l.fit), backgroundAttachment: 'fixed' } : {}) })

export function PhoneCanvas({ blocks }: { blocks: Block[] }) {
  return <div className="phone-only">
      {stacks(blocks).map((g) => {
        if (g.length === 1) return <div key={g[0].id} className={g[0].type === 'stat' && g[0].w <= COLS / 2 ? 'half' : ''} style={backdrop(g[0]) ? { height: g[0].h * ROW } : undefined}><BlockView block={g[0]} /></div>
        const back = g.filter(backdrop), front = g.filter((b) => !backdrop(b))
        return <div key={g[0].id} className="stack" style={front.length ? undefined : { height: Math.max(...back.map((b) => b.h)) * ROW }}>{back.map((b) => <div key={b.id} className="stack-back"><BlockView block={b} /></div>)}<div className="stack-front">{front.map((b) => <BlockView key={b.id} block={b} />)}</div></div>
      })}
    </div>
}

/** The finished section. Blocks marked "grow" push down whatever is below them. */
const phone = matchMedia('(max-width: 860px)')
export function Canvas({ blocks, width, exact }: { blocks: Block[]; width?: number; exact?: boolean }) {
  const ref = useRef<HTMLDivElement>(null)
  // Only one of the two versions exists at a time, so forms and lists are never duplicated.
  const small = useSyncExternalStore((f) => { phone.addEventListener('change', f); return () => phone.removeEventListener('change', f) }, () => phone.matches)
  useFit(ref, blocks, ROW, !small && !exact)
  return <>
    {!small && <div ref={ref} className="canvas wide-only" style={{ '--row': `${ROW}px`, maxWidth: width } as CSSProperties}>
      {blocks.filter((b) => !b.hidden).map((b) => <div key={b.id} data-id={b.id} className={b.props.grow || b.type === 'text' ? 'cell grow' : 'cell'} style={place(b)}><BlockView block={b} /></div>)}
    </div>}
    {small && <PhoneCanvas blocks={blocks} />}
  </>
}

/** A tiny drawing of a layout, for pickers. */
export function Thumb({ blocks }: { blocks: Pick<Block, 'type' | 'x' | 'y' | 'w' | 'h' | 'style' | 'props'>[] }) {
  return <svg className="thumb" viewBox="0 0 48 30" aria-hidden>
    {blocks.map((b, i) => {
      const x = b.x * 2 + 0.4, y = b.y * 1.35 + 0.4, w = b.w * 2 - 0.8, h = b.h * 1.35 - 0.8
      if (b.type === 'text') return <rect key={i} x={x} y={y + h / 4} width={Math.min(w, 6 + String(b.props.text).length * 0.6)} height={Math.max(0.9, (b.props.size ?? 16) / 18)} rx=".4" fill={b.style.text ? 'var(--on-accent)' : 'var(--ink)'} opacity={b.props.heading ? 0.85 : 0.35} />
      const strong = b.style.fill === 'accent' || b.style.fill === 'ink'
      return <g key={i}><rect x={x} y={y} width={w} height={h} rx="1" fill={b.style.fill === 'accent' ? 'var(--accent)' : b.style.fill === 'ink' ? '#1B2A35' : 'var(--thumb)'} />{!strong && Array.from({ length: Math.min(5, Math.floor(h / 2.6)) }, (_, k) => <rect key={k} x={x + 1.4} y={y + 1.6 + k * 2.4} width={(w - 2.8) * (k ? 0.85 - (k % 3) * 0.12 : 0.4)} height=".8" rx=".4" fill="var(--ink)" opacity={k ? 0.18 : 0.4} />)}</g>
    })}
  </svg>
}
