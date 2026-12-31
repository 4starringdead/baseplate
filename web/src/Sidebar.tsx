// The menu. The same component is the real one and the one people edit, so what you design is what you get.
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Link, useLocation } from 'wouter'
import { Moon, Sun, SunMoon, Bell, ChevronsUpDown, LogOut, PanelLeftClose, PanelLeftOpen, Plus, Search, Settings as Cog, UserRound } from 'lucide-react'
import type { Nav, NavItem } from '../../shared/types.ts'
import type { Today } from '../../shared/today.ts'
import { call, useData, useWs, type Boot } from './api.ts'
import { t } from './i18n.ts'
import { Icon } from './icons.tsx'
import { applyTheme, fontCss, onColor, ownMode, picture, saveMode } from './theme.ts'
import { Avatar } from './ui.tsx'

export type NavEdit = { sel: string | null; select: (id: string) => void; move: (from: string, to: string) => void }

const many = (n: number) => (n === 1 ? t('1 thing is waiting for you') : t('{n} things are waiting for you', { n }))
function useMenu() {
  const [open, set] = useState(false), ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    const f = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) set(false) }
    addEventListener('pointerdown', f); addEventListener('keydown', f)
    return () => { removeEventListener('pointerdown', f); removeEventListener('keydown', f) }
  }, [open])
  return { open, ref, toggle: () => set(!open), close: () => set(false) }
}

export function navVars({ style: s }: Nav): CSSProperties {
  const text = s.text || (s.bg ? onColor(s.bg) : s.image && s.dim > 25 ? '#FFFFFF' : '')
  const vars: Record<string, unknown> = {
    ...(s.bg ? { backgroundColor: s.bg } : {}), ...(s.image ? picture(s.image, s.dim) : {}), ...(s.font ? { fontFamily: fontCss(s.font) } : {}),
    ...(text ? { color: text, '--ink': text, '--muted': `color-mix(in srgb, ${text} 82%, transparent)`, '--soft': `color-mix(in srgb, ${text} 13%, transparent)`, '--accent-ink': text } : {}),
    ...(s.activeBg ? { '--on-bg': s.activeBg, '--on-text': s.activeText || (s.active === 'fill' ? onColor(s.activeBg) : text || 'var(--accent-ink)') } : s.activeText ? { '--on-text': s.activeText } : {}),
    '--nf': `${s.fontSize}px`, '--nh': `${s.itemHeight}px`, '--ng': `${s.gap}px`, '--nr': `${s.radius}px`, '--logo': `${s.logoSize}px`,
  }
  return vars as CSSProperties
}

export function Sidebar({ boot, nav, slim = false, onSlim, onProfile, onSearch, bell, edit }: { boot: Boot; nav: Nav; slim?: boolean; onSlim?: () => void; onProfile?: () => void; onSearch?: () => void; bell?: ReactNode; edit?: NavEdit }) {
  const { ws, can } = useWs(), [path] = useLocation(), a = useMenu(), b = useMenu(), s = nav.style
  const waits = useData<Today>(edit || ws.me.viewing ? null : '/today').data?.counts ?? {}, list = useRef<HTMLElement>(null), [more, setMore] = useState(false), [mode, setMode] = useState(ownMode())
  const [dragged, setDragged] = useState<string | null>(null)
  useEffect(() => { a.close(); b.close() }, [path])
  // The section you are in is always in view, and a shade says when there are more below.
  useEffect(() => { const el = list.current?.querySelector<HTMLElement>('[aria-current]'), box = list.current; if (el && box && (el.offsetTop < box.scrollTop || el.offsetTop + el.offsetHeight > box.scrollTop + box.clientHeight)) box.scrollTop = el.offsetTop - box.clientHeight / 2 }, [path, nav.items.length])
  useEffect(() => { const box = list.current; if (!box) return; const f = () => setMore(box.scrollHeight - box.scrollTop - box.clientHeight > 8), watch = new ResizeObserver(f); f(); watch.observe(box); box.addEventListener('scroll', f, { passive: true }); return () => { watch.disconnect(); box.removeEventListener('scroll', f) } }, [nav.items.length])
  const [, , , slug, who] = path.split('/'), person = slug === 'people' && /^\d+$/.test(who ?? ''), first = nav.items.find((i) => i.kind === 'page' && ws.pages.some((p) => p.id === i.pageId))
  const here = edit ? ws.pages.find((p) => p.id === first?.pageId) : person ? Number(who) === ws.me.id ? undefined : ws.pages.find((p) => p.template === 'staff') : ws.pages.find((p) => p.slug === slug) ?? ws.pages.find((p) => p.id === first?.pageId)
  const inSettings = !edit && (slug === 'settings' || slug === 'forms'), settings = (['design', 'look', 'lists', 'company', 'sessions.types', 'permissions', 'integrations', 'audit', 'forms.manage'] as const).some(can)
  const logo = (w: { name: string; logo: string; accent?: string }) => (w.logo ? <img className="logo" src={w.logo} alt="" /> : <span className="logo" style={{ background: w.accent, color: w.accent && onColor(w.accent) }}>{w.name[0]?.toUpperCase()}</span>)
  /** In the editor every part can be clicked to change it, and items can be dragged. */
  const part = (id: string, child: ReactNode, drag = false, cls = '', label = t('Menu')) => !edit ? child : (
    <div key={id} className={`nav-part ${cls} ${edit.sel === id ? 'on' : ''} ${dragged === id ? 'dragging' : ''}`} draggable={drag} role="button" aria-label={label} aria-pressed={edit.sel === id} tabIndex={0} onClickCapture={(e) => { e.preventDefault(); e.stopPropagation(); edit.select(id) }}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); edit.select(id) } }} onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/nav', id); setDragged(id) }} onDragEnd={() => setDragged(null)}
      onDragOver={(e) => { if (drag && dragged) { e.preventDefault(); if (dragged !== id) edit.move(dragged, id) } }}><div inert>{child}</div></div>)
  const item = (i: NavItem): ReactNode => {
    const color = i.color ? { color: i.color } : undefined
    if (i.kind === 'divider') return <hr key={i.id} style={i.color ? { borderColor: i.color } : undefined} />
    if (i.kind === 'space') return <div key={i.id} aria-hidden style={{ flex: `0 0 ${i.size ?? 20}px` }} className={edit ? 'nav-space' : ''} />
    if (i.kind === 'heading') return <h2 key={i.id} className="nav-heading" style={{ ...color, fontSize: i.size }}>{i.label || t('Heading')}</h2>
    if (i.kind === 'text') return <p key={i.id} className="nav-text" style={{ ...color, fontSize: i.size }}>{i.label || t('Text')}</p>
    if (i.kind === 'image') return i.src ? <img key={i.id} className="nav-image" src={i.src} alt={i.label ?? ''} style={{ height: i.size ?? 90 }} /> : <div key={i.id} className="nav-image image-block none">{t('Choose an image')}</div>
    const page = ws.pages.find((p) => p.id === i.pageId)
    if (i.kind === 'page' && !page) return null
    const name = i.label || page?.name || t('Link'), icon = i.icon || page?.icon || 'Link'
    const inside = <>{(s.icons || slim) && <Icon name={icon} size={s.iconSize} />}<span>{name}</span>{!!page && waits[page.template] > 0 && <em className="waits" title={many(waits[page.template])}>{waits[page.template] > 99 ? '99+' : waits[page.template]}</em>}</>
    if (i.kind === 'page') return <Link key={i.id} style={color} href={`/c/${ws.id}/${page!.slug}`} title={slim ? name : undefined} aria-current={!inSettings && page === here ? 'page' : undefined}>{inside}</Link>
    return <a key={i.id} style={color} href={i.href || undefined} title={slim ? name : undefined} target="_blank" rel="noopener noreferrer">{inside}</a>
  }
  return <aside className={`sidebar at-${s.position} mark-${s.active} ${s.floating ? 'floating' : ''} brand-${s.brand} profile-${s.profile}`} style={navVars(nav)}>
    {part('brand', <div className="menu" ref={a.ref}><button type="button" className="company" aria-expanded={a.open} aria-label={slim ? ws.name : undefined} title={slim ? ws.name : undefined} onClick={a.toggle}>{logo({ name: ws.name, logo: ws.theme.logo, accent: ws.theme.accent })}<b>{ws.name}</b><ChevronsUpDown size={16} /></button>
      {a.open && <div className="popover">{boot.workspaces.map((w) => <Link key={w.id} href={`/c/${w.id}`} aria-current={w.id === ws.id || undefined}>{logo(w)}{w.name}</Link>)}{boot.user?.instanceOwner && <Link href="/new"><Plus size={18} />{t('Create company')}</Link>}</div>}</div>, false, '', ws.name)}
    <div className="finder"><button type="button" onClick={onSearch} title={slim ? t('Search') : undefined} aria-label={slim ? t('Search') : undefined} aria-keyshortcuts="Meta+K Control+K" inert={!!edit}><Search size={17} /><span>{t('Search')}</span><kbd aria-hidden>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd></button>{bell ?? <span className="icon-btn"><Bell size={19} /></span>}</div>
    <nav ref={list} className={more ? 'more' : ''} aria-label={t('Sections')}>{nav.items.map((i) => part(i.id, item(i), true, 'kind-' + i.kind, i.label || ws.pages.find((p) => p.id === i.pageId)?.name || ({ divider: t('Line'), space: t('Space'), image: t('Image') } as Record<string, string>)[i.kind]))}</nav>
    {part('profile', <div className="side-foot">
      {settings && <Link href={`/c/${ws.id}/settings`} title={slim ? t('Settings') : undefined} aria-current={inSettings ? 'page' : undefined}><Cog size={s.iconSize} strokeWidth={1.9} /><span>{t('Settings')}</span></Link>}
      {s.collapse && s.position !== 'top' && <button type="button" className="fold" onClick={onSlim} title={slim ? t('Expand menu') : undefined}>{slim ? <PanelLeftOpen size={s.iconSize} /> : <PanelLeftClose size={s.iconSize} />}<span>{t('Collapse menu')}</span></button>}
      <div className="menu" ref={b.ref}><button type="button" className="company" aria-expanded={b.open} aria-label={slim || s.profile === 'avatar' ? t('My account') : undefined} onClick={b.toggle}><Avatar p={ws.me} size={36} /><span className="me"><b>{ws.me.displayName}</b><small>{ws.me.roleName}</small></span><ChevronsUpDown size={16} /></button>
        {b.open && <div className="popover up"><button type="button" onClick={() => { onProfile?.(); b.close() }}><UserRound size={18} />{t('My profile')}</button><div className="mode" role="group" aria-label={t('Brightness, only for you')}>{([['', SunMoon, t('As the company')], ['light', Sun, t('Light')], ['dark', Moon, t('Dark')]] as const).map(([k, I, l]) => <button type="button" key={k} aria-pressed={mode === k} aria-label={l} title={l} onClick={() => { saveMode(k); setMode(k); applyTheme(ws.theme) }}><I size={17} /></button>)}</div>{!boot.demo && <button type="button" onClick={async () => { await call('/auth/logout', 'POST'); location.href = '/' }}><LogOut size={18} />{t('Sign out')}</button>}</div>}</div></div>)}
  </aside>
}
