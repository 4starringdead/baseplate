import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'wouter'
import { Inbox, ChartColumn, TriangleAlert, Zap, Award, Building2, CalendarClock, Crown, GraduationCap, ListChecks, AtSign, Bell as BellIcon, CalendarCheck, CalendarOff, ClipboardPen, FileText, Gavel, Star, Ticket, TrendingUp } from 'lucide-react'
import { refreshTopic, useData, useWs } from './api.ts'
import { ago, clock, isoDate, shortDate, t } from './i18n.ts'
import { Empty, IconButton } from './ui.tsx'

type Item = { id: number; kind: string; data: Record<string, string>; link: string; at: number; seen: boolean }
const on = (at: string) => `${shortDate(+at)}, ${clock(+at)}`
function say({ kind, data: d }: Item): [React.ReactNode, string] {
  const days = d.from ? `${isoDate(d.from)} – ${isoDate(d.to)}` : ''
  switch (kind) {
    case 'mention': return [<AtSign />, t('{who} mentioned you: {text}', { who: d.who, text: d.text })]
    case 'notice': return [<CalendarOff />, t('{who} asks for time off, {days}', { who: d.who, days })]
    case 'notice-yes': return [<CalendarCheck />, t('Your time off was approved, {days}', { days })]
    case 'notice-revoked': return [<CalendarOff />, d.note ? t('Your time off was revoked, {days}: {why}', { days, why: d.note }) : t('Your time off was revoked, {days}', { days })]
    case 'notice-no': return [<CalendarOff />, t('Your time off was denied, {days}', { days })]
    case 'rank': return [<Star />, t('Your rank is now {rank}', { rank: d.rank })]
    case 'department-in': return [<Building2 />, t('You are now in {name}', { name: d.name })]
    case 'department-out': return [<Building2 />, t('You are no longer in {name}', { name: d.name })]
    case 'department-head': return [<Crown />, t('You now run {name}', { name: d.name })]
    case 'task': return [<ListChecks />, t('{who} gave you a task: {title}', { who: d.who, title: d.title })]
    case 'task-done': return [<ListChecks />, t('{who} finished a task: {title}', { who: d.who, title: d.title })]
    case 'task-due': return [<CalendarClock />, d.due < new Date().toLocaleDateString('sv') ? t('This task is late: {title}', { title: d.title }) : t('This task is due on {date}: {title}', { title: d.title, date: isoDate(d.due) })]
    case 'course-waiting': return [<GraduationCap />, t('{who} is ready for the practical part of {name}', { who: d.who, name: d.name })]
    case 'course-passed': return [<Award />, t('You have passed {name}', { name: d.name })]
    case 'proposal': return [<TrendingUp />, t('{who} proposes {rank} for {name}', { who: d.who, rank: d.rank, name: d.name })]
    case 'proposal-yes': return [<TrendingUp />, t('Approved: {name} is now {rank}', { name: d.name, rank: d.rank })]
    case 'proposal-no': return [<TrendingUp />, t('Denied: {rank} for {name}', { name: d.name, rank: d.rank })]
    case 'sanction': return [<Gavel />, t('You have been given a sanction: {name}', { name: d.name })]
    case 'sanction-off': return [<Gavel />, t('A sanction was taken back: {name}', { name: d.name })]
    case 'sanction-limit': return [<Gavel />, t('{who} has reached {n} points of sanctions', { who: d.who, n: d.n })]
    case 'sanction-reply': return [<Gavel />, t('{who} answered a sanction', { who: d.who })]
    case 'spot': return [<Ticket />, t('A spot is free and it is yours: {name}, {when}', { name: d.name, when: on(d.at) })]
    case 'session-off': return [<CalendarOff />, t('It was cancelled: {name}, {when}', { name: d.name, when: on(d.at) })]
    case 'session-moved': return [<CalendarClock />, t('{name} is now on {when}', { name: d.name, when: on(d.to) })]
    case 'absent': return [<CalendarOff />, t('You are marked as absent in {name}, {when}. If it is wrong, tell whoever hosted it', { name: d.name, when: on(d.at) })]
    case 'attendance': return [<CalendarCheck />, t('{a} of {b} came to {name}, {when}', { a: d.came, b: d.total, name: d.name, when: on(d.at) })]
    case 'case-new': return [<Inbox />, `${d.kind}: ${d.title}`]
    case 'case-reply': return [<Inbox />, t('There is an answer to your case: {title}', { title: d.title })]
    case 'case-back': return [<Inbox />, t('There is a new message in a case: {title}', { title: d.title })]
    case 'case-closed': return [<Inbox />, t('Your case is closed: {title}', { title: d.title })]
    case 'case-yours': return [<Inbox />, t('You now attend to a case: {title}', { title: d.title })]
    case 'case-anon': return [<Inbox />, t('There is news in a case you sent without your name')]
    case 'report': return [<ChartColumn />, t('The report of the week of {date} is ready', { date: isoDate(d.from) })]
    case 'auto': return [<Zap />, d.text]
    case 'auto-paused': return [<TriangleAlert />, t('The automation “{name}” stopped: it was going to apply to {n} people at once', { name: d.name, n: d.n })]
    case 'claim': return [<Ticket />, t('{who} claimed {slot} in your session, {when}', { who: d.who, slot: d.slot, when: `${shortDate(+d.at)}, ${clock(+d.at)}` })]
    case 'policy': return [<FileText />, t('There is a policy to sign: {title}', { title: d.title })]
    case 'answer': return [<ClipboardPen />, d.who ? t('{who} answered {form}', { who: d.who, form: d.form }) : t('Someone answered {form}', { form: d.form })]
    case 'form-yes': return [<ClipboardPen />, t('Accepted: {form}', { form: d.form })]
    default: return [<ClipboardPen />, t('There is an answer to {form}', { form: d.form })]
  }
}
export function Bell({ onDoc, onTask, onCourse, onCase, onSession, onProposals }: { onCase: (id: string) => void; onSession: (id: string) => void; onDoc: (id: string) => void; onTask: (id: string) => void; onCourse: (id: string) => void; onProposals: () => void }) {
  const { ws, send } = useWs(), data = useData<Item[]>('/notifications'), [open, set] = useState(false), box = useRef<HTMLDivElement>(null), [, go] = useLocation()
  const fresh = data.data?.filter((x) => !x.seen).length ?? 0
  useEffect(() => {
    if (!open) return
    const out = (e: Event) => { if (e instanceof KeyboardEvent ? e.key === 'Escape' : !box.current?.contains(e.target as Node)) set(false) }
    addEventListener('pointerdown', out); addEventListener('keydown', out)
    return () => { removeEventListener('pointerdown', out); removeEventListener('keydown', out) }
  }, [open])
  const toggle = () => { set(!open); if (open && fresh && !ws.me.viewing) send('/notifications/seen', 'POST').then(() => refreshTopic('notifications')) }
  useEffect(() => { if (open || !fresh || !box.current?.dataset.was) return; send('/notifications/seen', 'POST').then(() => refreshTopic('notifications'), () => {}); delete box.current.dataset.was }, [open])
  useEffect(() => { if (open && box.current) box.current.dataset.was = '1' }, [open])
  const follow = (x: Item) => { set(false); const [kind, id] = x.link.split(':'); if (kind === 'doc') onDoc(id); else if (kind === 'task') onTask(id); else if (kind === 'course') onCourse(id); else if (kind === 'case') onCase(id); else if (kind === 'session') onSession(id); else if (kind === 'report') go(`/c/${ws.id}/report/${id}`); else if (kind === 'automations') go(`/c/${ws.id}/settings/automations`); else if (x.kind === 'auto' && kind !== 'person') return; else if (kind === 'proposals') onProposals(); else if (kind === 'person') go(`/c/${ws.id}/people/${id}`); else if (kind === 'form') go(`/c/${ws.id}/forms/${id}/answers`); else if (kind === 'apply') window.open(`/f/${ws.id}/${id}`); else if (x.kind === 'rank' || x.kind.startsWith('department')) go(`/c/${ws.id}/people/${ws.me.id}${x.kind === 'rank' ? '/history' : ''}`); else { const want = { mention: 'wall', notice: 'notices', 'notice-yes': 'notices', 'notice-no': 'notices', claim: 'sessions', 'session-off': 'sessions', 'case-anon': 'cases' }[x.kind], p = ws.pages.find((y) => y.template === want); if (p) go(`/c/${ws.id}/${p.slug}`) } }
  return <div className="bell" ref={box}><IconButton label={fresh ? t('Notifications, {n} new', { n: fresh }) : t('Notifications')} aria-expanded={open} onClick={toggle}><BellIcon size={19} />{fresh > 0 && <span className="count">{fresh > 9 ? '9+' : fresh}</span>}</IconButton>
    {open && <div className="popover notices-pop"><h3>{t('Notifications')}</h3>{data.data?.length ? <ul>{data.data.map((x) => { const [icon, text] = say(x); return <li key={x.id}><button type="button" className={x.seen ? '' : 'fresh'} onClick={() => follow(x)}>{icon}<span>{text}<small>{ago(x.at)}</small></span></button></li> })}</ul> : <Empty>{t('You are up to date.')}</Empty>}</div>}</div>
}
