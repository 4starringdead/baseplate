import { createContext, useContext, useState, type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointer, type ReactNode } from 'react'
import { useLocation } from 'wouter'
import { SlidersHorizontal } from 'lucide-react'
import { problem, visible, type Answers } from '../../shared/forms.ts'
import { ready, sticksOut, EMPTY_FRAME, type Extra, type MiniForm, type MiniId, type MiniPic, type Ready } from '../../shared/mini.ts'
import { refreshAll, useWs } from './api.ts'
import { Ask } from './blocks/forms.tsx'
import { Md } from './blocks/team.tsx'
import { isoDate, t } from './i18n.ts'
import { fontCss, onColor, readable } from './theme.ts'
import { Button, Dialog, IconButton, Long, Select, Text, toast } from './ui.tsx'

/** Props shared by every small form. With preview it is only drawn, to see it while it is being edited. */
export type MiniProps = { preview?: MiniForm }
export function useMini(id: MiniId, preview?: MiniForm) { const { ws } = useWs(); return ready(id, preview ?? ws.dialogs[id], t) }

/** One of our texts: written freely, or chosen from a list if the company gave one. */
export function MiniText({ f, value, onChange, long, max }: { f: Ready; value: string; onChange: (v: string) => void; long?: boolean; max?: number }) {
  const label = f.required || f.own?.fixed ? f.label : `${f.label} (${t('optional')})`
  if (f.options.length) return <Select label={label} hint={f.help || undefined} value={value} onChange={onChange} options={[['', t('Choose one')], ...[...new Set([...(value && !f.options.includes(value) ? [value] : []), ...f.options])].map((o): [string, string] => [o, o])]} />
  return long ? <Long label={label} hint={f.help || undefined} rows={4} value={value} placeholder={f.placeholder} onChange={onChange} /> : <Text label={label} hint={f.help || undefined} value={value} maxLength={max} placeholder={f.placeholder} onChange={onChange} />
}

/** While a form is being edited its pictures can be dragged on the preview. */
export const PicsCtx = createContext<{ on: string; pick: (id: string) => void; move: (id: string, x: Partial<MiniPic>) => void; /** Room left on each side while dragging, so the form stays still. */ hold: [number, number] | null; setHold: (x: [number, number] | null) => void } | null>(null)
const round = (n: number) => Math.round(n * 10) / 10
function Pic({ p, room }: { p: MiniPic; room: [number, number] }) {
  const edit = useContext(PicsCtx), up = p.side === 'top' ? 1 : -1
  const style: CSSProperties = { left: `${p.x}%`, [p.side]: `${p.y}cqw`, width: `${p.w}cqw`, zIndex: p.behind ? -1 : 2, translate: `-50% ${-100 * up}%`, rotate: p.turn ? `${p.turn}deg` : undefined }
  const img = <img src={p.url} alt="" draggable={false} style={p.flip ? { scale: '-1 1' } : undefined} />
  if (!edit) return <span className="pic" style={style} aria-hidden>{img}</span>
  const drag = (e: ReactPointer, size: boolean) => {
    if (e.button !== 0) return
    e.preventDefault(); e.stopPropagation(); edit.pick(p.id)
    const el = e.currentTarget as HTMLElement, w = el.closest('.deco')!.getBoundingClientRect().width / 100, x0 = e.clientX, y0 = e.clientY
    el.setPointerCapture(e.pointerId); edit.setHold(room)
    const go = (v: PointerEvent) => { const dx = (v.clientX - x0) / w, dy = (v.clientY - y0) / w; edit.move(p.id, size ? { w: round(Math.min(200, Math.max(3, p.w + dx * 2))) } : { x: round(Math.min(140, Math.max(-40, p.x + dx))), y: round(Math.min(200, Math.max(-60, p.y + dy * up))) }) }
    const stop = () => { edit.setHold(null); el.removeEventListener('pointermove', go); el.removeEventListener('pointerup', stop); el.removeEventListener('pointercancel', stop) }
    el.addEventListener('pointermove', go); el.addEventListener('pointerup', stop); el.addEventListener('pointercancel', stop)
  }
  const keys = (e: KeyboardEvent) => { const d = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[e.key]; if (d) { e.preventDefault(); edit.move(p.id, { x: p.x + d[0], y: p.y + d[1] * up }) } }
  return <span className={`pic movable ${edit.on === p.id ? 'on' : ''}`} style={style} role="button" tabIndex={0} aria-label={t('Image. Drag it or move it with the arrow keys.')} onFocus={() => edit.pick(p.id)} onKeyDown={keys} onPointerDown={(e) => drag(e, false)}>{img}{edit.on === p.id && <i onPointerDown={(e) => drag(e, true)} />}</span>
}
/** Colors of the form, as the variables everything inside already uses. */
export function frameStyle(m: Pick<MiniForm, 'color' | 'frame'>): CSSProperties {
  const f = m.frame ?? EMPTY_FRAME, mix = (n: number) => `color-mix(in srgb, var(--ink) ${n}%, var(--panel))`
  return { ...(f.bg ? { '--panel': f.bg } : { '--panel': 'var(--surface)' }), ...(f.ink || f.bg ? { '--ink': f.ink || onColor(f.bg), '--text': f.ink || onColor(f.bg), '--muted': mix(68), '--soft': mix(9), '--line': mix(14), '--line-strong': f.border || mix(28), color: 'var(--ink)' } : {}), ...(f.box || f.bg ? { '--surface': f.box || f.bg } : {}),
    ...(f.font ? { '--heading': fontCss(f.font), '--body': fontCss(f.font), fontFamily: 'var(--body)' } : {}), ...(f.radius >= 0 ? { '--panel-r': `${f.radius}px` } : {}), ...(f.borderW ? { '--panel-border': `${f.borderW}px solid ${f.border || 'var(--ink)'}` } : {}), ...(f.outlineW ? { '--panel-out': `0 0 0 ${f.outlineW}px ${f.outline || '#1B0F0A'}` } : {}), ...(f.space ? { '--panel-top': `${f.space}cqw` } : {}),
    ...(m.color ? { '--accent': m.color, '--on-accent': onColor(m.color), '--button': m.color, '--on-button': onColor(m.color), '--accent-ink': f.bg ? readable(m.color, f.bg) : m.color } : {}) } as CSSProperties
}
/** The panel of a form with its colors, and its pictures around it. */
const Deco = ({ m, children }: { m: Pick<MiniForm, 'color' | 'frame' | 'pics'>; children: ReactNode }) => {
  const room = useContext(PicsCtx)?.hold ?? [sticksOut(m.pics, 'top'), sticksOut(m.pics, 'bottom')] as [number, number]
  return <div className="deco" style={frameStyle(m)}><div className="deco-in" style={{ '--up': `${room[0]}cqw`, '--down': `${room[1]}cqw` } as CSSProperties}><div className="deco-panel">{children}{m.pics?.map((p) => <Pic key={p.id} p={p} room={room} />)}</div></div></div>
}

type Props = MiniProps & {
  id: MiniId; title?: string; name?: string; button?: string; ok?: boolean
  /** How each of our fields is drawn, and the texts among them, to know if a required one is empty. */
  fields: Record<string, (f: Ready) => ReactNode>; texts?: Record<string, string>
  start?: Extra[]; left?: ReactNode; inline?: boolean; onSend: (extra: Answers) => Promise<unknown>; onClose: () => void
}
export function Mini({ id, preview, title, name = '', button, ok = true, fields, texts = {}, start, left, inline, onSend, onClose }: Props) {
  const { ws, can } = useWs(), [, go] = useLocation(), m = useMini(id, preview), saved = preview ?? ws.dialogs[id]
  const [answers, set] = useState<Answers>(() => Object.fromEntries((start ?? []).map((x) => [x.id, x.value]))), [errors, setErrors] = useState<Record<string, string>>({})
  const asked = new Set(visible(m.fields.flatMap((f) => (f.q ? [f.q] : [])), answers).map((q) => q.id)), shown = m.fields.filter((f) => !f.hidden && (!f.q || asked.has(f.id)))
  const full = shown.every((f) => !f.required || !(f.id in texts) || texts[f.id].trim())
  const submit = async () => {
    const wrong = Object.fromEntries(shown.flatMap((f) => { const p = f.q && problem(f.q, answers[f.id]); return p ? [[f.id, p]] : [] }))
    setErrors(wrong)
    if (Object.keys(wrong).length) { setTimeout(() => document.querySelector<HTMLElement>(`[data-q="${Object.keys(wrong)[0]}"] :is(input,textarea,select,button)`)?.focus()); return }
    await onSend(answers); set({}); refreshAll(); toast(m.done); onClose()
  }
  const says = (saved?.title || title || m.title).replaceAll('{name}', name)
  const body = <div className="mini-body">
    {m.image && <img className="mini-cover" src={m.image} alt="" />}{m.text && <Md>{m.text}</Md>}
    <div className="mini-fields">{shown.map((f) => <div key={f.id} className={f.half ? 'half' : ''}>{f.q ? <Ask f={f.q} value={answers[f.id]} error={errors[f.id] ?? ''} onChange={(v) => { set({ ...answers, [f.id]: v }); if (errors[f.id]) setErrors({ ...errors, [f.id]: '' }) }} /> : fields[f.id]?.(f)}</div>)}</div>
    <div className={left ? 'row between' : 'row end'}>{left}<Button kind="main" disabled={!preview && (!ok || !full)} onClick={submit}>{saved?.button || button || m.button}</Button></div>
  </div>
  if (preview) return <Deco m={m}><div className="dialog-in mini-frame" inert><header><h2>{says}</h2></header>{body}</div></Deco>
  if (inline) return <div style={m.color ? frameStyle({ color: m.color }) : undefined}>{body}</div>
  return <Dialog title={says} onClose={onClose} around={(panel) => <Deco m={m}>{panel}</Deco>} tool={can('forms.manage') && !ws.me.viewing && <IconButton label={t('Customize this form')} onClick={() => { onClose(); go(`/c/${ws.id}/settings/small-forms#${id}`) }}><SlidersHorizontal size={18} /></IconButton>}>{body}</Dialog>
}

/** What was answered to the company's own questions. */
export const Extras = ({ x }: { x?: Extra[] }) => (x?.length ? <dl className="extras">{x.map((e) => <div key={e.id}><dt>{e.label}</dt><dd>{Array.isArray(e.value) ? e.value.join(', ') : e.type === 'agree' ? t('Yes') : e.type === 'date' ? isoDate(e.value) : e.type === 'link' ? <a href={e.value} target="_blank" rel="noopener noreferrer">{e.value}</a> : e.value}</dd></div>)}</dl> : null)
