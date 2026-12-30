// Small blocks: one number, one list or one drawing each. Their data comes from server/widgets.ts.
import { useContext, useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { Link } from 'wouter'
import { ArrowBigUp, ArrowRight, ArrowUpRight, Cake, Check, Moon, PenLine, Sun } from 'lucide-react'
import type { Person } from '../../../shared/types.ts'
import { refreshAll, refreshTopic, SampleCtx, useData, useWs } from '../api.ts'
import { ago, clock, duration, getLang, isoDate, monthDay, number, shortDate, since, t } from '../i18n.ts'
import { Icon } from '../icons.tsx'
import { PEOPLE, samples } from '../sample.ts'
import { Avatar, Button, Empty, toast } from '../ui.tsx'
import { Goes, useFill } from './design.tsx'
import { Load, Panel, Who, WhoLink, type BlockProps } from './kit.tsx'
import { DocDialog } from './library.tsx'
import { Md } from './team.tsx'
import type { FormRow } from './forms.tsx'

const HOUR = 3600_000, DAY = 24 * HOUR
/** Runs again every so often, for clocks and countdowns. */
export function useNow(every = 30_000) { const [now, set] = useState(Date.now()); useEffect(() => { const i = setInterval(() => set(Date.now()), every); return () => clearInterval(i) }, [every]); return now }
const NoStaff = () => <Empty>{t("Your rank can't see the staff list.")}</Empty>
const Hidden = () => <Empty>{t('Your company keeps this detail private or does not use it.')}</Empty>
const lines = (s: unknown) => [...new Set(String(s ?? '').split('\n').map((x) => x.trim()).filter(Boolean))]
const hourAt = (zone: string, now: number) => { try { return +new Intl.DateTimeFormat('en-US', { timeZone: zone, hour: 'numeric', hourCycle: 'h23' }).format(now) } catch { return 12 } }
const timeAt = (zone: string | undefined, now: number) => { try { return new Intl.DateTimeFormat(getLang(), { timeZone: zone || undefined, hour: '2-digit', minute: '2-digit' }).format(now) } catch { return clock(now) } }
const awake = (h: number) => h >= 8 && h < 23

// ---------- For any section ----------
export const RichBlock = ({ block }: BlockProps) => { const fill = useFill(); return <div className="panel"><div className="panel-body"><Md>{fill(block.props.text ?? '')}</Md></div></div> }

export function CalloutBlock({ block: { props: p } }: BlockProps) {
  const fill = useFill()
  return <div className={`callout-in ${p.tone ?? 'info'}`}><span className="callout-icon"><Icon name={p.icon || 'Megaphone'} size={22} /></span><div>{p.title && <h2>{fill(p.title)}</h2>}{p.text && <Md>{fill(p.text)}</Md>}</div></div>
}
export function CountdownBlock({ block }: BlockProps) {
  const { props: p } = block, now = useNow(1000), end = Number(p.when) || (Math.ceil(Date.now() / DAY) + 7) * DAY, left = Math.max(0, end - now), parts: [number, string][] = [[Math.floor(left / DAY), t('days')], [Math.floor(left / HOUR) % 24, t('hours')], [Math.floor(left / 60_000) % 60, t('minutes')], [Math.floor(left / 1000) % 60, t('seconds')]]
  return <div className="count-in"><h2>{p.title || t('Countdown')}</h2>{left > 0 ? <div className="count" role="timer" aria-label={parts.slice(0, 3).map(([n, l]) => `${n} ${l}`).join(', ')}>{parts.map(([n, l]) => <span key={l} aria-hidden><b>{String(n).padStart(2, '0')}</b><small>{l}</small></span>)}</div> : <p className="count-done">{p.done || t('It is time!')}</p>}</div>
}
export function ClockBlock({ block: { props: p } }: BlockProps) {
  const { ws } = useWs(), now = useNow(5000), zone = p.zone || ws.timezone, day = awake(hourAt(zone, now))
  return <div className="stat-in clock-in"><span>{day ? <Sun size={15} aria-hidden /> : <Moon size={15} aria-hidden />}{p.title || String(zone).split('/').at(-1)!.replaceAll('_', ' ')}</span><b>{timeAt(zone, now)}</b></div>
}
export type QuickLink = { text: string; href: string }
export const readLinks = (s: unknown): QuickLink[] => { try { const x = JSON.parse(String(s || '[]')); return Array.isArray(x) ? x.filter((l) => l && typeof l.text === 'string' && typeof l.href === 'string').slice(0, 30) : [] } catch { return [] } }
export function LinksBlock({ block }: BlockProps) {
  const list = readLinks(block.props.links)
  return <Panel block={block} title={t('Links')}>{list.length ? <ul className="quick">{list.map((l, i) => <li key={i}><Goes href={l.href}><span className="clip">{l.text || l.href}</span>{l.href.startsWith('page:') ? <ArrowRight size={16} aria-hidden /> : <ArrowUpRight size={16} aria-hidden />}</Goes></li>)}</ul> : <Empty>{t('Add links from the panel on the right.')}</Empty>}</Panel>
}

type Poll = { live: boolean; total?: number; votes: Record<string, number> | null; mine: string }
export function PollBlock({ block }: BlockProps) {
  const { ws, send } = useWs(), { props: p } = block, options = lines(p.options).slice(0, 12), [again, setAgain] = useState(false)
  const data = useData<Poll>(`/polls/${block.id}`, { live: true, total: 12, mine: options[0] ?? '', votes: Object.fromEntries(options.map((o, i) => [o, [6, 4, 2][i] ?? 1])) })
  const vote = async (choice: string) => { await send(`/polls/${block.id}`, 'POST', { choice }); setAgain(false); refreshTopic('polls') }
  return <Panel block={{ ...block, props: { ...p, title: p.question } }} title={t('Poll')}><Load from={data}>{(d) => { const results = d.votes && !again && (d.mine || p.closed), total = d.total ?? 0, top = Math.max(1, ...Object.values(d.votes ?? {}))
    return !options.length ? <Empty>{t('Write the options in the panel on the right, one per line.')}</Empty> : <div className="poll-in">{options.map((o) => { const n = d.votes?.[o] ?? 0, share = total ? Math.round((n / total) * 100) : 0
      return results ? <div key={o} className={o === d.mine ? 'poll-row mine' : 'poll-row'}><i style={{ width: `${share}%` }} className={n === top && n > 0 ? 'top' : ''} /><span>{o}{o === d.mine && <Check size={15} aria-label={t('Your vote')} />}</span><b>{share}%</b></div>
        : <button type="button" key={o} className="poll-row" disabled={!d.live || !!ws.me.viewing || !!p.closed} aria-pressed={o === d.mine} onClick={() => vote(o).catch((e) => toast(e.message, true))}><span>{o}</span></button> })}
      <p className="muted small-text">{total === 1 ? t('1 vote') : t('{n} votes', { n: number(total) })}{p.closed ? `. ${t('Closed')}` : results ? <> <button type="button" className="fill-in" onClick={() => setAgain(true)}>{t('Change my vote')}</button></> : d.live ? `. ${t('You see the result when you vote.')}` : `. ${t('Save the canvas to start the poll.')}`}</p></div> }}</Load></Panel>
}

// ---------- Wall ----------
type Post = { id: string; person: Person; body: string; image: string; pinned: boolean; at: number }
export function PinnedBlock({ block }: BlockProps) {
  const { can } = useWs(), data = useData<Post[]>(can('wall.view') ? '/posts?limit=1' : null, samples.posts().slice(0, 1))
  if (!can('wall.view')) return null
  return <Load from={data}>{(d) => { const p = d[0]; return !p ? <div className="panel"><Empty>{t('Pin a post on the wall and it will be shown here, large.')}</Empty></div>
    : <article className={p.image ? 'pinned-in with-image' : 'pinned-in'}>{p.image && <img src={p.image} alt="" />}<div><Md>{p.body}</Md><WhoLink p={p.person} size={32} sub={ago(p.at)} /></div></article> }}</Load>
}

// ---------- Activity ----------
const seesAll = (block: BlockProps['block'], can: (p: 'activity.all') => boolean) => (block.props.scope === 'all' && can('activity.all') ? 'all' : 'mine')
export function HeatmapBlock({ block }: BlockProps) {
  const { can } = useWs(), scope = seesAll(block, can), weeks = Number(block.props.weeks ?? 18)
  const data = useData<{ date: string; minutes: number }[]>(`/widget/days?scope=${scope}&weeks=${weeks}`, Array.from({ length: weeks * 7 - 2 }, (_, i) => ({ date: new Date(Date.now() - (weeks * 7 - 3 - i) * DAY).toISOString().slice(0, 10), minutes: [0, 40, 90, 0, 130, 60, 20, 75][(i * 5 + (i >> 3)) % 8] })))
  return <Panel block={block} title={scope === 'all' ? t('Team activity by day') : t('My activity by day')}><Load from={data}>{(d) => { const top = Math.max(1, ...d.map((x) => x.minutes)), level = (n: number) => (n ? Math.max(1, Math.ceil((n / top) * 4)) : 0), days = d.filter((x) => x.minutes).length, best = d.reduce((a, x) => (x.minutes > a.minutes ? x : a), d[0])
    return <figure className="heat"><div className="heat-grid" role="img" aria-label={t('{n} days with activity. The best one was {date}, with {time}.', { n: days, date: isoDate(best.date), time: duration(best.minutes) })} style={{ '--n': weeks } as CSSProperties}>{d.map((x) => <i key={x.date} className={`l${level(x.minutes)}`} title={`${isoDate(x.date)}: ${duration(x.minutes)}`} />)}</div>
      <div className="heat-months" aria-hidden style={{ '--n': weeks } as CSSProperties}>{d.filter((_, i) => i % 7 === 0).map((x, i, all) => { const m = x.date.slice(0, 7), show = m !== all[i - 1]?.date.slice(0, 7) && i < all.length - 1 && (i > 0 || all[2]?.date.slice(0, 7) === m); return <span key={x.date}>{show ? new Intl.DateTimeFormat(getLang(), { month: 'short', timeZone: 'UTC' }).format(new Date(x.date)) : ''}</span> })}</div>
      <figcaption><span>{t('{n} days with activity', { n: days })}</span><span className="heat-key">{t('Less')}{[0, 1, 2, 3, 4].map((l) => <i key={l} className={`l${l}`} />)}{t('More')}</span></figcaption></figure> }}</Load></Panel>
}
export function GoalBlock({ block }: BlockProps) {
  const { props: p } = block, hours = Number(p.target ?? 20), scope = p.scope === 'mine' ? 'mine' : 'all', data = useData<{ value: number; endsAt: number }>(`/widget/goal/${block.id}?scope=${scope}&period=${p.period === 'month' ? 'month' : 'week'}`, { value: hours * 60 * 0.68, endsAt: Date.now() + 3 * DAY })
  return <Panel block={block} title={p.period === 'month' ? (scope === 'mine' ? t('My goal this month') : t('Team goal this month')) : scope === 'mine' ? t('My goal this week') : t('Team goal this week')}><Load from={data}>{(d) => { const k = Math.min(1, d.value / (hours * 60)), pct = Math.floor((d.value / (hours * 60)) * 100), C = 2 * Math.PI * 42
    return <div className="ring-in"><svg viewBox="0 0 100 100" role="img" aria-label={`${pct}%`}><circle cx="50" cy="50" r="42" className="ring-back" /><circle cx="50" cy="50" r="42" className="ring-now" strokeDasharray={`${k * C} ${C}`} transform="rotate(-90 50 50)" /><text x="50" y="51">{pct}%</text></svg>
      <p><b>{duration(Math.floor(d.value))}</b> {t('of {n} h', { n: number(hours) })}<small>{pct >= 100 ? t('Goal reached!') : t('Until {date}', { date: shortDate(d.endsAt - 1) })}</small></p></div> }}</Load></Panel>
}
export function HoursBlock({ block }: BlockProps) {
  const { can } = useWs(), scope = seesAll(block, can), data = useData<number[]>(`/widget/hours?scope=${scope}`, [20, 8, 2, 0, 0, 0, 4, 10, 18, 25, 30, 42, 50, 46, 38, 52, 75, 110, 140, 170, 160, 120, 80, 40])
  return <Panel block={block} title={scope === 'all' ? t('When the team plays') : t('When I play')}><Load from={data}>{(d) => { const top = Math.max(...d); if (!top) return <Empty>{t('Not enough activity yet.')}</Empty>
    const best = d.indexOf(top), at = (n: number) => clock(new Date(2024, 0, 1, n)), hh = (n: number) => new Intl.DateTimeFormat(getLang(), { hour: 'numeric' }).format(new Date(2024, 0, 1, n))
    return <figure className="chart"><figcaption>{t('Busiest around {hour}, over the last 4 weeks', { hour: at(best) })}</figcaption><div className="bars" style={{ '--n': 24 } as CSSProperties}>{d.map((n, i) => <div key={i} className={i === best ? 'bar' : 'bar calm'} role="img" tabIndex={0} aria-label={`${at(i)}: ${duration(n)}`}><i style={{ height: `${(n / top) * 100}%` }} /><span className="tip">{at(i)}<b>{duration(n)}</b></span>{i % 6 === 0 && <em>{hh(i)}</em>}</div>)}</div></figure> }}</Load></Panel>
}
export function GroupsBlock({ block }: BlockProps) {
  const { can } = useWs(), by = block.props.by === 'team' ? 'team' : 'rank', data = useData<{ name: string; color: string; people: number; minutes: number }[]>(can('activity.all') ? `/widget/groups?by=${by}` : null, [t('Manager'), t('Supervisor'), t('Staff'), t('Trainee')].map((name, i) => ({ name, color: '', people: 2 + i * 2, minutes: 500 - i * 90 })))
  return <Panel block={block} title={by === 'team' ? t('Activity by team') : t('Activity by rank')}>{!can('activity.all') ? <Empty>{t("Your rank can't see the team's activity.")}</Empty> : <Load from={data}>{(d) => { const each = (x: (typeof d)[0]) => Math.round(x.minutes / x.people), top = Math.max(1, ...d.map(each)); return d.length ? <><p className="muted small-text">{t('Average per person, this week')}</p><Bars rows={d.map((x) => ({ id: x.name, name: x.name, color: x.color, share: each(x) / top, value: duration(each(x)) }))} /></> : <Empty>{t('Nothing here yet.')}</Empty> }}</Load>}</Panel>
}
const Bars = ({ rows }: { rows: { id: string; name: ReactNode; color?: string; share: number; value: ReactNode }[] }) => <ol className="bars-list">{rows.map((r) => <li key={r.id}><span className="clip">{r.color && <i className="dot" style={{ background: r.color }} />}{r.name}</span><b>{r.value}</b><span className="meter"><i style={{ width: `${r.share * 100}%` }} /></span></li>)}</ol>

type QuotaSum = { id: string; name: string; endsAt: number; total: number; done: number; missing: Person[] }
export function QuotaDoneBlock({ block }: BlockProps) {
  const { can } = useWs(), data = useData<QuotaSum[]>(can('activity.all') ? '/widget/quotas' : null, samples.quotas().map((q, i) => ({ id: q.id, name: q.name, endsAt: q.endsAt, total: 9, done: 6 - i * 3, missing: PEOPLE.slice(1, 4) })))
  return <Panel block={block} title={t('Who has met their quotas')}>{!can('activity.all') ? <Empty>{t("Your rank can't see the team's activity.")}</Empty> : <Load from={data}>{(d) => d.length ? <div className="quotas">{d.map((q) => <section key={q.id}><div className="row between"><h3>{q.name}</h3><b>{t('{done} of {target}', { done: q.done, target: q.total })}</b></div><span className="meter" role="progressbar" aria-label={q.name} aria-valuenow={q.done} aria-valuemax={q.total}><i style={{ width: `${q.total ? (q.done / q.total) * 100 : 0}%` }} /></span>
    {q.missing.length > 0 ? <div className="faces-line"><small>{t('Furthest behind')}</small>{q.missing.map((p) => <FaceLink key={p.id} p={p} />)}</div> : <small>{t('Everyone is done.')}</small>}</section>)}</div> : <Empty>{t('No quotas yet.')}</Empty>}</Load>}</Panel>
}
function FaceLink({ p }: { p: Person }) { const { ws } = useWs(); return <Link href={`/c/${ws.id}/people/${p.id}`} className="face-link" aria-label={p.displayName} title={p.displayName}><Avatar p={p} size={28} /></Link> }

// ---------- Sessions ----------
type Session = { id: string; typeId: string; title: string; start: number; minutes: number; host: Person; claims: { slot: string; person: Person }[] }
export function NextSessionBlock({ block }: BlockProps) {
  const { ws, can, send } = useWs(), now = useNow(20_000), mineOnly = block.props.view === 'mine', data = useData<Session[]>(can('sessions.view') ? '/sessions' : null, samples.sessions(ws.sessionTypes[0]?.id ?? ''))
  if (!can('sessions.view')) return <Panel block={block} title={t('Next session')}><Empty>{t("Your rank can't see sessions.")}</Empty></Panel>
  return <Panel block={block} title={mineOnly ? t('My next session') : t('Next session')}><Load from={data}>{(d) => { const s = d.find((x) => x.start + x.minutes * 60_000 > now && (!mineOnly || x.host.id === ws.me.id || x.claims.some((k) => k.person.id === ws.me.id))); if (!s) return <Empty>{mineOnly ? t('You are not in any session yet.') : t('Nothing scheduled.')}</Empty>
    const y = ws.sessionTypes.find((x) => x.id === s.typeId), mine = s.claims.find((k) => k.person.id === ws.me.id), left = s.start - now, free = y?.slots.filter((x) => s.claims.filter((k) => k.slot === x.name).length < x.count) ?? []
    const claim = (slot: string | null) => send(`/sessions/${s.id}/claim`, 'POST', { slot }).finally(refreshAll)
    return <div className="next-in"><span className="next-when" style={{ '--c': y?.color } as CSSProperties}><b>{left <= 0 ? t('Now') : left < HOUR ? t('In {n} min', { n: Math.ceil(left / 60_000) }) : left < DAY ? t('In {n} h', { n: Math.round(left / HOUR) }) : shortDate(s.start)}</b>{left > 0 && clock(s.start)}</span>
      <div className="next-what"><h3>{s.title || y?.name}</h3><Who p={s.host} size={28} sub={t('Host')} /></div>
      {can('sessions.claim') && s.host.id !== ws.me.id && (mine ? <div className="row wrap"><span className="tag approved"><Check size={13} aria-hidden /> {mine.slot || t('You are in')}</span><Button small kind="quiet" onClick={() => claim(null)}>{t('Leave')}</Button></div> : <div className="row wrap">{free.length ? free.map((x) => <Button small key={x.name} onClick={() => claim(x.name)}>{t('Claim: {slot}', { slot: x.name })}</Button>) : <span className="muted">{t('Full')}</span>}</div>)}</div> }}</Load></Panel>
}
export function HostsBlock({ block }: BlockProps) {
  const { can } = useWs(), by = block.props.by === 'attended' ? 'attended' : 'hosted', data = useData<{ person: Person; n: number }[]>(can('sessions.view') ? `/widget/hosts?by=${by}` : null, PEOPLE.map((person, i) => ({ person, n: 9 - i * 2 })))
  return <Panel block={block} title={by === 'attended' ? t('Who attends the most') : t('Who hosts the most')}>{!can('sessions.view') ? <Empty>{t("Your rank can't see sessions.")}</Empty> : <Load from={data}>{(d) => d.length ? <ol className="podium">{d.slice(0, block.props.limit ?? 5).map((x) => <li key={x.person.id}><WhoLink p={x.person} size={32} /><b>{number(x.n)}</b></li>)}</ol> : <Empty>{t('No sessions this month yet.')}</Empty>}</Load>}</Panel>
}

// ---------- Time off ----------
type Notice = { id: string; person: Person; start: string; end: string }
export function CalendarBlock({ block }: BlockProps) {
  const n = Number(block.props.days ?? 21), data = useData<Notice[]>('/notices?view=away', [0, 2, 3].map((k, i) => ({ id: String(k), person: PEOPLE[k], start: new Date(Date.now() + [-1, 3, 8][i] * DAY).toISOString().slice(0, 10), end: new Date(Date.now() + [4, 9, 12][i] * DAY).toISOString().slice(0, 10) })))
  const today = Date.parse(new Date().toLocaleDateString('sv')), days = Array.from({ length: n }, (_, i) => new Date(today + i * DAY)), at = (s: string) => Math.round((Date.parse(s) - today) / DAY)
  return <Panel block={block} title={t('Who will be away')}><Load from={data}>{(d) => { const people = [...new Map(d.filter((x) => at(x.start) < n).map((x) => [x.person.id, x.person])).values()]
    return people.length ? <div className="gantt" style={{ '--n': n } as CSSProperties}><div className="gantt-head" aria-hidden><span />{days.map((x, i) => <small key={i} className={[0, 6].includes(x.getUTCDay()) ? 'weekend' : ''}>{i === 0 || x.getUTCDate() === 1 || x.getUTCDay() === 1 ? new Intl.DateTimeFormat(getLang(), { day: 'numeric', month: i === 0 || x.getUTCDate() === 1 ? 'short' : undefined, timeZone: 'UTC' }).format(x) : ''}</small>)}</div>
      {people.map((p) => <div key={p.id} className="gantt-row"><WhoLink p={p} size={28} />{days.map((x, i) => <i key={i} className={[0, 6].includes(x.getUTCDay()) ? 'weekend' : ''} style={{ gridColumn: i + 2 }} />)}{d.filter((x) => x.person.id === p.id && at(x.start) < n).map((x) => { const a = Math.max(0, at(x.start)), b = Math.min(n - 1, at(x.end)); return <span key={x.id} className="gantt-bar" style={{ gridColumn: `${a + 2} / ${b + 3}` }} title={`${isoDate(x.start)} – ${isoDate(x.end)}`}><span className="clip">{b - a > 2 ? t('Until {date}', { date: isoDate(x.end) }) : ''}</span><span className="sr">{isoDate(x.start)} – {isoDate(x.end)}</span></span> })}</div>)}</div>
      : <Empty>{t('Nobody has time off in the next {n} days.', { n })}</Empty> }}</Load></Panel>
}

// ---------- Staff ----------
export function BirthdaysBlock({ block }: BlockProps) {
  const { can } = useWs(), data = useData<{ person: Person; day: string; days: number }[] | null>(can('staff.view') ? '/widget/birthdays' : null, PEOPLE.map((person, i) => ({ person, day: new Date(Date.now() + i * 9 * DAY).toISOString().slice(5, 10), days: i * 9 })))
  return <Panel block={block} title={t('Birthdays')}>{!can('staff.view') ? <NoStaff /> : <Load from={data}>{(d) => !d ? <Hidden /> : d.length ? <ul className="people-list">{d.slice(0, block.props.limit ?? 5).map((x) => <li key={x.person.id}><WhoLink p={x.person} sub={monthDay(x.day)} />{x.days === 0 ? <span className="tag praise"><Cake size={14} aria-hidden /> {t('Today')}</span> : <small>{x.days === 1 ? t('Tomorrow') : t('In {n} days', { n: x.days })}</small>}</li>)}</ul> : <Empty>{t('Nobody has written their birthday yet.')}</Empty>}</Load>}</Panel>
}
export function NewcomersBlock({ block }: BlockProps) {
  const { can } = useWs(), data = useData<{ person: Person; role: string; joined: string }[] | null>(can('staff.view') ? '/widget/newcomers' : null, PEOPLE.map((person, i) => ({ person, role: t('Trainee'), joined: new Date(Date.now() - (i * 11 + 2) * DAY).toISOString().slice(0, 10) })))
  return <Panel block={block} title={t('New in the team')}>{!can('staff.view') ? <NoStaff /> : <Load from={data}>{(d) => !d ? <Hidden /> : d.length ? <ul className="people-list">{d.slice(0, block.props.limit ?? 5).map((x) => <li key={x.person.id}><WhoLink p={x.person} sub={x.role} /><small>{since(x.joined)}</small></li>)}</ul> : <Empty>{t('Write the date people joined on their pages and the newest will be here.')}</Empty>}</Load>}</Panel>
}
type Node = { person: Person; role: string; manager?: number }
export function OrgBlock({ block }: BlockProps) {
  const { can } = useWs(), data = useData<Node[] | null>(can('staff.view') ? '/widget/org' : null, PEOPLE.map((person, i) => ({ person, role: [t('Manager'), t('Supervisor'), t('Supervisor'), t('Staff'), t('Staff')][i], manager: [undefined, 1, 1, 2, 3][i] })))
  return <Panel block={block} title={t('Organization chart')}>{!can('staff.view') ? <NoStaff /> : <Load from={data}>{(d) => { if (!d) return <Hidden />
    const under = (id: number) => d.filter((x) => x.manager === id), known = new Set(d.map((x) => x.person.id)), top = d.filter((x) => (!x.manager || !known.has(x.manager)) && under(x.person.id).length), alone = d.filter((x) => (!x.manager || !known.has(x.manager)) && !under(x.person.id).length)
    const branch = (x: Node, deep: number): ReactNode => { const kids = deep < 12 ? under(x.person.id) : []; return <li key={x.person.id}><WhoLink p={x.person} size={34} sub={x.role} />{kids.length > 0 && <ul>{kids.map((k) => branch(k, deep + 1))}</ul>}</li> }
    return top.length ? <><ul className="tree">{top.map((x) => branch(x, 0))}</ul>{alone.length > 0 && <p className="muted small-text">{t('{n} people without anyone to report to', { n: alone.length })}</p>}</> : <Empty>{t('Choose who each person reports to on their page and the chart draws itself.')}</Empty> }}</Load>}</Panel>
}
type Member = Person & { role: string; rank: number }
export function RanksBlock({ block }: BlockProps) {
  const { can } = useWs(), data = useData<Member[]>(can('staff.view') ? '/staff' : null, samples.staff())
  return <Panel block={block} title={t('People in each rank')}>{!can('staff.view') ? <NoStaff /> : <Load from={data}>{(d) => { const m = new Map<string, number>(); for (const p of d) m.set(p.role || t('Owner'), (m.get(p.role || t('Owner')) ?? 0) + 1); const top = Math.max(1, ...m.values()); return <Bars rows={[...m].map(([name, n]) => ({ id: name, name, share: n / top, value: number(n) }))} /> }}</Load>}</Panel>
}
export function SpotlightBlock({ block }: BlockProps) {
  const { props: p } = block, isSample = useContext(SampleCtx), data = useData<Person[]>('/people', PEOPLE), x = data.data?.find((y) => y.id === Number(p.userId)) ?? (isSample ? PEOPLE[1] : undefined)
  return <div className="spot-in"><h2>{p.title || t('Person of the month')}</h2>{x ? <><Avatar p={x} size={92} /><WhoLinkName p={x} /></> : <Empty>{t('Choose a person in the panel on the right.')}</Empty>}{p.text && <p>{p.text}</p>}</div>
}
function WhoLinkName({ p }: { p: Person }) { const { ws, can } = useWs(); return can('staff.view') || p.id === ws.me.id ? <Link href={`/c/${ws.id}/people/${p.id}`} className="spot-name">{p.displayName}</Link> : <span className="spot-name">{p.displayName}</span> }
export function TimesBlock({ block }: BlockProps) {
  const { can } = useWs(), now = useNow(), data = useData<{ person: Person; zone: string }[] | null>(can('staff.view') ? '/widget/times' : null, PEOPLE.map((person, i) => ({ person, zone: ['Europe/Madrid', 'Europe/London', 'America/New_York', 'Asia/Tokyo', 'America/Mexico_City'][i] })))
  return <Panel block={block} title={t('What time it is for them')}>{!can('staff.view') ? <NoStaff /> : <Load from={data}>{(d) => { if (!d) return <Hidden />; if (!d.length) return <Empty>{t('Nobody has written their time zone yet.')}</Empty>
    const zones = new Map<string, { zone: string; people: Person[] }>(); for (const x of d) { const k = timeAt(x.zone, now); zones.set(k, { zone: x.zone, people: [...(zones.get(k)?.people ?? []), x.person] }) }
    const up = d.filter((x) => awake(hourAt(x.zone, now))).length
    return <><p className="muted small-text">{t('It is daytime for {a} of {b}', { a: up, b: d.length })}</p><ul className="zones">{[...zones].sort((a, b) => b[1].people.length - a[1].people.length).map(([time, z]) => <li key={time} className={awake(hourAt(z.zone, now)) ? '' : 'asleep'}><b>{awake(hourAt(z.zone, now)) ? <Sun size={16} aria-hidden /> : <Moon size={16} aria-hidden />}{time}</b><span className="faces-line">{z.people.slice(0, 7).map((p) => <FaceLink key={p.id} p={p} />)}{z.people.length > 7 && <small>+{z.people.length - 7}</small>}</span></li>)}</ul></> }}</Load>}</Panel>
}
export function CareerBlock({ block }: BlockProps) {
  const { can } = useWs(), data = useData<{ id: string; text: string; at: number; person: Person }[]>(can('staff.view') ? '/widget/career' : null, PEOPLE.slice(0, 4).map((person, i) => ({ id: String(i), person, text: `${t('Trainee')} → ${t('Staff')}`, at: Date.now() - i * 40 * HOUR })))
  return <Panel block={block} title={t('Latest rank changes')}>{!can('staff.view') ? <NoStaff /> : <Load from={data}>{(d) => d.length ? <ul className="people-list">{d.slice(0, block.props.limit ?? 5).map((x) => <li key={x.id}><WhoLink p={x.person} sub={x.text} /><small>{ago(x.at)}</small></li>)}</ul> : <Empty>{t('No rank changes yet.')}</Empty>}</Load>}</Panel>
}

// ---------- Docs and forms ----------
type Doc = { id: string; title: string; signed: boolean; author: Person; at: number }
export function ToSignBlock({ block }: BlockProps) {
  const { can } = useWs(), data = useData<Doc[]>(can('docs.view') ? '/docs?kind=policy' : null, samples.docs('policy')), [open, set] = useState('')
  return <Panel block={block} title={t('Waiting for your signature')}>{!can('docs.view') ? <Empty>{t("Your rank can't read documents.")}</Empty> : <Load from={data}>{(d) => { const left = d.filter((x) => !x.signed); return left.length ? <ul className="quick">{left.map((x) => <li key={x.id}><button type="button" onClick={() => set(x.id)}><PenLine size={17} aria-hidden /><span className="clip">{x.title}</span><ArrowRight size={16} aria-hidden /></button></li>)}</ul> : <Empty>{d.length ? t('You have signed everything.') : t('There are no policies to sign.')}</Empty> }}</Load>}{open && <DocDialog id={open} onClose={() => set('')} />}</Panel>
}
export function SignaturesBlock({ block }: BlockProps) {
  const { can } = useWs(), data = useData<{ id: string; title: string; total: number; done: number }[]>(can('docs.signatures') ? '/widget/signatures' : null, samples.docs('policy').map((d, i) => ({ id: d.id, title: d.title, total: 14, done: 11 - i * 5 }))), [open, set] = useState('')
  return <Panel block={block} title={t('Who has signed')}>{!can('docs.signatures') ? <Empty>{t("Your rank can't see who signed.")}</Empty> : <Load from={data}>{(d) => d.length ? <Bars rows={d.map((x) => ({ id: x.id, name: <button type="button" className="plain-link" onClick={() => set(x.id)}>{x.title}</button>, share: x.total ? x.done / x.total : 0, value: t('{done} of {target}', { done: x.done, target: x.total }) }))} /> : <Empty>{t('There are no policies to sign.')}</Empty>}</Load>}{open && <DocDialog id={open} onClose={() => set('')} />}</Panel>
}
type Answers = Pick<FormRow, 'id' | 'name' | 'open'> & { total: number; pending: number; accepted: number; denied: number; last: number | null }
export function AnswersBlock({ block }: BlockProps) {
  const { ws } = useWs(), data = useData<Answers[]>('/widget/answers', [{ id: '1', name: t('Staff application'), open: true, total: 12, pending: 3, accepted: 6, denied: 3, last: Date.now() - 5 * HOUR }, { id: '2', name: t('Exam'), open: true, total: 40, pending: 4, accepted: 30, denied: 6, last: Date.now() - 30 * HOUR }])
  return <Panel block={block} title={t('How the forms are going')}><Load from={data}>{(d) => d.length ? <ul className="answers-list">{d.map((f) => <li key={f.id}><div className="row between"><Link href={`/c/${ws.id}/forms/${f.id}/answers`}><b>{f.name}</b></Link><small>{f.last ? t('Last answer {when}', { when: ago(f.last) }) : t('No answers yet')}</small></div>
    <div className="split" role="img" aria-label={`${t('Accepted')}: ${f.accepted}. ${t('Pending')}: ${f.pending}. ${t('Denied')}: ${f.denied}.`}>{([['good', f.accepted], ['warn', f.pending], ['bad', f.denied]] as const).map(([k, n]) => n > 0 && <i key={k} className={k} style={{ flexGrow: n }} />)}</div>
    <div className="split-key" aria-hidden><span className="good">{t('Accepted')} <b>{f.accepted}</b></span><span className="warn">{t('Pending')} <b>{f.pending}</b></span><span className="bad">{t('Denied')} <b>{f.denied}</b></span></div></li>)}</ul> : <Empty>{t('There are no forms for you to review.')}</Empty>}</Load></Panel>
}

// ---------- Custom lists ----------
type Rec = { id: string; data: Record<string, any>; person: Person; votes: number; voted: boolean }
const sampleRecs = (fields: { id: string; name: string; type: string; options?: string[] }[]): Rec[] => PEOPLE.map((person, i) => ({ id: String(i), person, votes: 9 - i * 2, voted: !i, data: Object.fromEntries(fields.map((f) => [f.id, f.type === 'select' ? f.options?.[i % 3 % (f.options.length || 1)] : f.type === 'member' ? person.id : `${f.name} ${i + 1}`])) }))
export function ListChartBlock({ block }: BlockProps) {
  const { ws } = useWs(), c = ws.collections.find((x) => x.id === block.props.collectionId), f = c?.fields.find((x) => x.type === 'select'), data = useData<Rec[]>(c && f ? `/collections/${c.id}/records` : null, c && sampleRecs(c.fields))
  if (!c) return <Panel block={block} title={t('List')}><Empty>{t('Choose which list to show here.')}</Empty></Panel>
  return <Panel block={block} title={t('{list}: {field}', { list: c.name, field: f?.name ?? '' })}>{!f ? <Empty>{t('This list needs a field with options to count them.')}</Empty> : <Load from={data}>{(d) => { const n = (o: string) => d.filter((r) => (r.data[f.id] ?? '') === o).length, rows = [...(f.options ?? []), ''].filter((o) => o || n('')), top = Math.max(1, ...rows.map(n)); return <><p className="big-count"><b>{number(d.length)}</b> {d.length === 1 ? t('entry') : t('entries')}</p><Bars rows={rows.map((o) => ({ id: o, name: o || t('No status'), share: n(o) / top, value: number(n(o)) }))} /></> }}</Load>}</Panel>
}
export function TopEntriesBlock({ block }: BlockProps) {
  const { ws, send } = useWs(), c = ws.collections.find((x) => x.id === block.props.collectionId), data = useData<Rec[]>(c ? `/collections/${c.id}/records` : null, c && sampleRecs(c.fields)), people = useData<Person[]>(c?.fields[0]?.type === 'member' ? '/people' : null, PEOPLE)
  if (!c) return <Panel block={block} title={t('List')}><Empty>{t('Choose which list to show here.')}</Empty></Panel>
  const first = c.fields[0], name = (r: Rec) => { const v = r.data[first.id], p = first.type === 'member' && people.data?.find((x) => x.id === v); return p ? <WhoLink p={p} size={32} /> : <b className="clip">{first.type === 'member' ? t('No longer in the team') : String(v ?? '')}</b> }
  return <Panel block={block} title={t('Most voted: {list}', { list: c.name })}>{!c.voting ? <Empty>{t('Turn on voting for this list in Settings, Lists.')}</Empty> : <Load from={data}>{(d) => d.length ? <ol className="podium">{[...d].sort((a, b) => b.votes - a.votes).slice(0, block.props.limit ?? 5).map((r) => <li key={r.id}>{name(r)}<button type="button" className="vote" aria-pressed={r.voted} onClick={() => send(`/collections/${c.id}/records/${r.id}/vote`, 'POST').then(refreshAll, (e) => toast(e.message, true))}><ArrowBigUp size={17} aria-hidden />{r.votes}<span className="sr">{t('votes')}</span></button></li>)}</ol> : <Empty>{t('Nothing here yet.')}</Empty>}</Load>}</Panel>
}
