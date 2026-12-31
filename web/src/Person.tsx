// The page of one person: who they are, what they do and what happened with them.
import { useContext, useEffect, useState, type ReactNode } from 'react'
import { Link, Redirect } from 'wouter'
import { ArrowUpRight, Building2, Cake, CalendarOff, Check, Clock, Crown, Gavel, Moon, Pencil, Plus, Shield, Sun, Trash2, TrendingUp, X } from 'lucide-react'
import type { Came } from '../../shared/sessions.ts'
import { CAME_SAYS, CAME_TAG } from './Sessions.tsx'
import { BUILT_IN, isBuiltIn, type ProfileField } from '../../shared/profile.ts'
import type { Person } from '../../shared/types.ts'
import { OnlineCtx, refreshAll, useData, useWs } from './api.ts'
import { ago, clock, duration, fullDate, getLang, isoDate, monthDay, number, shortDate, since, t } from './i18n.ts'
import { Avatar, Button, ColorField, Dialog, Empty, IconButton, ImageField, Long, Segments, Select, Skeleton, Text, Toggle, toast, zones } from './ui.tsx'
import { Load, Who, WhoLink } from './blocks/kit.tsx'
import type { Next } from '../../shared/promotion.ts'
import { PassedCourses } from './Training.tsx'
import { NextCards } from './Promotion.tsx'
import { ProposalForm, ProposalItem, SanctionForm, SanctionsTab, type Proposal } from './Discipline.tsx'
import { MarkControl, MarkNote, type QuotaPerson } from './Marks.tsx'
import type { Extra } from '../../shared/mini.ts'
import { Extras, Mini, MiniText, type MiniProps } from './Mini.tsx'
import { AddMinutes } from './Minutes.tsx'
import { AssignDepartments } from './Permissions.tsx'
import { PersonSelect } from './blocks/team.tsx'
import { NoticeForm, canRevoke, RevokeNote, RevokeNotice } from './blocks/work.tsx'


type Detail = ProfileField & { value?: any; canEdit: boolean }
type Full = Person & {
  role: string; roleId: string; rank: number; teams: { name: string; color: string; head?: boolean }[]; leads?: boolean; canAssign: boolean; away: boolean; about: string; cover: string; coverImage: string
  fields: Detail[]; manager: Person | null; reports: Person[]; minutes: number | null; lastSeen: number | null; canEdit: boolean; canRank: boolean; maxRank: number; canSanction: boolean; canPropose: boolean; sanctions: boolean; suspended: number
}
export const fieldName = (f: ProfileField) => f.name || (isBuiltIn(f.kind) ? t(BUILT_IN[f.kind]) : '')
const months = () => Array.from({ length: 12 }, (_, i): [string, string] => [String(i + 1).padStart(2, '0'), new Intl.DateTimeFormat(getLang(), { month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2024, i, 1)))])
const isToday = (s?: string) => !!s && new Date().toLocaleDateString('sv').slice(5) === s

function useMinute() { const [now, set] = useState(Date.now()); useEffect(() => { const i = setInterval(() => set(Date.now()), 15_000); return () => clearInterval(i) }, []); return now }
const wall = (zone: string | undefined, now: number) => { const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(now).map((x) => [x.type, +x.value])); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) }
/** What time it is for them, and how far that is from us. */
function LocalTime({ zone, far }: { zone: string; far?: boolean }) {
  const now = useMinute(), there = wall(zone, now), gap = Math.round((there - wall(undefined, now)) / 1_800_000) / 2, h = new Date(there).getUTCHours()
  return <span className="local-time">{h >= 7 && h < 20 ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}{new Intl.DateTimeFormat(getLang(), { hour: '2-digit', minute: '2-digit', timeZone: zone }).format(now)}
    {far && gap !== 0 && <small>{gap > 0 ? t('{n} h ahead of you', { n: number(gap) }) : t('{n} h behind you', { n: number(-gap) })}</small>}</span>
}

export function PersonPage({ id, tab }: { id: number; tab: string }) {
  const { ws, can } = useWs(), data = useData<Full>(`/staff/${id}`), here = useContext(OnlineCtx), [edit, setEdit] = useState(false), [rank, setRank] = useState(false), [form, setForm] = useState<'propose' | 'sanction' | 'departments' | null>(null)
  const base = `/c/${ws.id}/people/${id}`, self = id === ws.me.id
  if (!data.data) return data.error ? <Empty action={<Link className="btn soft" href={`/c/${ws.id}`}>{t('Go back')}</Link>}>{data.error}</Empty> : <div className="person"><Skeleton rows={6} /></div>
  const p = data.data, zone = p.fields.find((f) => f.kind === 'timezone')?.value as string | undefined, joined = p.fields.find((f) => f.kind === 'joined')?.value as string | undefined
  const tabs: [string, string][] = [['', t('Details')], ...(p.minutes !== null ? [['activity', t('Activity')] as [string, string]] : []), ['history', t('History')], ['time-off', t('Time off')], ...(p.sanctions ? [['sanctions', t('Sanctions')] as [string, string]] : [])]
  if (!tabs.some(([k]) => k === tab)) return <Redirect to={base} replace />
  const facts: [string, ReactNode][] = [
    ...(zone ? [[t('Their time'), <LocalTime zone={zone} />] as [string, ReactNode]] : []),
    ...(joined ? [[t('In the group'), since(joined)] as [string, ReactNode]] : []),
    ...(p.minutes !== null ? [[t('This week'), duration(p.minutes)], [t('Last time in game'), p.lastSeen ? ago(p.lastSeen) : t('Never')]] as [string, ReactNode][] : []),
  ]
  return <div className="person">
    <header className="person-top">
      <div className="person-cover" style={{ ...(p.cover && { backgroundColor: p.cover }), ...(p.coverImage && { backgroundImage: `url("${p.coverImage}")` }) }} />
      <div className="person-id">
        <span className={here.some((x) => x.id === id) ? 'person-face live' : 'person-face'}><Avatar p={p} size={112} /></span>
        <div className="person-name"><h1>{p.displayName}</h1><p>@{p.username}</p>
          <div className="row wrap tags">{p.role && <span className="tag rank">{p.role}</span>}{p.teams.map((g) => <span key={g.name} className="tag team"><i className="dot" style={{ background: g.color }} />{g.name}{g.head && <Crown size={13} aria-label={t('Head')} />}</span>)}
            {here.some((x) => x.id === id) && <span className="tag approved">{t('Online')}</span>}{p.away && <span className="tag pending">{t('Away')}</span>}{p.suspended > 0 && <span className="tag denied">{t('Suspended until {date}', { date: shortDate(p.suspended) })}</span>}{isToday(p.fields.find((f) => f.kind === 'birthday')?.value) && <span className="tag praise"><Cake size={14} aria-hidden /> {t('Birthday today')}</span>}</div></div>
        <div className="row wrap person-actions">{p.canRank && <Button small onClick={() => setRank(true)}><Shield size={16} />{t('Change rank')}</Button>}{p.canPropose && !p.canRank && !ws.me.viewing && <Button small onClick={() => setForm('propose')}><TrendingUp size={16} />{t('Propose a rank')}</Button>}{p.canAssign && !ws.me.viewing && <Button small onClick={() => setForm('departments')}><Building2 size={16} />{t('Departments')}</Button>}{p.canSanction && !ws.me.viewing && <Button small onClick={() => setForm('sanction')}><Gavel size={16} />{t('Sanction')}</Button>}{p.canEdit && !ws.me.viewing && <Button small onClick={() => setEdit(true)}><Pencil size={16} />{self ? t('Edit my page') : t('Edit')}</Button>}
          <a className="btn soft small" href={`https://www.roblox.com/users/${p.id}/profile`} target="_blank" rel="noopener noreferrer">{t('Open in Roblox')}<ArrowUpRight size={16} aria-hidden /></a></div>
      </div>
      {p.about && <p className="person-about">{p.about}</p>}
      {facts.length > 0 && <dl className="person-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      <nav className="person-tabs" aria-label={p.displayName}>{tabs.map(([k, l]) => <Link key={k} href={k ? `${base}/${k}` : base} replace aria-current={k === tab ? 'page' : undefined}>{l}</Link>)}</nav>
    </header>
    <div className="person-body" key={tab}>{tab === '' ? <Details p={p} onEdit={() => setEdit(true)} /> : tab === 'activity' ? <Activity p={p} /> : tab === 'history' ? <History p={p} notes={can('staff.notes')} /> : tab === 'sanctions' ? <SanctionsTab p={p} /> : <TimeOff p={p} />}</div>
    {edit && <EditPerson p={p} onClose={() => setEdit(false)} />}{rank && <ChangeRank p={p} onClose={() => setRank(false)} onPropose={p.canPropose ? () => { setRank(false); setForm('propose') } : undefined} />}{form === 'propose' && <ProposalForm p={p} onClose={() => setForm(null)} />}{form === 'departments' && <AssignDepartments p={p} onClose={() => setForm(null)} />}{form === 'sanction' && <SanctionForm p={p} onClose={() => setForm(null)} />}
  </div>
}
const Card = ({ title, action, children }: { title?: string; action?: ReactNode; children: ReactNode }) => <section className="person-card">{(title || action) && <header><h2>{title}</h2>{action}</header>}{children}</section>

// ---------- Details ----------
function Details({ p, onEdit }: { p: Full; onEdit: () => void }) {
  const people = useData<Person[]>(p.fields.some((f) => f.kind === 'member' && f.value) ? '/people' : null), line = p.manager || p.reports.length
  const { ws } = useWs(), self = p.id === ws.me.id, next = useData<{ list: Next[]; canSet: boolean }>(self || p.canPropose || p.canRank || ws.me.isOwner ? `/staff/${p.id}/next` : null).data, goals = !!next?.list.length
  const show = (f: Detail): ReactNode => {
    const v = f.value
    if (f.kind === 'username') return '@' + p.username
    if (f.kind === 'userId') return p.id
    if (f.kind === 'rank') return p.role || null
    if (f.kind === 'teams') return p.teams.length ? <span className="row wrap">{p.teams.map((g) => <span key={g.name} className="tag team"><i className="dot" style={{ background: g.color }} />{g.name}</span>)}</span> : null
    if (f.kind === 'manager') return p.manager && <WhoLink p={p.manager} size={28} />
    if (v === undefined || v === '') return null
    if (f.kind === 'discord') return '@' + v
    if (f.kind === 'birthday') return monthDay(v)
    if (f.kind === 'timezone') return <>{String(v).split('/').at(-1)!.replaceAll('_', ' ')} <LocalTime zone={v} far /></>
    if (f.kind === 'joined') return <>{fullDate(v)} <small>{since(v)}</small></>
    if (f.kind === 'date') return fullDate(v)
    if (f.kind === 'number') return number(v)
    if (f.kind === 'check') return t('Yes')
    if (f.kind === 'member') { const x = people.data?.find((y) => y.id === v); return x ? <WhoLink p={x} size={28} /> : people.data ? t('No longer in the team') : null }
    if (f.kind === 'link') return <a href={v} target="_blank" rel="noopener noreferrer">{String(v).replace(/^https?:\/\/(www\.)?/, '').slice(0, 60)}</a>
    return f.kind === 'select' ? <span className="tag">{v}</span> : <span className="lines">{v}</span>
  }
  return <div className="person-two">
    <Card><dl className="person-list">{p.fields.map((f) => { const v = show(f); return <div key={f.id}><dt>{fieldName(f)}</dt><dd>{v ?? (f.canEdit ? <button type="button" className="fill-in" onClick={onEdit}><Plus size={15} aria-hidden />{t('Add')}<span className="sr">{fieldName(f)}</span></button> : <span className="muted">{f.kind === 'teams' ? t('None') : t('Not set')}</span>)}</dd></div> })}</dl></Card>
    <div className="person-stack">{goals && <NextCards id={p.id} self={self} name={p.displayName} list={next!.list} canSet={next!.canSet} />}{!!line && <Card title={t('Chain of command')}><ol className="chain">{p.manager && <li><WhoLink p={p.manager} size={40} /></li>}<li className="me"><Who p={p} size={40} sub={p.role} /></li>{p.reports.map((x) => <li key={x.id} className="under"><WhoLink p={x} size={32} /></li>)}</ol></Card>}<PassedCourses id={p.id} /></div>
  </div>
}

function EditPerson({ p, onClose }: { p: Full; onClose: () => void }) {
  const { ws, can, send } = useWs(), mine = p.fields.filter((f) => f.canEdit), self = p.id === ws.me.id
  const [v, set] = useState({ about: p.about, cover: p.cover, coverImage: p.coverImage }), [data, setAll] = useState<Record<string, any>>(Object.fromEntries(mine.map((f) => [f.id, f.value ?? ''])))
  const local = Intl.DateTimeFormat().resolvedOptions().timeZone, pictures = can('wall.post') || can('design') || can('look') || can('forms.manage')
  const save = async () => {
    const changed = Object.fromEntries(mine.filter((f) => String(data[f.id] ?? '') !== String(f.value ?? '')).map((f) => [f.id, data[f.id] ?? '']))
    if (Object.values(changed).some((x) => typeof x === 'string' && /^(-\d\d|\d\d-)$/.test(x))) throw new Error(t('Choose the day and the month.'))
    await send(`/staff/${p.id}/info`, 'PATCH', { ...v, data: changed }); refreshAll(); toast(t('Saved')); onClose()
  }
  return <Dialog wide title={self ? t('Edit my page') : t('Edit {name}', { name: p.displayName })} onClose={onClose}>
    <Long label={t('About')} rows={2} value={v.about} onChange={(about) => set({ ...v, about: about.slice(0, 300) })} placeholder={t('A line about you: what you do, when you are around…')} />
    <ColorField label={t('Cover color')} value={v.cover || ws.theme.accent} onChange={(cover) => set({ ...v, cover })} />
    {pictures && <ImageField label={t('Cover image')} value={v.coverImage} onChange={(coverImage) => set({ ...v, coverImage })} />}
    <div className="person-form">{mine.map((f) => { const label = fieldName(f), val = data[f.id] ?? '', put = (x: any) => setAll({ ...data, [f.id]: x })
      if (f.kind === 'birthday') { const [m = '', d = ''] = String(val).split('-'), next = (a: string, b: string) => put(a || b ? `${a}-${b}` : ''); return <fieldset key={f.id} className="field"><legend>{label}</legend><div className="row"><select aria-label={t('Day')} value={d} onChange={(e) => next(m, e.target.value)}><option value="">{t('Day')}</option>{Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, '0')).map((x) => <option key={x} value={x}>{+x}</option>)}</select>
        <select aria-label={t('Month')} value={m} onChange={(e) => next(e.target.value, d)}><option value="">{t('Month')}</option>{months().map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div><small>{t('The year is never asked or kept.')}</small></fieldset> }
      if (f.kind === 'timezone') return <div key={f.id} className="field"><Select label={label} value={val} onChange={put} options={[['', t('Not set')], ...zones()]} />{self && val !== local && <button type="button" className="fill-in" onClick={() => put(local)}><Clock size={15} aria-hidden />{t('Use {zone}', { zone: local.replaceAll('_', ' ') })}</button>}</div>
      if (f.kind === 'manager' || f.kind === 'member') return <PersonSelect key={f.id} label={label} value={String(val)} onChange={(x) => put(x && +x)} />
      if (f.kind === 'long') return <Long key={f.id} label={label} rows={3} value={val} onChange={put} />
      if (f.kind === 'check') return <Toggle key={f.id} label={label} value={!!val} onChange={put} />
      if (f.kind === 'select') return <Select key={f.id} label={label} value={val} onChange={put} options={[['', t('Not set')], ...(f.options ?? []).map((o): [string, string] => [o, o])]} />
      return <Text key={f.id} label={label} type={({ joined: 'date', date: 'date', number: 'number', link: 'url' } as Record<string, string>)[f.kind] ?? 'text'} value={val} onChange={put} /> })}</div>
    <div className="row end"><Button onClick={onClose}>{t('Cancel')}</Button><Button kind="main" onClick={save}>{t('Save')}</Button></div>
  </Dialog>
}
function ChangeRank({ p, onClose, onPropose }: { p: Full; onClose: () => void; onPropose?: () => void }) {
  const { ws, send } = useWs(), [to, set] = useState(p.roleId), now = ws.roles.find((r) => r.id === p.roleId), next = ws.roles.find((r) => r.id === to)
  return <Dialog title={t('Change rank')} onClose={onClose}><p className="muted">{t('It changes in the Roblox group too, and stays in their history.')}</p>
    <Select label={t('New rank')} value={to} onChange={set} options={ws.roles.filter((r) => r.rank <= p.maxRank || r.id === p.roleId).map((r) => [r.id, r.name])} />
    {onPropose && <button type="button" className="link" onClick={onPropose}>{t('Propose it so someone else decides')}</button>}
    <div className="row end"><Button onClick={onClose}>{t('Cancel')}</Button><Button kind="main" disabled={to === p.roleId} onClick={async () => { await send(`/staff/${p.id}/rank`, 'POST', { roleId: to }); refreshAll(); toast(t('Rank changed')); onClose() }}>{next && now && to !== p.roleId ? (next.rank > now.rank ? t('Promote to {rank}', { rank: next.name }) : t('Demote to {rank}', { rank: next.name })) : t('Change rank')}</Button></div></Dialog>
}

// ---------- Activity ----------
type Visit = { id: string; start: number; end: number; job: string; note: string; game: string | null; author: string | null; extra?: Extra[] }
type Work = { weeks: { from: string; minutes: number }[]; visits: Visit[]; sessions: { id: string; title: string; typeId: string; start: number; hosts: boolean; slot: string; state: Came }[]; quotas: { id: string; name: string; metric: string; unit: string; target: number; endsAt: number; people: QuotaPerson[] }[] }
function Activity({ p }: { p: Full }) {
  const { ws, can, send } = useWs(), data = useData<Work>(`/staff/${p.id}/activity`), [all, setAll] = useState(false), [add, setAdd] = useState(false)
  return <Load from={data}>{(d) => {
    const top = Math.max(60, ...d.weeks.map((x) => x.minutes)), hours = Math.ceil(top / 60) * 60, total = d.weeks.reduce((a, x) => a + x.minutes, 0), amount = (metric: string, n: number) => (metric === 'minutes' ? duration(n) : number(n))
    return <div className="person-two">
      <div className="person-stack">
        <Card title={t('Last 12 weeks')}><figure className="chart"><figcaption>{t('{time} in total, {week} a week on average', { time: duration(total), week: duration(Math.round(total / 12)) })}</figcaption>
          <div className="bars" style={{ '--n': 12 } as React.CSSProperties}><span className="axis top">{duration(hours)}</span>{d.weeks.map((x, i) => <div key={x.from} className="bar" role="img" tabIndex={0} aria-label={`${t('Week of {date}', { date: isoDate(x.from) })}: ${duration(x.minutes)}`}><i style={{ height: `${(x.minutes / hours) * 100}%` }} /><span className="tip">{t('Week of {date}', { date: isoDate(x.from) })}<b>{duration(x.minutes)}</b></span>{(11 - i) % 2 === 0 && <em>{isoDate(x.from)}</em>}</div>)}</div></figure></Card>
        <Card title={t('Visits')}>{can('activity.manage') && !ws.me.viewing && <div><Button small onClick={() => setAdd(true)}><Plus size={15} />{t('Add minutes')}</Button></div>}{add && <AddMinutes to={p} onClose={() => setAdd(false)} />}{d.visits.length ? <><ul className="log">{(all ? d.visits : d.visits.slice(0, 8)).map((v) => <li key={v.id}><div>{shortDate(v.start)}{v.job !== 'manual' && <small>{clock(v.start)} – {clock(v.end)}{v.game && `, ${v.game}`}</small>}{v.job === 'manual' && <small>{[v.note, v.author ? t('Added by {name}', { name: v.author }) : t('Added by hand')].filter(Boolean).join('. ')}</small>}<Extras x={v.extra} /></div><b>{duration(Math.floor((v.end - v.start) / 60000))}</b>{can('activity.manage') && <IconButton label={t('Remove')} onClick={() => send(`/activity/${v.id}`, 'DELETE').then(refreshAll, (e) => toast(e.message, true))}><Trash2 size={16} /></IconButton>}</li>)}</ul>{!all && d.visits.length > 8 && <Button small onClick={() => setAll(true)}>{t('Show all')}</Button>}</> : <p className="muted">{t('No visits yet.')}</p>}</Card>
      </div>
      <div className="person-stack">
        {d.quotas.length > 0 && <Card title={t('Quotas')}><div className="quotas">{d.quotas.map((q) => { const x = q.people[0]; return <section key={q.id}><div className="row between"><h3>{q.name}</h3>{x.value >= q.target && <span className="tag approved"><Check size={13} aria-hidden /> {t('Done')}</span>}</div><span className="meter" role="progressbar" aria-label={q.name} aria-valuenow={x.value} aria-valuemax={q.target}><i style={{ width: `${Math.min(100, (x.value / q.target) * 100)}%` }} /></span>{x.mark !== undefined && <MarkNote x={x} />}{x.canMark && !ws.me.viewing && <MarkControl q={q} x={x} />}<small>{x.away ? t('Away, not counted') : t('{done} of {target}', { done: amount(q.metric, x.value), target: amount(q.metric, q.target) })}</small></section> })}</div></Card>}
        {can('sessions.view') && <Card title={t('Sessions')}>{d.sessions.length ? <ul className="log">{d.sessions.map((s) => { const y = ws.sessionTypes.find((z) => z.id === s.typeId); return <li key={s.id}><i className="dot big" style={{ background: y?.color }} /><div><b>{s.title || y?.name}</b><small>{shortDate(s.start)}, {clock(s.start)}</small></div><span className="tag">{s.hosts ? t('Host') : s.slot}</span>{s.state && <span className={`tag ${CAME_TAG[s.state]}`}>{CAME_SAYS()[s.state]}</span>}</li> })}</ul> : <p className="muted">{t('No sessions yet.')}</p>}</Card>}
      </div></div>
  }}</Load>
}

// ---------- History ----------
type Entry = { id: string; kind: string; body: string; at: number; author: Person; extra?: Extra[] }
function History({ p, notes }: { p: Full; notes: boolean }) {
  const { can, send } = useWs(), data = useData<Entry[]>(`/staff/${p.id}/log`), [only, setOnly] = useState(''), [open, set] = useState(false)
  const kinds: Record<string, string> = { note: t('Note'), warning: t('Warning'), praise: t('Praise'), rank: t('Rank change') }
  const asked = useData<Proposal[]>(`/staff/${p.id}/proposals`)
  return <>{!!asked.data?.length && <Card title={t('Rank proposals')}><ul className="cases">{asked.data.map((x) => <ProposalItem key={x.id} x={x} />)}</ul></Card>}<Card title={notes ? t('History') : t('Rank changes')} action={can('staff.write') && <Button small onClick={() => set(true)}><Plus size={16} />{t('Write')}</Button>}><Load from={data}>{(d) => { const used = Object.keys(kinds).filter((k) => d.some((x) => x.kind === k)), rows = d.filter((x) => !only || x.kind === only)
    return <>{used.length > 1 && <div className="chips"><button type="button" aria-pressed={!only} onClick={() => setOnly('')}>{t('All')}</button>{used.map((k) => <button type="button" key={k} aria-pressed={only === k} onClick={() => setOnly(only === k ? '' : k)}>{kinds[k]} <small>{d.filter((x) => x.kind === k).length}</small></button>)}</div>}
      {rows.length ? <ol className="timeline">{rows.map((l) => <li key={l.id} className={l.kind}><div className="row between"><span className={`tag ${l.kind}`}>{kinds[l.kind]}</span><span className="row tight"><time dateTime={new Date(l.at).toISOString()}>{ago(l.at)}</time>{l.kind !== 'rank' && can('staff.delete') && <IconButton label={t('Delete')} onClick={() => send(`/log/${l.id}`, 'DELETE').then(refreshAll, (e) => toast(e.message, true))}><Trash2 size={16} /></IconButton>}</span></div><p>{l.body}</p><Extras x={l.extra} /><small>{t('By {name}', { name: l.author.displayName })}</small></li>)}</ol> : <p className="muted">{t('Nothing written yet.')}</p>}</> }}</Load>
    {open && <WriteEntry p={p} onClose={() => set(false)} />}</Card></>
}
/** Warnings are sanctions now. The old ones are still shown. */
const KINDS = () => ({ note: t('Note'), praise: t('Praise') })
export function WriteEntry({ p, onClose, preview }: MiniProps & { p: Person; onClose: () => void }) {
  const { send } = useWs(), [kind, setKind] = useState('note'), [body, setBody] = useState('')
  return <Mini id="history" preview={preview} name={p.displayName} onClose={onClose} texts={{ body }} onSend={(extra) => send(`/staff/${p.id}/log`, 'POST', { kind, body, extra })} left={<small className="muted">{t('Only who can read notes sees it. {name} does not.', { name: p.displayName })}</small>} fields={{
    kind: (f) => <Segments label={f.label} value={kind} onChange={setKind} options={Object.entries(KINDS())} />, body: (f) => <MiniText long f={f} value={body} onChange={setBody} /> }} />
}

// ---------- Time off ----------
type Notice = { note?: string; id: string; start: string; end: string; status: string; reason: string; extra?: Extra[] }
function TimeOff({ p }: { p: Full }) {
  const { ws, can, send } = useWs(), self = p.id === ws.me.id, data = useData<Notice[]>(`/staff/${p.id}/notices`), [open, set] = useState(false), today = new Date().toLocaleDateString('sv')
  const label: Record<string, string> = { pending: t('Pending'), approved: t('Approved'), denied: t('Denied'), revoked: t('Revoked') }, [back, setBack] = useState<Notice | null>(null), days = (n: Notice) => Math.round((Date.parse(n.end) - Date.parse(n.start)) / 86400_000) + 1
  const act = (id: string, status: string) => send(`/notices/${id}`, 'PATCH', { status }).then(() => { refreshAll(); toast(label[status]) })
  return <Card title={t('Time off')} action={self && can('notices.request') && <Button small onClick={() => set(true)}><Plus size={16} />{t('Request time off')}</Button>}><Load from={data}>{(d) => d.length ? <ul className="log">{d.map((n) => <li key={n.id} className={n.end < today ? 'past' : ''}><CalendarOff size={19} aria-hidden /><div><b>{n.start === n.end ? isoDate(n.start) : `${isoDate(n.start)} – ${isoDate(n.end)}`}</b><small>{days(n) === 1 ? t('1 day') : t('{n} days', { n: days(n) })}{n.start <= today && n.end >= today && n.status === 'approved' && `, ${t('now')}`}</small>{n.reason && <span>{n.reason}</span>}<RevokeNote n={n} /><Extras x={n.extra} /></div>
    {n.status === 'pending' && !self && (can('notices.manage') || p.leads) ? <div className="row"><Button small onClick={() => act(n.id, 'approved')}><Check size={16} />{t('Approve')}</Button><IconButton label={t('Deny')} onClick={() => act(n.id, 'denied').catch((e) => toast(e.message, true))}><X size={16} /></IconButton></div> : <><span className={`tag ${n.status}`}>{label[n.status]}</span>{canRevoke(n, today) && (!self || ws.me.isOwner) && (can('notices.manage') || p.leads) && !ws.me.viewing && <Button small kind="quiet" onClick={() => setBack(n)}>{t('Revoke')}</Button>}</>}</li>)}</ul> : <p className="muted">{self ? t("You haven't asked for time off.") : t('No time off.')}</p>}</Load>
    {open && <NoticeForm onClose={() => set(false)} />}{back && <RevokeNotice n={{ ...back, person: p }} onClose={() => setBack(null)} />}</Card>
}

