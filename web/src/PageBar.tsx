// The bar above each section: where you are, who else is here, and everything that can be created from anywhere.
import { lazy, Suspense, useContext, useEffect, useRef, useState } from 'react'
import { Link } from 'wouter'
import { CalendarDays, CalendarOff, EyeOff, Hourglass, Inbox, ListChecks, Lock, MessageSquareText, PanelLeft, Pencil, Plus, Users } from 'lucide-react'
import { useAudience } from './Audience.tsx'
import { OnlineCtx, useWs, type WsData } from './api.ts'
import { t } from './i18n.ts'
import { Icon } from './icons.tsx'
import { Avatar, IconButton } from './ui.tsx'

const PostForm = lazy(() => import('./blocks/team.tsx').then((m) => ({ default: m.PostForm }))), SessionForm = lazy(() => import('./Sessions.tsx').then((m) => ({ default: m.SessionForm }))), TaskForm = lazy(() => import('./Tasks.tsx').then((m) => ({ default: m.TaskForm })))
const CaseForm = lazy(() => import('./Cases.tsx').then((m) => ({ default: m.CaseForm }))), NoticeForm = lazy(() => import('./blocks/work.tsx').then((m) => ({ default: m.NoticeForm }))), AddMinutes = lazy(() => import('./Minutes.tsx').then((m) => ({ default: m.AddMinutes })))

export type New = 'post' | 'session' | 'task' | 'case' | 'notice' | 'minutes'
/** What this person can create. Only for the sections the company uses. */
export function useNew(): [New, string, React.ReactNode][] {
  const { ws, can } = useWs(), has = (template: string, type: string) => ws.pages.some((p) => p.template === template || p.blocks.some((b) => b.type === type))
  if (ws.me.viewing) return []
  return ([
    [has('wall', 'wall') && can('wall.post'), 'post', t('Post'), <MessageSquareText key="p" size={18} />], [has('sessions', 'sessions') && (can('sessions.host') || can('sessions.manage')), 'session', t('Session'), <CalendarDays key="s" size={18} />],
    [has('tasks', 'tasks'), 'task', t('Task'), <ListChecks key="t" size={18} />], [has('cases', 'cases'), 'case', t('Case'), <Inbox key="c" size={18} />], [has('notices', 'notices') && can('notices.request'), 'notice', t('Time off request'), <CalendarOff key="n" size={18} />],
    [has('activity', 'leaderboard') && can('activity.manage'), 'minutes', t('Minutes played'), <Hourglass key="m" size={18} />],
  ] as const).flatMap(([ok, ...x]) => (ok ? [x as unknown as [New, string, React.ReactNode]] : []))
}
export function NewDialog({ kind, onClose, onCase }: { kind: New; onClose: () => void; onCase: (id: string) => void }) {
  return <Suspense>{kind === 'post' ? <PostForm onClose={onClose} /> : kind === 'session' ? <SessionForm start={{}} onClose={onClose} /> : kind === 'task' ? <TaskForm onClose={onClose} /> : kind === 'case' ? <CaseForm onClose={onClose} onDone={(id) => { onClose(); onCase(id) }} /> : kind === 'notice' ? <NoticeForm onClose={onClose} /> : <AddMinutes onClose={onClose} />}</Suspense>
}
export function CreateMenu({ onPick, small }: { onPick: (kind: New) => void; small?: boolean }) {
  const list = useNew(), [open, set] = useState(false), ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!open) return
    ref.current?.querySelector<HTMLElement>('.popover button')?.focus()
    const f = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !ref.current?.contains(e.target as Node)) set(false) }
    addEventListener('pointerdown', f); addEventListener('keydown', f)
    return () => { removeEventListener('pointerdown', f); removeEventListener('keydown', f) }
  }, [open])
  if (!list.length) return null
  return <div className="menu create" ref={ref}>{small ? <IconButton label={t('Create')} aria-expanded={open} onClick={() => set(!open)}><Plus size={22} /></IconButton> : <button type="button" className="btn main small" aria-expanded={open} onClick={() => set(!open)}><Plus size={17} />{t('Create')}</button>}
    {open && <div className="popover">{list.map(([kind, name, icon]) => <button type="button" key={kind} onClick={() => { set(false); onPick(kind) }}>{icon}{name}</button>)}</div>}</div>
}

export function PageBar({ page, onAudience, onPick }: { page?: WsData['pages'][number]; onAudience: () => void; onPick: (kind: New) => void }) {
  const { ws, can } = useWs(), says = useAudience(), here = useContext(OnlineCtx).filter((p) => p.id !== ws.me.id), [away, set] = useState(false), edits = !!page?.canEdit && !ws.me.viewing
  useEffect(() => { const f = () => set(scrollY > 84); f(); addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f) }, [page?.id])
  return <div className={away ? 'pagebar away' : 'pagebar'}><button type="button" className="pagebar-name" tabIndex={away ? 0 : -1} aria-hidden={!away} onClick={() => scrollTo({ top: 0, behavior: 'smooth' })}>{page && <><Icon name={page.icon} size={18} /><b>{page.name}</b></>}</button>
    {here.length > 0 && <span className="pagebar-here" title={t('Here now: {names}', { names: here.map((p) => p.displayName).join(', ') })}>{here.slice(0, 4).map((p) => <Avatar key={p.id} p={p} size={28} />)}{here.length > 4 && <small>+{here.length - 4}</small>}<span className="sr">{t('Here now: {names}', { names: here.map((p) => p.displayName).join(', ') })}</span></span>}
    {edits && can('design') && <button type="button" className="btn small quiet" title={t('Who sees this section')} onClick={onAudience}>{page.hidden ? <EyeOff size={16} /> : page.roles.length ? <Lock size={16} /> : <Users size={16} />}<span className="clip">{page.hidden ? t('Hidden') : says(page.roles)}</span></button>}
    {edits && can('design') && <Link className="btn small quiet" href={`/c/${ws.id}/menu-editor`}><PanelLeft size={16} />{t('Edit menu')}</Link>}{edits && <Link className="btn small quiet" href={`/c/${ws.id}/edit/${page.id}`}><Pencil size={16} />{t('Edit canvas')}</Link>}
    <CreateMenu onPick={onPick} /></div>
}
