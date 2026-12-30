import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useLocation } from 'wouter'
import { ArrowLeft, ArrowRight, Check, Plus, X } from 'lucide-react'
import { CUSTOM_TEMPLATE, TEMPLATES, type SectionTemplate } from '../../shared/templates.ts'
import { DEFAULT_NAV_STYLE, DEFAULT_THEME, PERM_PRESETS, type Perm } from '../../shared/types.ts'
import { call, useWs, type Boot } from './api.ts'
import { getLang, LANGUAGES, loadLang, number, setLang, t, type Lang } from './i18n.ts'
import { Icon } from './icons.tsx'
import { applyTheme } from './theme.ts'
import { Button, IconButton, Segments, Text, toast } from './ui.tsx'
import { Thumb } from './Canvas.tsx'
import { Editor } from './Editor.tsx'
import { MenuEditor } from './MenuEditor.tsx'
import type { Preset } from './presets.ts'
import { LookFields, Presets, RolesTable, wear } from './Settings.tsx'
import { newSection } from './sections.ts'
import { ConnectCompany, Recover } from './Storage.tsx'

function Step({ title, text, children, foot, at, wide }: { title: string; text?: string; children: ReactNode; foot: ReactNode; at: number; wide?: boolean }) {
  return <main className={wide ? 'wizard wide' : 'wizard'}><Progress at={at} /><h1>{title}</h1>{text && <p className="lead">{text}</p>}<div className="wizard-body">{children}</div><footer className="row between">{foot}</footer></main>
}
/** One mark for each step. */
const Progress = ({ at }: { at: number }) => <div className="progress" role="img" aria-label={t('Step {a} of {b}', { a: at, b: 7 })}>{[1, 2, 3, 4, 5, 6, 7].map((i) => <i key={i} className={i < at ? 'done' : i === at ? 'now' : ''} />)}</div>

export function NewCompany({ boot, onDone }: { boot: Boot; onDone: () => Promise<void> }) {
  const [, go] = useLocation(), [v, set] = useState({ name: '', owner: '', groupId: boot.newDemo ? '1234567' : '', language: getLang() as string })
  const [group, setGroup] = useState<{ id: string; name: string; memberCount: number; icon: string } | null>(null), [error, setError] = useState(''), [recover, setRecover] = useState(false)
  const id = v.groupId.match(/\d{3,}/)?.[0] ?? ''
  useEffect(() => { applyTheme(DEFAULT_THEME) }, [])
  useEffect(() => {
    setGroup(null); setError('')
    if (!id) return
    let live = true
    const wait = setTimeout(() => call(`/group/${id}`).then((g) => { if (live) { setGroup(g); set((o) => ({ ...o, name: o.name || (boot.newDemo ? '' : g.name) })) } }, (e) => live && setError(e.message)), 500)
    return () => { live = false; clearTimeout(wait) }
  }, [id])
  return <Step at={1} title={t("Let's personalize your experience")} text={boot.newDemo ? t('Create the company that people will see when they try the demo. It comes with a made-up team, and you design everything else.') : t('First, which Roblox group is this dashboard for?')}
    foot={<>{boot.workspaces.length ? <Button kind="quiet" onClick={() => go('/')}>{t('Cancel')}</Button> : <span />}
      <Button kind="main" disabled={!group || !v.name.trim()} onClick={async () => { const w = await call('/workspaces', 'POST', { ...v, groupId: id, timezone: Intl.DateTimeFormat().resolvedOptions().timeZone }); await onDone(); go(`/c/${w.id}/setup`) }}>{t('Continue')}<ArrowRight size={17} /></Button></>}>
    {!boot.newDemo && <Text label={t('Group link or ID')} autoFocus value={v.groupId} placeholder="https://www.roblox.com/communities/1234567" onChange={(groupId) => set({ ...v, groupId })} />}
    <div aria-live="polite">{group && !boot.newDemo && <div className="group-found">{group.icon && <img src={group.icon} alt="" />}<div><b>{group.name}</b><small>{t('{n} members', { n: number(group.memberCount) })}</small></div><Check size={20} /></div>}{error && <p className="error">{error}</p>}</div>
    <Text label={t('Company name')} value={v.name} maxLength={60} onChange={(name) => set({ ...v, name })} />
    {boot.newDemo && <Text label={`${t('Name of the owner')} (${t('optional')})`} hint={t('People who try the demo are this person.')} placeholder="Marlo" value={v.owner} maxLength={40} onChange={(owner) => set({ ...v, owner })} />}
    <Segments label={t('Language')} value={v.language} onChange={async (l) => { await loadLang(l as Lang); setLang(l as Lang); set({ ...v, language: l }) }} options={Object.entries(LANGUAGES)} />
    {!boot.demo && <button type="button" className="link" onClick={() => setRecover(true)}>{t('I already have a company saved in a database')}</button>}
    {recover && <Recover onClose={() => setRecover(false)} onDone={async (w) => { await onDone(); go(`/c/${w}`) }} />}
  </Step>
}

export function Setup({ boot }: { boot: Boot }) {
  const { ws, reload, send } = useWs(), [, go] = useLocation()
  const step = ws.setupStep ?? 'look'
  const to = async (setupStep: string | null) => { await send('/', 'PATCH', { setupStep }); await reload(); scrollTo(0, 0) }
  if (step === 'database' || (ws.storage.required && !ws.storage.kind)) return <Step at={2} title={t('Where do we keep your data?')} text={t('Everything {name} does is saved in a database of its own, so it is yours even if this server disappears.', { name: ws.name })}
    foot={<><span />{(!ws.storage.required || ws.storage.kind) && <Button kind="quiet" onClick={() => to('look')}>{ws.storage.kind ? t('Continue with the one I have') : t('Skip, this is a demo')}<ArrowRight size={17} /></Button>}</>}><ConnectCompany onDone={() => (step === 'database' ? to('look') : reload())} /></Step>
  if (step.startsWith('design:')) {
    const i = Math.max(0, ws.pages.findIndex((p) => p.id === step.slice(7))), page = ws.pages[i]
    if (page) {
      const next = ws.pages[i + 1], prev = ws.pages[i - 1]
      return <Editor key={page.id} page={page} sample header={(doc, dirty) => {
        const save = () => (dirty ? send(`/pages/${page.id}/blocks`, 'PUT', doc) : Promise.resolve())
        return <><Button kind="quiet" onClick={async () => { await save(); await to(prev ? `design:${prev.id}` : 'sections') }}><ArrowLeft size={17} />{t('Back')}</Button>
          <ol className="crumbs">{ws.pages.map((p, n) => <li key={p.id} className={n < i ? 'done' : ''} aria-current={n === i ? 'step' : undefined}><Icon name={p.icon} size={16} />{n === i && <b>{p.name}</b>}<span className="sr">{p.name}</span></li>)}</ol>
          <small className="muted">{t('{a} of {b}. The data shown is an example.', { a: i + 1, b: ws.pages.length })}</small>
          <Button kind="main" onClick={async () => { await save(); await to(next ? `design:${next.id}` : 'menu') }}>{t('Next: {name}', { name: next ? next.name : t('Menu') })}<ArrowRight size={17} /></Button></>
      }} />
    }
  }
  if (step === 'sections') return <ChooseSections back={() => to('look')} next={async (first) => to(`design:${first}`)} />
  if (step === 'menu') return <MenuEditor boot={boot} sample header={(nav, dirty) => {
    const save = () => (dirty ? send('/nav', 'PUT', nav) : Promise.resolve())
    return <><Button kind="quiet" onClick={async () => { await save(); await to(`design:${ws.pages.at(-1)!.id}`) }}><ArrowLeft size={17} />{t('Back')}</Button><h1 className="editor-title">{t('And now, your menu')}</h1><Button kind="main" onClick={async () => { await save(); await to('access') }}>{t('Continue')}<ArrowRight size={17} /></Button></>
  }} />
  if (step === 'access') return <Access back={() => to('menu')} done={async () => { await to(null); go(`/c/${ws.id}`) }} />
  return <Looks next={() => to('sections')} />
}

function Looks({ next }: { next: () => Promise<void> }) {
  const { ws, send } = useWs(), [v, set] = useState(ws.theme), [preset, setPreset] = useState<Preset | null>(null)
  useEffect(() => { applyTheme(v) }, [v])
  return <Step wide at={3} title={t('How should {name} look?', { name: ws.name })} text={t('The page changes as you choose. You can edit all of this later.')} foot={<><span /><Button kind="main" onClick={async () => { await send('/', 'PATCH', { theme: v }); if (preset) await send('/nav', 'PUT', { items: ws.nav.items, style: { ...DEFAULT_NAV_STYLE, ...preset.nav } }).catch(() => {}); await next() }}>{t('Continue')}<ArrowRight size={17} /></Button></>}>
    <section><h3>{t('Start from a complete look')}</h3><Presets onPick={(p) => { set(wear(v, p)); setPreset(p) }} /></section><div className="look-split"><div><LookFields v={v} set={set} /></div>
      <div className="look-preview" aria-hidden><div className="side">{v.logo ? <img src={v.logo} alt="" /> : <b>{ws.name[0]}</b>}<i /><i className="on" /><i /><i /></div><div className="main"><div className="shape-block fade hero"><strong>{ws.name}</strong></div><div className="mini"><b>{t('Weekly activity')}</b><span className="meter"><i style={{ width: '64%' }} /></span><small>{t('{a} of {b}', { a: '1 h 17 min', b: '2 h' })}</small><span className="btn main small">{t('Claim')}</span></div></div></div></div>
  </Step>
}

function ChooseSections({ back, next }: { back: () => Promise<void>; next: (first: string) => Promise<void> }) {
  const { ws, reload, send } = useWs()
  type Pick = { key: string; tpl: SectionTemplate; id?: string; name?: string }
  const [picks, set] = useState<Pick[]>(() => ws.pages.length ? ws.pages.map((p) => ({ key: p.template === 'custom' ? p.id : p.template, id: p.id, name: p.name, tpl: TEMPLATES.find((x) => x.id === p.template) ?? CUSTOM_TEMPLATE(p.name) })) : TEMPLATES.filter((x) => ['home', 'wall', 'sessions', 'staff'].includes(x.id)).map((tpl) => ({ key: tpl.id, tpl })))
  const [name, setName] = useState('')
  const own = useMemo(() => picks.filter((p) => p.tpl.id === 'custom'), [picks])
  const flip = (tpl: SectionTemplate) => set(picks.some((p) => p.key === tpl.id) ? picks.filter((p) => p.key !== tpl.id) : [...picks, { key: tpl.id, tpl }])
  const addOwn = () => { const n = name.trim(); if (!n) return; if (picks.some((p) => (p.name ?? t(p.tpl.name)).toLowerCase() === n.toLowerCase())) { toast(t('You already have a section with that name.'), true); return } set([...picks, { key: 'own-' + n, tpl: CUSTOM_TEMPLATE(n) }]); setName('') }
  return <Step wide at={4} title={t('What sections would you like?')} text={t('Choose as many as you want. Next, you design them one by one.')} foot={<><Button kind="quiet" onClick={back}><ArrowLeft size={17} />{t('Back')}</Button>
    <Button kind="main" disabled={!picks.length} onClick={async () => {
      await send('/pages', 'PUT', { pages: picks.map((p) => { const old = ws.pages.find((x) => x.id === p.id); return old ? { id: old.id, name: old.name, icon: old.icon, roles: old.roles, hidden: old.hidden } : newSection(p.tpl) }) })
      const w = await call(`/w/${ws.id}`); await reload(); await next(w.pages[0].id)
    }}>{picks.length === 1 ? t('Design 1 section') : t('Design {n} sections', { n: picks.length })}<ArrowRight size={17} /></Button></>}>
    <div className="section-grid">{TEMPLATES.map((x) => { const n = picks.findIndex((p) => p.key === x.id); return <button type="button" key={x.id} className="section-pick" aria-pressed={n >= 0} onClick={() => flip(x)}><Thumb blocks={x.layouts[0].blocks} /><span className="section-text"><b>{t(x.name)}</b><small>{t(x.description)}</small></span>{n >= 0 && <span className="section-n">{n + 1}</span>}</button> })}</div>
    <form className="own" onSubmit={(e) => { e.preventDefault(); addOwn() }}><label htmlFor="own">{t('Something else? Create your own')}</label><div className="row"><input id="own" value={name} maxLength={40} placeholder={t('Flights, applications, menu…')} onChange={(e) => setName(e.target.value)} /><Button type="submit" disabled={!name.trim()}><Plus size={17} />{t('Add')}</Button></div>
      <div className="chips">{own.map((p) => <span key={p.key} className="chip">{p.tpl.name}<IconButton label={t('Remove {name}', { name: p.tpl.name })} onClick={() => set(picks.filter((x) => x !== p))}><X size={14} /></IconButton></span>)}</div></form>
  </Step>
}

function Access({ back, done }: { back: () => Promise<void>; done: () => Promise<void> }) {
  const { ws, send } = useWs()
  const [v, set] = useState<Record<string, Perm[]>>(() => ws.roles.some((r) => r.perms.length) ? Object.fromEntries(ws.roles.map((r) => [r.id, r.perms])) : Object.fromEntries(ws.roles.map((r) => [r.id, r.rank >= 255 ? PERM_PRESETS.admin : PERM_PRESETS.none])))
  return <Step at={7} title={t('Who can come in?')} text={t('Pick what each rank of your group can do. Ranks without access never see this dashboard.')} foot={<><Button kind="quiet" onClick={back}><ArrowLeft size={17} />{t('Back')}</Button><Button kind="main" onClick={async () => { await send('/roles', 'PUT', { perms: v }); await done() }}>{t('Open {name}', { name: ws.name })}</Button></>}><RolesTable roles={ws.roles} v={v} set={set} /></Step>
}
