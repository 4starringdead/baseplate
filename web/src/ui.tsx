import { useEffect, useId, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Check, Copy, GripVertical, ImageUp, LoaderCircle, Plus, RotateCcw, Trash2, X } from 'lucide-react'
import { FONTS, type Person, type Role } from '../../shared/types.ts'
import { ICONS, Icon } from './icons.tsx'
import { t } from './i18n.ts'
import { call, useWs } from './api.ts'
import { BRICKS, fontCss } from './theme.ts'

// ---- Messages at the bottom of the screen ----
type Toast = { id: number; text: string; bad?: boolean }
let push: (t: Toast) => void = () => {}
export const toast = (text: string, bad = false) => push({ id: Date.now() + Math.random(), text, bad })
export function Toasts() {
  const [items, set] = useState<Toast[]>([])
  push = (x) => { set((s) => [...s.slice(-2), x]); setTimeout(() => set((s) => s.filter((y) => y.id !== x.id)), x.bad ? 7000 : 3000) }
  return <div className="toasts" role="status">{items.map((x) => <div key={x.id} className={x.bad ? 'toast bad' : 'toast'}>{x.bad ? <X size={17} /> : <Check size={17} />}{x.text}</div>)}</div>
}

// ---- Questions before something that can't be undone ----
type Question = { text: string; action: string; safe?: boolean; done: (yes: boolean) => void }
let askNow: (q: Question) => void = () => {}
/** Resolves to true if the person accepts. The button says exactly what will happen. */
export const ask = (text: string, action = t('Delete'), safe = false) => new Promise<boolean>((done) => askNow({ text, action, safe, done }))
export function Asker() {
  const [q, set] = useState<Question | null>(null)
  askNow = set
  if (!q) return null
  const end = (yes: boolean) => { q.done(yes); set(null) }
  return <Dialog title={q.action} onClose={() => end(false)}><p>{q.text}</p><div className="row end"><Button autoFocus onClick={() => end(false)}>{t('Cancel')}</Button><Button kind={q.safe ? 'main' : 'danger'} onClick={() => end(true)}>{q.action}</Button></div></Dialog>
}

type BtnProps = ButtonHTMLAttributes<HTMLButtonElement> & { kind?: 'main' | 'soft' | 'quiet' | 'danger'; small?: boolean }
/** While the click handler's promise runs the button waits, and errors become a message. */
export function Button({ kind = 'soft', small, onClick, children, disabled, className = '', ...rest }: BtnProps) {
  const [busy, set] = useState(false)
  const live = useRef(true)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  return (
    <button type="button" {...rest} disabled={disabled || busy} className={`btn ${kind} ${small ? 'small' : ''} ${className}`}
      onClick={async (e) => { const r = onClick?.(e) as unknown; if (r instanceof Promise) { set(true); try { await r } catch (x) { toast((x as Error).message, true) } finally { if (live.current) set(false) } } }}>
      {busy && <LoaderCircle size={16} className="spin" />}{children}
    </button>
  )
}
export const IconButton = ({ label, children, className = '', ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) =>
  <button type="button" {...rest} className={`icon-btn ${className}`} aria-label={label} title={label}>{children}</button>

export function Dialog({ title, onClose, children, wide, tool, around }: { title: string; onClose: () => void; children: ReactNode; wide?: boolean; tool?: ReactNode; /** Draws something around the panel, which stops being the dialog itself. */ around?: (panel: ReactNode) => ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => { ref.current?.showModal() }, [])
  const panel = <div className="dialog-in"><header><h2>{title}</h2><span className="row tight">{tool}<IconButton label={t('Close')} onClick={onClose}><X size={19} /></IconButton></span></header>{children}</div>
  return (
    <dialog ref={ref} className={`dialog ${wide ? 'wide' : ''} ${around ? 'bare' : ''}`} aria-label={title} onCancel={(e) => { e.preventDefault(); onClose() }} onMouseDown={(e) => { if (e.target === ref.current || (e.target as HTMLElement).closest('.dialog') === ref.current && !(e.target as HTMLElement).closest('.dialog-in')) onClose() }}>
      {around ? around(panel) : panel}
    </dialog>
  )
}
export function Field({ label, hint, children }: { label: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId()
  return <div className="field"><label htmlFor={id}>{label}</label>{children(id)}{hint && <small>{hint}</small>}</div>
}
export const Text = ({ label, hint, value, onChange, type = 'text', ...rest }: { label: string; hint?: string; value: string | number; onChange: (v: string) => void; type?: string; placeholder?: string; min?: number; max?: number; step?: string; autoFocus?: boolean; maxLength?: number }) =>
  <Field label={label} hint={hint}>{(id) => <input id={id} type={type} value={value} onChange={(e) => onChange(e.target.value)} {...rest} />}</Field>
export const Long = ({ label, hint, value, onChange, rows = 4, placeholder }: { label: string; hint?: string; value: string; onChange: (v: string) => void; rows?: number; placeholder?: string }) =>
  <Field label={label} hint={hint}>{(id) => <textarea id={id} rows={rows} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />}</Field>
export const Select = ({ label, hint, value, onChange, options }: { label: string; hint?: string; value: string; onChange: (v: string) => void; options: [string, string][] }) =>
  <Field label={label} hint={hint}>{(id) => <select id={id} value={value} onChange={(e) => onChange(e.target.value)}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}</Field>
export const Toggle = ({ label, value, onChange }: { label: string; value: boolean; onChange: (v: boolean) => void }) =>
  <label className="toggle"><input type="checkbox" role="switch" checked={value} onChange={(e) => onChange(e.target.checked)} /><span>{label}</span></label>
export const Segments = ({ label, value, onChange, options }: { label: string; value: string; onChange: (v: string) => void; options: [string, ReactNode][] }) =>
  <fieldset className="field"><legend>{label}</legend><div className="segments">{options.map(([v, l]) => <button type="button" key={v} aria-pressed={v === value} onClick={() => onChange(v)}>{l}</button>)}</div></fieldset>
export const Slider = ({ label, value, onChange, min, max, unit = '' }: { label: string; value: number; onChange: (v: number) => void; min: number; max: number; unit?: string }) =>
  <Field label={label}>{(id) => <div className="row"><input id={id} type="range" min={min} max={max} value={value} onChange={(e) => onChange(+e.target.value)} /><output>{value}{unit}</output></div>}</Field>

export function ColorField({ label, value, onChange, swatches = BRICKS }: { label: string; value: string; onChange: (v: string) => void; swatches?: [string, string][] }) {
  const [text, set] = useState(value)
  useEffect(() => set(value), [value])
  return (
    <fieldset className="field"><legend>{label}</legend>
      <div className="swatches">
        {swatches.map(([n, c]) => <button type="button" key={c} style={{ background: c }} aria-label={t(n)} title={t(n)} aria-pressed={c.toUpperCase() === value.toUpperCase()} onClick={() => onChange(c)} />)}
        <span className="color-any"><input type="color" aria-label={t('Pick any color')} value={value} onChange={(e) => onChange(e.target.value.toUpperCase())} />
          <input value={text} aria-label={t('Color code')} maxLength={7} onChange={(e) => { set(e.target.value); if (/^#[0-9a-f]{6}$/i.test(e.target.value)) onChange(e.target.value.toUpperCase()) }} /></span>
      </div></fieldset>
  )
}

/** A color that can be left to the general look. */
export function MaybeColor({ label, value, fallback, onChange }: { label: string; value: string | undefined; fallback: string; onChange: (v: string) => void }) {
  return <div className="maybe-color"><label>{label}<input type="color" value={value || fallback} onChange={(e) => onChange(e.target.value.toUpperCase())} /></label><small>{value || t('Automatic')}</small>
    {value && <IconButton label={t('Back to automatic')} onClick={() => onChange('')}><RotateCcw size={15} /></IconButton>}</div>
}
export const Fold = ({ title, children, open }: { title: string; children: ReactNode; open?: boolean }) => <details className="fold-box" open={open}><summary>{title}</summary><div>{children}</div></details>

export async function upload(wid: string, file: File, kind: 'image' | 'font' = 'image') {
  const form = new FormData()
  form.append('kind', kind); form.append('file', file)
  return call<{ id: string; url: string }>(`/w/${wid}/upload`, 'POST', form)
}
const PICTURES = 'image/png,image/jpeg,image/gif,image/webp'
function UploadButton({ label, onDone, accept = PICTURES, kind = 'image', id, small }: { label: string; onDone: (r: { id: string; url: string }) => unknown; accept?: string; kind?: 'image' | 'font'; id?: string; small?: boolean }) {
  const { ws } = useWs(), [busy, set] = useState(false)
  return <label className={`btn soft ${small ? 'small' : ''}`}>{busy ? <LoaderCircle size={16} className="spin" /> : <ImageUp size={16} />}{label}
    <input id={id} type="file" accept={accept} multiple={kind === 'image' ? undefined : true} className="sr" onChange={async (e) => {
      const files = [...(e.target.files ?? [])]; e.target.value = ''
      set(true)
      try { for (const f of files) await onDone(await upload(ws.id, f, kind)) } catch (x) { toast((x as Error).message, true) } finally { set(false) }
    }} /></label>
}

/** Every picture of the company, to reuse, upload or link. */
export function Library({ onPick, onClose }: { onPick: (url: string) => void; onClose: () => void }) {
  const { ws, send } = useWs(), [items, set] = useState<{ id: string; name: string; url: string }[] | null>(null), [link, setLink] = useState('')
  const load = () => send('/media').then(set, (e) => { set([]); toast(e.message, true) })
  useEffect(() => { load() }, [ws.id])
  return <Dialog wide title={t('Images')} onClose={onClose}>
    <div className="row wrap"><UploadButton label={t('Upload image')} onDone={(r) => onPick(r.url)} />
      <form className="row grow-1" onSubmit={(e) => { e.preventDefault(); if (/^https?:\/\//.test(link)) onPick(link) }}><input aria-label={t('Address of an image')} placeholder={t('Or paste the address of an image')} value={link} onChange={(e) => setLink(e.target.value)} /><Button type="submit" disabled={!/^https?:\/\//.test(link)}>{t('Use')}</Button></form></div>
    {!items ? <Loading /> : items.length ? <div className="library">{items.map((m) => <div key={m.id}><button type="button" onClick={() => onPick(m.url)} aria-label={m.name}><img src={m.url} alt="" loading="lazy" /></button>
      <span><small>{m.name}</small><IconButton label={t('Delete image')} onClick={async () => { if (!(await ask(t('Delete this image? It disappears from every place that uses it.'), t('Delete image')))) return; await send(`/media/${m.id}`, 'DELETE'); load() }}><Trash2 size={15} /></IconButton></span></div>)}</div> : <Empty>{t('No images yet. Upload the first one.')}</Empty>}
  </Dialog>
}

export function ImageField({ label, value, onChange, hint }: { label: string; value: string; onChange: (v: string) => void; hint?: string }) {
  const { can } = useWs(), [open, set] = useState(false), text = value ? t('Change image') : t('Choose image')
  return (
    <Field label={label} hint={hint}>{(id) => (
      <div className="image-field">
        {value && <img src={value} alt="" />}
        {can('design') || can('look') || can('forms.manage') ? <Button id={id} small onClick={() => set(true)}><ImageUp size={16} />{text}</Button> : <UploadButton id={id} small label={text} onDone={(r) => onChange(r.url)} />}
        {value && <Button small kind="quiet" onClick={() => onChange('')}>{t('Remove')}</Button>}
        {open && <Library onClose={() => set(false)} onPick={(v) => { onChange(v); set(false) }} />}
      </div>)}</Field>
  )
}

/** Built-in and uploaded fonts, each one shown in its own letters. `inherit` adds the option of following the general look. */
export function FontField({ label, value, onChange, inherit }: { label: string; value: string; onChange: (v: string) => void; inherit?: boolean }) {
  const { ws } = useWs(), [open, set] = useState(false)
  return <Field label={label}>{(id) => <div className="row"><select id={id} value={value} style={{ fontFamily: value ? fontCss(value) : undefined }} onChange={(e) => onChange(e.target.value)}>
    {inherit && <option value="">{t('Same as the rest')}</option>}
    {ws.fonts.length > 0 && <optgroup label={t('Your fonts')}>{ws.fonts.map((f) => <option key={f.id} value={'custom:' + f.id} style={{ fontFamily: fontCss('custom:' + f.id) }}>{f.name}</option>)}</optgroup>}
    <optgroup label={t('Included')}>{Object.entries(FONTS).map(([k, f]) => <option key={k} value={k} style={{ fontFamily: f.css }}>{f.label}</option>)}</optgroup></select>
    <IconButton label={t('Add your own font')} className="boxed" onClick={() => set(true)}><Plus size={18} /></IconButton>
    {open && <Dialog title={t('Your fonts')} onClose={() => set(false)}><Fonts onAdded={(k) => { onChange(k) }} /></Dialog>}</div>}</Field>
}
export function Fonts({ onAdded }: { onAdded?: (key: string) => void }) {
  const { ws, send, reload } = useWs()
  return <>
    <p className="muted">{t('Upload WOFF2, WOFF, TTF or OTF files. Check that the license lets you use the font on a website.')}</p>
    {ws.fonts.length > 0 && <ul className="fonts">{ws.fonts.map((f) => <li key={f.id}><div><input aria-label={t('Font name')} defaultValue={f.name} maxLength={80} onBlur={async (e) => { const name = e.target.value.trim(); if (name && name !== f.name) { await send(`/media/${f.id}`, 'PATCH', { name }); await reload() } }} /><p style={{ fontFamily: fontCss('custom:' + f.id) }}>{t('The quick brown fox jumps over 1234567890')}</p></div>
      <IconButton label={t('Delete font')} onClick={async () => { if (!(await ask(t('Delete this font? Texts that use it go back to a basic one.'), t('Delete font')))) return; await send(`/media/${f.id}`, 'DELETE'); await reload() }}><Trash2 size={17} /></IconButton></li>)}</ul>}
    <UploadButton kind="font" accept=".woff2,.woff,.ttf,.otf" label={t('Upload font')} onDone={async (r) => { await reload(); onAdded?.('custom:' + r.id); toast(t('Font added')) }} />
  </>
}

export function IconPicker({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [open, set] = useState(false), [library, setLibrary] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const out = (e: Event) => { if (!box.current?.contains(e.target as Node)) set(false) }
    addEventListener('pointerdown', out)
    return () => removeEventListener('pointerdown', out)
  }, [open])
  return (
    <div className="icon-picker" ref={box} onKeyDown={(e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); e.preventDefault(); set(false) } }}>
      <IconButton label={t('Change icon')} className="boxed" aria-expanded={open} onClick={() => set(!open)}><Icon name={value} /></IconButton>
      {open && <div className="popover icons"><Button small className="own-icon" onClick={() => { set(false); setLibrary(true) }}><ImageUp size={16} />{t('Use my own image')}</Button>{Object.keys(ICONS).map((n) => <IconButton key={n} label={n} aria-pressed={n === value} onClick={() => { onChange(n); set(false) }}><Icon name={n} /></IconButton>)}</div>}
      {library && <Library onClose={() => setLibrary(false)} onPick={(v) => { onChange(v); setLibrary(false) }} />}
    </div>
  )
}

/** Ranks, teams and people. With nobody chosen it means everyone, unless `none` says otherwise. */
export function RolePicker({ label, hint, roles, value, onChange, none }: { label: string; hint?: string; roles: Role[]; value: string[]; onChange: (v: string[]) => void; none?: string }) {
  const { ws, send } = useWs(), [people, setPeople] = useState<Person[]>([]), named = value.filter((x) => x.startsWith('u:'))
  useEffect(() => { let live = true; send<Person[]>('/people').then((p) => live && setPeople(p), () => {}); return () => { live = false } }, [ws.id])
  const flip = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id])
  return <fieldset className="field"><legend>{label}</legend><div className="chips">
    <button type="button" aria-pressed={!value.length} onClick={() => onChange([])}>{none ?? t('Everyone')}</button>
    {roles.map((r) => <button type="button" key={r.id} aria-pressed={value.includes(r.id)} onClick={() => flip(r.id)}>{r.name}</button>)}
    {ws.teams.map((g) => <button type="button" key={g.id} aria-pressed={value.includes('g:' + g.id)} onClick={() => flip('g:' + g.id)}><i className="dot" style={{ background: g.color }} />{g.name}</button>)}
    {named.map((u) => <button type="button" key={u} aria-pressed onClick={() => flip(u)}>{people.find((p) => 'u:' + p.id === u)?.displayName ?? t('Person')}<X size={14} /></button>)}
    <select aria-label={t('Add a person')} value="" onChange={(e) => e.target.value && flip(e.target.value)}><option value="">{t('Add a person')}</option>{people.filter((p) => !named.includes('u:' + p.id)).map((p) => <option key={p.id} value={'u:' + p.id}>{p.displayName} (@{p.username})</option>)}</select>
  </div>{hint && <small>{hint}</small>}</fieldset>
}

export function Avatar({ p, size = 34 }: { p: Pick<Person, 'avatar' | 'displayName' | 'id'>; size?: number }) {
  if (p.avatar) return <img className="avatar" src={p.avatar} alt="" width={size} height={size} loading="lazy" />
  const hues = ['#0D69AC', '#287F47', '#C4281C', '#6B327C', '#A05F35', '#12857F']
  return <span className="avatar" aria-hidden style={{ width: size, height: size, fontSize: size * 0.42, background: hues[p.id % hues.length] }}>{p.displayName[0]?.toUpperCase()}</span>
}
export const Empty = ({ children, action }: { children: ReactNode; action?: ReactNode }) => <div className="empty"><p>{children}</p>{action}</div>
export const Loading = () => <div className="empty" role="status" aria-label={t('Loading')}><LoaderCircle className="spin" /></div>
/** Grey lines in the place of a list that is still coming. */
export const Skeleton = ({ rows = 4 }: { rows?: number }) => <div className="skeleton" role="status" aria-label={t('Loading')}>{Array.from({ length: rows }, (_, i) => <div key={i}><i /><span><b style={{ width: `${70 - i * 9}%` }} /><b style={{ width: `${46 - i * 6}%` }} /></span></div>)}</div>

/** A list whose rows can be dragged, or moved with the arrow buttons. */
export function Reorder<T extends { key: string }>({ items, onChange, children }: { items: T[]; onChange: (v: T[]) => void; children: (item: T, i: number) => ReactNode }) {
  const [from, setFrom] = useState<number | null>(null)
  const [armed, arm] = useState<number | null>(null)
  const move = (a: number, b: number) => { if (b < 0 || b >= items.length) return; const n = [...items]; n.splice(b, 0, ...n.splice(a, 1)); onChange(n) }
  return (
    <ul className="reorder">{items.map((x, i) => (
      <li key={x.key} draggable={armed === i} className={from === i ? 'dragging' : ''} onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; setFrom(i) }} onDragEnd={() => { setFrom(null); arm(null) }}
        onDragOver={(e) => { if (from === null) return; e.preventDefault(); if (from !== i) { move(from, i); setFrom(i); arm(i) } }}>
        <span className="grip" onPointerDown={() => arm(i)} onPointerUp={() => arm(null)} aria-hidden><GripVertical size={18} /></span>
        <div className="reorder-body">{children(x, i)}</div>
        <IconButton label={t('Move up')} disabled={!i} onClick={() => move(i, i - 1)}><ArrowUp size={16} /></IconButton>
        <IconButton label={t('Move down')} disabled={i === items.length - 1} onClick={() => move(i, i + 1)}><ArrowDown size={16} /></IconButton>
      </li>))}</ul>
  )
}

export const zones = () => [...new Set([Intl.DateTimeFormat().resolvedOptions().timeZone, 'UTC', ...Intl.supportedValuesOf('timeZone')])].map((z): [string, string] => [z, z.replaceAll('_', ' ')])
/** A value to paste somewhere else. */
export const Copyable = ({ label, value }: { label: string; value: string }) => <Field label={label}>{(id) => <div className="row"><input id={id} readOnly value={value} onFocus={(e) => e.target.select()} /><IconButton label={t('Copy')} onClick={() => navigator.clipboard.writeText(value).then(() => toast(t('Copied')), () => toast(t('Select the text and copy it.'), true))}><Copy size={17} /></IconButton></div>}</Field>
