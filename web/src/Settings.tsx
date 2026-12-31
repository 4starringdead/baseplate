import { DatabaseSettings } from './Storage.tsx'
import { SanctionSettings } from './Discipline.tsx'
import { PromotionSettings } from './Promotion.tsx'
import { Automations } from './Automations.tsx'
import { ReportSettings } from './Report.tsx'
import { CaseSettings } from './Cases.tsx'
import type { SessionSetup } from './Sessions.tsx'
import { DEFAULT_ATTENDANCE } from '../../shared/sessions.ts'
import { MiniSettings } from './MiniSettings.tsx'
import { TrackerSettings } from './Tracker.tsx'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, Redirect, useLocation } from 'wouter'
import { ArrowUpRight, Download, EyeOff, Lock, Pencil, Plus, Trash2, Upload, Users } from 'lucide-react'
import { DEFAULT_NAV_STYLE, DEFAULT_THEME, PERM_PRESETS, type Block, type Palette, type Collection, type CollectionField, type Perm, type Role, type SessionType, type Theme } from '../../shared/types.ts'
import { BUILT_IN, isBuiltIn, isFixed, type BuiltIn, type ProfileField } from '../../shared/profile.ts'
import { CUSTOM_TEMPLATE, TEMPLATES } from '../../shared/templates.ts'
import { refreshTopic, useData, useWs } from './api.ts'
import { ago, LANGUAGES, loadLang, number, original, sentences, t } from './i18n.ts'
import { applyTheme, BASE, fontCss, isDark, onColor } from './theme.ts'
import { PRESETS as PRESETS_, type Preset } from './presets.ts'
import { Thumb } from './Canvas.tsx'
import { ask, Button, ColorField, Dialog, Field, Fold, FontField, Fonts, IconButton, IconPicker, ImageField, Long, MaybeColor, Reorder, RolePicker, Segments, Select, Slider, Text, Toggle, toast, zones } from './ui.tsx'
import { Load, Who } from './blocks/kit.tsx'
import { AudienceFields, useAudience } from './Audience.tsx'
import { Departments, Permissions, PRESETS } from './Permissions.tsx'
import { newSection, uid } from './sections.ts'

export function LookFields({ v, set, all, css }: { v: Theme; set: (t: Theme) => void; all?: boolean; css?: boolean }) {
  const mode = isDark(v) ? 'dark' : 'light', colors: [keyof Palette, string][] = [['bg', t('Page background')], ['surface', t('Cards')], ['text', t('Text')], ['muted', t('Secondary text')], ['line', t('Lines')], ['button', t('Buttons')], ['buttonText', t('Button text')]]
  return <>
    <ImageField label={t('Logo')} hint={t('A square image works best.')} value={v.logo} onChange={(logo) => set({ ...v, logo })} />
    <ColorField label={t('Main color')} value={v.accent} onChange={(accent) => set({ ...v, accent })} />
    <Segments label={t('Brightness')} value={v.mode} onChange={(m) => set({ ...v, mode: m as Theme['mode'] })} options={[['light', t('Light')], ['dark', t('Dark')], ['auto', t('Like the device')]]} />
    <Segments label={t('Menu')} value={v.sidebar} onChange={(sidebar) => set({ ...v, sidebar: sidebar as Theme['sidebar'] })} options={[['plain', t('Plain')], ['ink', t('Dark')], ['accent', t('Main color')]]} />
    <div className="two"><FontField label={t('Heading font')} value={v.headingFont} onChange={(headingFont) => set({ ...v, headingFont })} /><FontField label={t('Text font')} value={v.bodyFont} onChange={(bodyFont) => set({ ...v, bodyFont })} /></div>
    <Slider label={t('Rounded corners')} min={0} max={40} value={v.radius} onChange={(radius) => set({ ...v, radius })} />
    {all && <>
      <Fold title={t('Every color')}><p className="muted">{mode === 'dark' ? t('Colors for the dark version.') : t('Colors for the light version.')}</p>{colors.map(([k, l]) => <MaybeColor key={k} label={l} value={v[mode][k]} fallback={BASE[mode][k] || v.accent} onChange={(x) => { const { [k]: _, ...rest } = v[mode]; set({ ...v, [mode]: x ? { ...rest, [k]: x } : rest }) }} />)}</Fold>
      <Fold title={t('Background')}><ImageField label={t('Background image')} value={v.bgImage} onChange={(bgImage) => set({ ...v, bgImage })} />{v.bgImage && <><Segments label={t('Fit')} value={v.bgFit} onChange={(x) => set({ ...v, bgFit: x as 'cover' })} options={[['cover', t('Fill')], ['tile', t('Repeat')]]} /><Slider label={t('Darken')} unit="%" min={0} max={95} value={v.bgDim} onChange={(bgDim) => set({ ...v, bgDim })} /></>}</Fold>
      <Fold title={t('Letters')}><Slider label={t('Text size')} min={12} max={22} value={v.fontSize} onChange={(fontSize) => set({ ...v, fontSize })} /><Segments label={t('Heading weight')} value={String(v.headingWeight)} onChange={(x) => set({ ...v, headingWeight: +x })} options={[['400', t('Regular')], ['600', t('Medium')], ['700', t('Bold')], ['900', t('Extra bold')]]} /></Fold>
      <Fold title={t('Cards, buttons and spacing')}><Segments label={t('Card shadow')} value={v.shadow} onChange={(x) => set({ ...v, shadow: x as 'none' })} options={[['none', t('None')], ['soft', t('Soft')], ['strong', t('Strong')]]} /><Toggle label={t('Border on cards')} value={v.cardBorder} onChange={(cardBorder) => set({ ...v, cardBorder })} />
        <Slider label={t('Button corners')} min={0} max={30} value={v.buttonRadius} onChange={(buttonRadius) => set({ ...v, buttonRadius })} /><Slider label={t('Space between blocks')} min={0} max={32} value={v.gap} onChange={(gap) => set({ ...v, gap })} /><Slider label={t('Maximum width')} min={700} max={2400} value={v.width} onChange={(width) => set({ ...v, width })} /></Fold>
      <Fold title={t('Your fonts')}><Fonts /></Fold>
    </>}
    {css && <Fold title={t('Custom CSS')}><Long label={t('Custom CSS')} hint={t('Applies to the whole dashboard, for everyone. Only paste code you trust.')} rows={8} value={v.css} onChange={(x) => set({ ...v, css: x })} /></Fold>}
  </>
}

/** Rename anything the interface says. */
function Words() {
  const { ws, send, reload } = useWs(), d = useDraft(ws.words), [q, setQ] = useState(''), [ready, setReady] = useState(false), [max, setMax] = useState(40)
  const s = q.toLowerCase(), found = useMemo(() => sentences().filter((k) => !/\{\d\}/.test(k)).sort((a, b) => +!!ws.words[b] - +!!ws.words[a]), [ws.words, ready]).filter((k) => !s || (original(k) + ' ' + (d.v[k] ?? '')).toLowerCase().includes(s))
  useEffect(() => { loadLang('es').then(() => setReady(true)) }, [])
  return <><p className="muted">{t('Search for any text of the dashboard and write your own. Leave the parts in braces, like {name}, as they are.', { name: '{name}' })}</p>
    <input type="search" aria-label={t('Search a text')} placeholder={t('Search a text')} value={q} onChange={(e) => { setQ(e.target.value); setMax(40) }} />
    <div className="box words">{found.slice(0, max).map((k) => <label key={k}><span>{original(k)}</span><input value={d.v[k] ?? ''} maxLength={600} placeholder={original(k)} onChange={(e) => { const { [k]: _, ...rest } = d.v; d.set(e.target.value ? { ...rest, [k]: e.target.value } : rest) }} /></label>)}{!found.length && <p>{t('Nothing found.')}</p>}</div>
    {found.length > max && <Button onClick={() => setMax(max + 80)}>{t('Show more')}</Button>}
    <SaveBar dirty={d.dirty} onReset={d.reset} onSave={async () => { await send('/', 'PATCH', { words: d.v }); await reload() }} /></>
}

function Entrance() {
  const { ws, send, reload } = useWs(), d = useDraft(ws.signIn), v = d.v
  return <><p className="muted">{t('Before signing in, people can see your logo, colors and fonts. Anyone who opens the address will see it.')}</p>
    <Toggle label={t('Show this company on the sign-in page')} value={v.on} onChange={(on) => d.set({ ...v, on })} />
    <Text label={t('Title')} value={v.title} placeholder={t('Sign in')} onChange={(title) => d.set({ ...v, title })} /><Long label={t('Text')} rows={3} value={v.text} onChange={(text) => d.set({ ...v, text })} />
    <ImageField label={t('Large image')} value={v.image} onChange={(image) => d.set({ ...v, image })} />
    <SaveBar dirty={d.dirty} onReset={d.reset} onSave={async () => { await send('/', 'PATCH', { signIn: v }); await reload() }} /></>
}

function SaveBar({ dirty, onSave, onReset }: { dirty: boolean; onSave: () => Promise<unknown>; onReset: () => void }) {
  return dirty ? <div className="save-bar"><span>{t('You have unsaved changes')}</span><Button kind="quiet" onClick={onReset}>{t('Discard')}</Button><Button kind="main" onClick={async () => { await onSave(); toast(t('Saved')) }}>{t('Save changes')}</Button></div> : null
}
/** Local copy of a saved value, with change detection. */
function useDraft<T>(saved: T) {
  const key = JSON.stringify(saved)
  const [v, set] = useState(saved)
  useEffect(() => set(saved), [key])
  return { v, set, dirty: JSON.stringify(v) !== key, reset: () => set(saved) }
}

/** Small drawing of a complete look. */
function PresetCard({ p, onPick }: { p: Preset; onPick: () => void }) {
  const mode = p.theme.mode === 'dark' ? 'dark' : 'light', c = { ...BASE[mode], ...p.theme[mode] }, side = p.nav.bg || { plain: c.bg, ink: '#1B2A35', accent: p.theme.accent! }[p.theme.sidebar!], r = Math.min(9, (p.theme.radius ?? 14) / 2.4), top = p.nav.position === 'top', on = p.nav.activeBg || `color-mix(in srgb, ${c.text} 14%, ${side})`
  return <button type="button" className="preset" onClick={onPick}><svg viewBox="0 0 120 74" aria-hidden><rect width="120" height="74" fill={c.bg} />{top ? <><rect width="120" height="11" fill={c.surface} />{[14, 34, 54].map((x, i) => <rect key={x} x={x} y="4" width="14" height="3" rx="1.5" fill={i ? c.muted : on} />)}</> : <><rect x={p.nav.floating ? 4 : 0} y={p.nav.floating ? 4 : 0} width="28" height={p.nav.floating ? 66 : 74} rx={p.nav.floating ? r : 0} fill={side} />{[18, 27, 36, 45].map((y, i) => <rect key={y} x={p.nav.floating ? 8 : 5} y={y} width={i ? 14 : 20} height={i ? 3 : 6} rx={i ? 1.5 : Math.min(3, (p.nav.radius ?? 12) / 4)} fill={i ? `color-mix(in srgb, ${onColor(/^#/.test(side) ? side : c.bg)} 45%, ${side})` : on} />)}</>}
    <g transform={top ? 'translate(-26 8)' : ''}><rect x="38" y="7" width="75" height="19" rx={r} fill={p.theme.accent} /><text x="43" y="20" fontSize="9" fontWeight={p.theme.headingWeight} fill={onColor(p.theme.accent!)} style={{ fontFamily: fontCss(p.theme.headingFont!) }}>Aa</text><rect x="38" y="31" width="45" height="35" rx={r} fill={c.surface} stroke={p.theme.cardBorder ? c.line : 'none'} /><rect x="88" y="31" width="25" height="35" rx={r} fill={c.surface} stroke={p.theme.cardBorder ? c.line : 'none'} /><rect x="43" y="37" width="20" height="3" rx="1.5" fill={c.text} /><rect x="43" y="44" width="33" height="2.4" rx="1.2" fill={c.muted} opacity=".6" /><rect x="43" y="50" width="27" height="2.4" rx="1.2" fill={c.muted} opacity=".6" /><rect x="92" y="55" width="16" height="6" rx={Math.min(3, (p.theme.buttonRadius ?? 12) / 4)} fill={p.theme.accent} /></g></svg><span>{t(p.name)}</span></button>
}
export const wear = (now: Theme, p: Preset): Theme => ({ ...DEFAULT_THEME, ...p.theme, logo: now.logo, css: now.css })
export function Presets({ onPick }: { onPick: (p: Preset) => void }) {
  return <div className="presets">{PRESETS_.map((p) => <PresetCard key={p.name} p={p} onPick={() => onPick(p)} />)}</div>
}

/** Save the whole design to a file, or bring one made by someone else. */
type DesignFile = { format: string; name: string; theme: Theme; pages: { name: string; blocks: Block[] }[] }
function DesignFiles() {
  const { ws, send, reload } = useWs(), [file, set] = useState<DesignFile | null>(null), [look, setLook] = useState(true), [pages, setPages] = useState<number[]>([])
  return <section className="box"><h2 className="small-title">{t('Share this design')}</h2><p>{t('Save the look, the menu style and every canvas in one file, to use it in another company or share it. It has no posts, people, answers or keys.')}</p>
    <div className="row wrap"><Button onClick={async () => { const d = await send('/design'), a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([JSON.stringify(d)], { type: 'application/json' })); a.download = `${ws.name}.baseplate.json`; a.click(); URL.revokeObjectURL(a.href) }}><Download size={16} />{t('Save to a file')}</Button>
      <label className="btn soft"><Upload size={16} />{t('Bring a design')}<input type="file" accept=".json,application/json" className="sr" onChange={async (e) => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { const d = JSON.parse(await f.text()) as DesignFile; if (d.format !== 'baseplate-design' || !Array.isArray(d.pages)) throw 0; setPages(d.pages.map((_, i) => i)); setLook(true); set(d) } catch { toast(t('That file is not a Baseplate design.'), true) } }} /></label></div>
    {file && <Dialog wide title={t('Bring "{name}"', { name: file.name })} onClose={() => set(null)}><p>{t('Sections are added to yours. Nothing you have is deleted.')}</p><Toggle label={t('Look and menu style')} value={look} onChange={setLook} />
      <div className="layout-grid">{file.pages.map((p, i) => <button type="button" key={i} aria-pressed={pages.includes(i)} onClick={() => setPages(pages.includes(i) ? pages.filter((x) => x !== i) : [...pages, i])}><Thumb blocks={p.blocks} /><span>{p.name}</span></button>)}</div>
      <div className="row end"><Button kind="main" disabled={!look && !pages.length} onClick={async () => { await send('/design', 'POST', { design: file, look, pages }); await reload(); set(null); toast(t('Design added')) }}>{t('Add to my company')}</Button></div></Dialog>}</section>
}

function Look() {
  const { ws, reload, send, can } = useWs(), d = useDraft(ws.theme), [preset, setPreset] = useState<Preset | null>(null)
  useEffect(() => { applyTheme(d.v) }, [d.v])
  useEffect(() => () => applyTheme(ws.theme), [ws.theme])
  return <><section><h2 className="small-title">{t('Start from a complete look')}</h2><Presets onPick={(p) => { setPreset(p); d.set(wear(ws.theme, p)) }} /></section>
    <LookFields all v={d.v} set={d.set} css={ws.me.isOwner} />{can('design') && <DesignFiles />}
    <SaveBar dirty={d.dirty || !!preset} onReset={() => { d.reset(); setPreset(null) }} onSave={async () => { await send('/', 'PATCH', { theme: d.v }); if (preset && can('design')) await send('/nav', 'PUT', { items: ws.nav.items, style: { ...DEFAULT_NAV_STYLE, ...preset.nav } }); setPreset(null); await reload() }} /></>
}

function Sections() {
  const { ws, reload, send } = useWs(), [, go] = useLocation()
  const d = useDraft(ws.pages.map(({ id, name, icon, hidden, roles, editors }) => ({ key: id, id, name, icon, hidden, roles, editors })))
  const [adding, setAdding] = useState(false), [who, setWho] = useState<string | null>(null), [name, setName] = useState('')
  const change = (id: string, x: object) => d.set(d.v.map((p) => (p.id === id ? { ...p, ...x } : p)))
  const save = async (list = d.v) => { await send('/pages', 'PUT', { pages: list }); await reload() }
  const add = async (tpl: ReturnType<typeof CUSTOM_TEMPLATE>) => { if (d.dirty) await save(); const { id } = await send('/pages', 'POST', newSection(tpl)); await reload(); go(`/c/${ws.id}/edit/${id}`) }
  const target = d.v.find((p) => p.id === who), says = useAudience()
  return <>
    <p className="muted">{t('Drag to reorder. The first section is where people land.')}</p>
    <Reorder items={d.v} onChange={d.set}>{(p) => <>
      <IconPicker value={p.icon} onChange={(icon) => change(p.id, { icon })} />
      <input value={p.name} maxLength={40} aria-label={t('Section name')} onChange={(e) => change(p.id, { name: e.target.value })} />
      <Button small className="who-sees" title={t('Who sees this section')} onClick={() => setWho(p.id)}>{p.hidden ? <EyeOff size={15} /> : p.roles.length ? <Lock size={15} /> : <Users size={15} />}<span className="clip">{p.hidden ? t('Hidden') : says(p.roles)}</span></Button>
      <Link className="icon-btn" href={`/c/${ws.id}/edit/${p.id}`} aria-label={t('Edit the canvas')} title={t('Edit the canvas')}><Pencil size={17} /></Link>
      <IconButton label={t('Delete section')} disabled={d.v.length < 2} onClick={async () => { if (await ask(t('The canvas is deleted. Posts, sessions and lists are kept and can be shown in another section.'), t('Delete section'))) await save(d.v.filter((x) => x.id !== p.id)) }}><Trash2 size={17} /></IconButton></>}</Reorder>
    <Button onClick={() => setAdding(true)}><Plus size={17} />{t('Add section')}</Button>
    <SaveBar dirty={d.dirty} onReset={d.reset} onSave={() => save()} />
    {adding && <Dialog wide title={t('Add section')} onClose={() => setAdding(false)}>
      <div className="row"><input aria-label={t('Name of your section')} placeholder={t('Name of your section')} value={name} maxLength={40} onChange={(e) => setName(e.target.value)} /><Button kind="main" disabled={!name.trim()} onClick={() => add(CUSTOM_TEMPLATE(name.trim()))}>{t('Create my own')}</Button></div>
      <ul className="docs">{TEMPLATES.map((x) => <li key={x.id}><button type="button" onClick={() => add(x).catch((e) => toast(e.message, true))}><b>{t(x.name)}</b><small>{t(x.description)}</small></button></li>)}</ul></Dialog>}
    {target && <Dialog title={t('Who sees {name}', { name: target.name })} onClose={() => setWho(null)}><AudienceFields v={target} set={(x) => change(target.id, x)} /><div className="row end"><Button kind="main" onClick={() => setWho(null)}>{t('Done')}</Button></div></Dialog>}
  </>
}

/** Who gets in, with a ready-made set for each rank. The wizard uses it; Settings has every permission. */
/** Which ranks can enter, and what each one can do. Turning a rank on gives it what the staff needs. */
export function RolesTable({ roles, v, set, may = () => true }: { roles: Role[]; v: Record<string, Perm[]>; set: (v: Record<string, Perm[]>) => void; may?: (r: Role, next: Perm[]) => boolean }) {
  const last = useRef<Record<string, Perm[]>>({}), inside = roles.filter((r) => v[r.id]?.length), full = roles.map((r) => (v[r.id]?.length ? 'x' : '-')).join('')
  // "This rank and above" only describes it when there are no gaps. Roles come from the highest to the lowest.
  const from = /^x+-*$/.test(full) ? inside.at(-1)!.id : ''
  const put = (r: Role, on: boolean, all: Record<string, Perm[]>) => { const now = v[r.id] ?? []; if (on === now.length > 0) return; if (!on) last.current[r.id] = now; const next = on ? last.current[r.id] ?? PERM_PRESETS.staff : []; if (may(r, on ? next : now)) all[r.id] = next }
  return <>
    <Field label={t('Let in')}>{(id) => <select id={id} value={from} onChange={(e) => { const at = roles.findIndex((r) => r.id === e.target.value); if (at < 0) return; const all = { ...v }; roles.forEach((r, i) => put(r, i <= at, all)); set(all) }}><option value="" disabled>{inside.length ? t('The ranks turned on below') : t('Choose from which rank')}</option>{roles.map((r) => <option key={r.id} value={r.id}>{t('{name} and above', { name: r.name })}</option>)}</select>}</Field>
    <ul className="roles entry">{roles.map((r) => { const mine = v[r.id] ?? [], on = mine.length > 0, preset = Object.entries(PERM_PRESETS).find(([, p]) => p.length === mine.length && p.every((x) => mine.includes(x)))?.[0] ?? 'custom', locked = !may(r, on ? mine : PERM_PRESETS.staff)
      return <li key={r.id} className={on ? '' : 'out'}><label className="toggle"><input type="checkbox" role="switch" checked={on} disabled={locked} onChange={(e) => { const all = { ...v }; put(r, e.target.checked, all); set(all) }} /><span><b>{r.name}</b><small>{t('People: {n}', { n: number(r.memberCount) })}</small></span></label>
        {on ? <select aria-label={t('Access for {name}', { name: r.name })} value={preset} disabled={locked} onChange={(e) => set({ ...v, [r.id]: PERM_PRESETS[e.target.value as 'staff'] })}>{Object.entries(PRESETS()).filter(([k]) => k !== 'none').map(([k, l]) => <option key={k} value={k} disabled={!may(r, PERM_PRESETS[k as 'staff'])}>{l}</option>)}{preset === 'custom' && <option value="custom" disabled>{t('Custom')}</option>}</select> : <small className="muted">{t('Can’t enter')}</small>}</li> })}</ul>
  </>
}
function WhoEnters() {
  const { ws, send, reload } = useWs(), start = () => Object.fromEntries(ws.roles.map((r) => [r.id, r.perms])) as Record<string, Perm[]>, d = useDraft(start()), base = `/c/${ws.id}/settings/permissions`
  const may = (r: Role, next: Perm[]) => ws.me.isOwner || (r.rank < ws.me.rank && next.every((p) => p !== 'admin' && ws.me.perms.includes(p)))
  const out = ws.roles.filter((r) => r.perms.length && !d.v[r.id]?.length)
  return <><p>{t('Only the ranks of your group that are turned on can open this dashboard. The rest never see it.')}</p>
    <RolesTable roles={ws.roles} v={d.v} set={d.set} may={may} />
    {out.length > 0 && <p className="muted" role="status">{t('When you save, these ranks stop entering: {list}', { list: out.map((r) => r.name).join(', ') })}</p>}
    <SaveBar dirty={d.dirty} onReset={d.reset} onSave={async () => { await send('/roles', 'PUT', { perms: d.v, limits: Object.fromEntries(ws.roles.map((r) => [r.id, r.limits])) }); await reload() }} />
    <p className="muted">{t('Departments and single people can also be let in, or blocked.')} <Link href={base}>{t('Open permissions')}</Link></p></>
}

function Types() {
  const { ws, reload, send } = useWs(), d = useDraft<SessionType[]>(ws.sessionTypes), setup = useData<SessionSetup>('/session-setup').data, rule = setup?.attendance ?? DEFAULT_ATTENDANCE, [own, setOwn] = useState<typeof rule | null>(null), a = own ?? rule, games = setup?.games ?? []
  const change = (i: number, x: Partial<SessionType>) => d.set(d.v.map((y, j) => (j === i ? { ...y, ...x } : y)))
  return <><p className="muted">{t('Trainings, shifts, flights… Each type has its own color and the spots people can claim.')}</p>
    <section className="box"><Toggle label={t('Mark by itself who came')} value={a.on} onChange={(on) => setOwn({ ...a, on })} />{a.on && <div className="two"><Text label={t('Late from this many minutes')} type="number" min={1} max={120} value={a.late} onChange={(n) => setOwn({ ...a, late: +n })} /><Text label={t('Has to stay this much of it (%)')} type="number" min={1} max={100} value={a.least} onChange={(n) => setOwn({ ...a, least: +n })} /></div>}
      <small className="muted">{t('A few minutes after each session, it looks at who was playing. It needs the script in your game: if nothing arrives, nobody is marked. The host can always correct it. Whoever is marked as absent doesn’t count as having attended.')}</small></section>
    {d.v.map((y, i) => <section key={y.id || i} className="box"><div className="row between"><Text label={t('Name')} value={y.name} onChange={(name) => change(i, { name })} /><IconButton label={t('Delete type')} onClick={async () => { if (!y.id || (await ask(t('Its sessions are deleted too when you save.'), t('Delete type')))) d.set(d.v.filter((_, j) => j !== i)) }}><Trash2 size={17} /></IconButton></div>
      <ColorField label={t('Color')} value={y.color} onChange={(color) => change(i, { color })} />
      {games.length > 0 && <Select label={t('Where it happens')} hint={t('Only what they play there counts to know who came.')} value={y.place ?? ''} onChange={(place) => change(i, { place })} options={[['', t('Any of our games')], ...games.map((g): [string, string] => [g.id, g.name])]} />}
      <fieldset className="field"><legend>{t('Spots')}</legend>{y.slots.map((s, k) => { const up = (z: object) => change(i, { slots: y.slots.map((q, n) => (n === k ? { ...q, ...z } : q)) }); return <div className="row" key={k}><input aria-label={t('Spot name')} value={s.name} onChange={(e) => up({ name: e.target.value })} /><input aria-label={t('How many')} type="number" min={1} max={200} value={s.count} onChange={(e) => up({ count: +e.target.value })} style={{ width: 90 }} /><IconButton label={t('Remove')} onClick={() => change(i, { slots: y.slots.filter((_, n) => n !== k) })}><Trash2 size={16} /></IconButton></div> })}
        <Button small onClick={() => change(i, { slots: [...y.slots, { name: '', count: 1 }] })}><Plus size={16} />{t('Add spot')}</Button></fieldset></section>)}
    <Button onClick={() => d.set([...d.v, { id: '', name: t('New type'), color: '#0D69AC', slots: [{ name: t('Attendee'), count: 10 }] }])}><Plus size={17} />{t('Add type')}</Button>
    <SaveBar dirty={d.dirty || (!!own && JSON.stringify(own) !== JSON.stringify(rule))} onReset={() => { d.reset(); setOwn(null) }} onSave={async () => { await send('/session-types', 'PUT', { types: d.v, attendance: a }); refreshTopic('session-setup'); await reload(); setOwn(null) }} /></>
}

const blank = (): Collection => ({ id: '', name: '', voting: false, viewRoles: [], addRoles: [], manageRoles: [], fields: [{ id: uid(), name: t('Title'), type: 'text', required: true }] })
function Lists() {
  const { ws, reload, send } = useWs(), [edit, set] = useState<Collection | null>(null)
  return <><p className="muted">{t('Lists with the fields you decide: alliances, applications, planes, bans… Show them in any section with the Custom list block.')}</p>
    <ul className="docs">{ws.collections.map((c) => <li key={c.id}><button type="button" onClick={() => set(c)}><b>{c.name}</b><small>{c.fields.map((f) => f.name).join(', ')}</small></button></li>)}</ul>
    <Button onClick={() => set(blank())}><Plus size={17} />{t('New list')}</Button>
    {edit && <ListForm start={edit} onClose={() => set(null)} done={async () => { await reload(); set(null) }} send={send} />}</>
}
function ListForm({ start, onClose, done, send }: { start: Collection; onClose: () => void; done: () => Promise<void>; send: ReturnType<typeof useWs>['send'] }) {
  const { ws } = useWs(), [v, set] = useState(start)
  const up = (id: string, x: Partial<CollectionField>) => set({ ...v, fields: v.fields.map((f) => (f.id === id ? { ...f, ...x } : f)) })
  const kinds: [CollectionField['type'], string][] = [['text', t('Short text')], ['long', t('Long text')], ['number', t('Number')], ['date', t('Date')], ['select', t('Options')], ['check', t('Yes or no')], ['link', t('Link')], ['member', t('Person')]]
  return <Dialog wide title={start.id ? start.name : t('New list')} onClose={onClose}>
    <Text label={t('Name')} value={v.name} onChange={(name) => set({ ...v, name })} />
    <h2 className="small-title">{t('Fields')}</h2>
    <Reorder items={v.fields.map((f) => ({ ...f, key: f.id }))} onChange={(x) => set({ ...v, fields: x.map(({ key, ...f }) => f) })}>{(f) => <>
      <input aria-label={t('Field name')} value={f.name} onChange={(e) => up(f.id, { name: e.target.value })} />
      <select aria-label={t('Field type')} value={f.type} onChange={(e) => up(f.id, { type: e.target.value as CollectionField['type'], options: f.options ?? [] })}>{kinds.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
      {f.type === 'select' && <input aria-label={t('Options, separated by commas')} placeholder={t('Options, separated by commas')} defaultValue={f.options?.join(', ')} onBlur={(e) => up(f.id, { options: [...new Set(e.target.value.split(',').map((s) => s.trim()).filter(Boolean))] })} />}
      <Toggle label={t('Required')} value={!!f.required} onChange={(required) => up(f.id, { required })} />
      <IconButton label={t('Remove field')} disabled={v.fields.length < 2} onClick={() => set({ ...v, fields: v.fields.filter((x) => x.id !== f.id) })}><Trash2 size={16} /></IconButton></>}</Reorder>
    <Button small onClick={() => set({ ...v, fields: [...v.fields, { id: uid(), name: t('New field'), type: 'text' }] })}><Plus size={16} />{t('Add field')}</Button>
    <Toggle label={t('People can vote for entries')} value={v.voting} onChange={(voting) => set({ ...v, voting })} />
    {start.id && <><RolePicker label={t('Who can see it')} roles={ws.roles} value={v.viewRoles} onChange={(viewRoles) => set({ ...v, viewRoles })} /><RolePicker label={t('Who can add entries')} roles={ws.roles} value={v.addRoles} onChange={(addRoles) => set({ ...v, addRoles })} /><RolePicker label={t('Who can edit and delete entries of others')} none={t('Only who can edit every list')} roles={ws.roles} value={v.manageRoles} onChange={(manageRoles) => set({ ...v, manageRoles })} /></>}
    <div className="row between">{start.id ? <Button kind="danger" onClick={async () => { if (!(await ask(t('Delete this list and everything in it? This cannot be undone.')))) return; await send(`/collections/${start.id}`, 'DELETE'); await done() }}>{t('Delete list')}</Button> : <span />}
      <Button kind="main" onClick={async () => { await send(start.id ? `/collections/${start.id}` : '/collections', start.id ? 'PUT' : 'POST', v); await done(); toast(t('Saved')) }}>{t('Save list')}</Button></div>
  </Dialog>
}

/** Which details the page of each person has, in what order, and who reads and fills in each one. */
function Profiles() {
  const { ws, reload, send } = useWs(), d = useDraft<ProfileField[]>(ws.profile), [open, setOpen] = useState<string | null>(null)
  const change = (id: string, x: Partial<ProfileField>) => d.set(d.v.map((f) => (f.id === id ? { ...f, ...x } : f))), now = d.v.find((f) => f.id === open), missing = (Object.keys(BUILT_IN) as BuiltIn[]).filter((k) => !d.v.some((f) => f.id === k))
  const kinds: [string, string][] = [['text', t('Short text')], ['long', t('Long text')], ['number', t('Number')], ['date', t('Date')], ['select', t('Options')], ['check', t('Yes or no')], ['link', t('Link')], ['member', t('Person')]]
  return <><p className="muted">{t('Every person has their own page. Decide what it shows and who fills it in.')}</p>
    <Reorder items={d.v.map((f) => ({ ...f, key: f.id }))} onChange={(x) => d.set(x.map(({ key, ...f }) => f))}>{(f) => <>
      <input aria-label={t('Field name')} value={f.name} maxLength={60} placeholder={isBuiltIn(f.kind) ? t(BUILT_IN[f.kind]) : t('Name')} onChange={(e) => change(f.id, { name: e.target.value })} />
      <Button small kind="quiet" onClick={() => setOpen(f.id)}>{[isFixed(f.kind) ? t('Automatic') : f.edit === 'self' ? t('They fill it in') : t('Managers fill it in'), f.view.length ? t('Limited') : ''].filter(Boolean).join(', ')}</Button>
      <IconButton label={t('Remove field')} onClick={() => d.set(d.v.filter((x) => x.id !== f.id))}><Trash2 size={16} /></IconButton></>}</Reorder>
    <div className="chips">{missing.map((k) => <button type="button" key={k} onClick={() => d.set([...d.v, { id: k, kind: k, name: '', edit: k === 'manager' || k === 'joined' ? 'staff' : 'self', view: [] }])}><Plus size={15} />{t(BUILT_IN[k])}</button>)}
      <button type="button" onClick={() => { const id = uid(); d.set([...d.v, { id, kind: 'text', name: t('New field'), edit: 'self', view: [] }]); setOpen(id) }}><Plus size={15} />{t('My own field')}</button></div>
    <SaveBar dirty={d.dirty} onReset={d.reset} onSave={async () => { await send('/profile-fields', 'PUT', { fields: d.v }); await reload() }} />
    {now && <Dialog title={now.name || (isBuiltIn(now.kind) ? t(BUILT_IN[now.kind]) : t('Field'))} onClose={() => setOpen(null)}>
      {!isBuiltIn(now.kind) && <><Text label={t('Name')} value={now.name} maxLength={60} onChange={(name) => change(now.id, { name })} /><Select label={t('Field type')} value={now.kind} onChange={(kind) => change(now.id, { kind: kind as 'text', options: kind === 'select' ? now.options ?? [] : undefined })} options={kinds} />
        {now.kind === 'select' && <Field label={t('Options, separated by commas')}>{(id) => <input id={id} defaultValue={now.options?.join(', ')} onBlur={(e) => change(now.id, { options: [...new Set(e.target.value.split(',').map((s) => s.trim()).filter(Boolean))] })} />}</Field>}</>}
      {!isFixed(now.kind) && <Segments label={t('Who fills it in')} value={now.edit} onChange={(edit) => change(now.id, { edit: edit as 'self' })} options={[['self', t('Each person')], ['staff', t('Only managers')]]} />}
      <RolePicker label={t('Who can read it')} hint={t('Each person always reads their own.')} roles={ws.roles} value={now.view} onChange={(view) => change(now.id, { view })} />
      <div className="row end"><Button kind="main" onClick={() => setOpen(null)}>{t('Done')}</Button></div></Dialog>}</>
}

function Integrations() {
  const { ws, send } = useWs()
  const [s, set] = useState<{ robloxKey: boolean; webhook: boolean; ingest: boolean; syncedAt: number | null } | null>(null)
  const [key, setKey] = useState(''), [hook, setHook] = useState('')
  const load = () => send('/integrations').then(set)
  useEffect(() => { load().catch((e) => toast(e.message, true)) }, [])
  if (!s) return null
  const put = async (x: object) => { await send('/integrations', 'PUT', x); await load(); setKey(''); setHook(''); toast(t('Saved')) }
  const secret = (label: string, hint: string, on: boolean, v: string, change: (v: string) => void, name: string) => <section className="box"><Field label={label} hint={hint}>{(id) => <input id={id} type="password" autoComplete="off" value={v} placeholder={on ? t('Saved. Paste a new one to replace it.') : ''} onChange={(e) => change(e.target.value)} />}</Field><div className="row end">{on && <Button kind="quiet" onClick={() => put({ [name]: '' })}>{t('Remove')}</Button>}<Button disabled={!v} onClick={() => put({ [name]: v })}>{t('Save')}</Button></div></section>
  return <>
    {secret(t('Roblox API key'), t('Lets your team sign in with a phrase in their Roblox profile. With the group:read scope it also reads your staff if the group hides its members, and with group:write it changes ranks. Create it in the Roblox Creator Dashboard.'), s.robloxKey, key, setKey, 'robloxKey')}
    {secret(t('Discord webhook'), t('New posts, sessions and time off requests are announced in that channel.'), s.webhook, hook, setHook, 'webhook')}
    {s.syncedAt && <p className="muted">{t('Last update from Roblox: {when}', { when: ago(s.syncedAt) })}</p>}
  </>
}

function General() {
  const { ws, reload, send } = useWs(), d = useDraft({ name: ws.name, language: ws.language, timezone: ws.timezone }), [, go] = useLocation(), [kill, setKill] = useState(false), [typed, setTyped] = useState('')
  return <>
    <Text label={t('Company name')} value={d.v.name} onChange={(name) => d.set({ ...d.v, name })} />
    <Select label={t('Language')} value={d.v.language} onChange={(l) => d.set({ ...d.v, language: l as 'en' })} options={Object.entries(LANGUAGES)} />
    <Select label={t('Time zone')} hint={t('Decides when a week starts for quotas.')} value={d.v.timezone} onChange={(timezone) => d.set({ ...d.v, timezone })} options={zones()} />
    <SaveBar dirty={d.dirty} onReset={d.reset} onSave={async () => { await send('/', 'PATCH', d.v); await reload() }} />
    {ws.me.isOwner && <section className="box"><h2 className="small-title">{t('Delete company')}</h2><p>{t('Everything in {name} is deleted: sections, posts, activity and documents. Your Roblox group is not touched.', { name: ws.name })}</p>{ws.storage.kind && <p>{t('The copy in your database stays there. Delete it yourself if you don’t want it.')}</p>}<Button kind="danger" onClick={() => setKill(true)}>{t('Delete company')}</Button></section>}
    {kill && <Dialog title={t('Delete company')} onClose={() => setKill(false)}><Text label={t('Type {name} to confirm', { name: ws.name })} value={typed} onChange={setTyped} /><div className="row end"><Button kind="danger" disabled={typed !== ws.name} onClick={async () => { await send('/', 'DELETE', { name: typed }); go('/'); location.reload() }}>{t('Delete company')}</Button></div></Dialog>}
  </>
}
function Log() {
  const data = useData<{ id: number; person: any; action: string; detail: string; at: number }[]>('/audit')
  return <Load from={data}>{(d) => <ul className="log">{d.map((x) => <li key={x.id}><Who p={x.person} size={30} sub={ago(x.at)} /><div>{t(x.action)}<small>{x.detail}</small></div></li>)}</ul>}</Load>
}

const Promotions = () => <PromotionSettings Save={SaveBar} />
const CaseTypes = () => <CaseSettings Save={SaveBar} />
const Weekly = () => <ReportSettings Save={SaveBar} />
const Sanctions = () => <SanctionSettings Save={SaveBar} />
export function Settings({ tab }: { tab?: string }) {
  const { ws, can } = useWs(), base = `/c/${ws.id}`
  type Tab = [string, string, boolean, (() => React.ReactNode) | string]
  const groups: [string, Tab[]][] = [
    [t('Design'), [['look', t('Look'), can('look'), Look], ['sections', t('Sections'), can('design'), Sections], ['menu', t('Menu'), can('design'), `${base}/menu-editor`], ['words', t('Texts'), can('look'), Words], ['entrance', t('Sign-in page'), ws.me.isOwner, Entrance]]],
    [t('Team'), [['access', t('Who can enter'), can('permissions'), WhoEnters], ['permissions', t('Permissions'), can('permissions'), Permissions], ['departments', t('Departments'), can('permissions'), Departments], ['promotions', t('Promotions'), can('permissions'), Promotions], ['sanctions', t('Sanctions'), can('permissions'), Sanctions], ['automations', t('Automations'), can('automations'), Automations], ['report', t('Weekly report'), can('permissions'), Weekly], ['cases', t('Cases'), can('permissions'), CaseTypes], ['types', t('Session types'), can('sessions.types'), Types], ['lists', t('Lists'), can('lists'), Lists], ['profiles', t('Profiles'), can('lists'), Profiles], ['small-forms', t('Small forms'), can('forms.manage'), MiniSettings], ['forms', t('Forms'), can('forms.manage'), `${base}/forms`]]],
    [t('Company'), [['general', t('General'), can('company'), General], ['database', t('Database'), ws.me.isOwner && !ws.me.viewing, DatabaseSettings], ['game', t('Your game'), can('integrations'), TrackerSettings], ['integrations', t('Integrations'), can('integrations'), Integrations], ['log', t('Log'), can('audit'), Log]]],
  ]
  const mine = groups.map(([g, l]) => [g, l.filter((x) => x[2])] as const).filter(([, l]) => l.length), pages = mine.flatMap(([, l]) => l).filter((x) => typeof x[3] !== 'string'), now = pages.find((x) => x[0] === tab) ?? pages[0]
  if (!now) return <Redirect to={`${base}${can('forms.manage') ? '/forms' : ''}`} replace />
  const View = now[3] as () => React.ReactNode
  return <div className="settings columns"><nav aria-label={t('Settings')}>{mine.map(([g, l]) => <div key={g}><h2>{g}</h2>{l.map(([k, label, , to]) => <Link key={k} href={typeof to === 'string' ? to : `${base}/settings/${k}`} aria-current={k === now[0] ? 'page' : undefined}>{label}{typeof to === 'string' && <ArrowUpRight size={14} aria-hidden />}</Link>)}</div>)}</nav>
    <div><h1>{now[1]}</h1><div className="settings-body" key={now[0]}><View /></div></div></div>
}
