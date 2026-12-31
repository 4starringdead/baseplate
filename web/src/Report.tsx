// The week of the team in one page.
import { useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'wouter'
import { ArrowRight, ChevronLeft, ChevronRight, FileDown, Printer, Settings as Cog } from 'lucide-react'
import type { Report } from '../../shared/report.ts'
import type { Person } from '../../shared/types.ts'
import { refreshTopic, useData, useWs } from './api.ts'
import { Load, Panel, Who, WhoLink, type BlockProps } from './blocks/kit.tsx'
import { saveFile } from './blocks/docs.tsx'
import { duration, fullDate, getLang, isoDate, monthDay, number, t } from './i18n.ts'
import { samples } from './sample.ts'
import { Button, Empty, IconButton, RolePicker, Skeleton, Toggle } from './ui.tsx'

const move = (iso: string, days: number) => new Date(Date.parse(iso) + days * 86400_000).toISOString().slice(0, 10)
const span = (r: Pick<Report, 'from' | 'to'>) => t('{from} to {to}', { from: getLang() === 'es' && r.from.slice(0, 7) === r.to.slice(0, 7) ? String(+r.from.slice(8)) : monthDay(r.from.slice(5)), to: fullDate(r.to) })
function Change({ now, was }: { now: number; was: number }) {
  if (!was) return null
  const n = Math.round(((now - was) / was) * 100)
  return <small className={n > 0 ? 'up' : n < 0 ? 'down' : ''}>{n === 0 ? t('The same as the week before') : n > 0 ? t('{n}% more than the week before', { n: number(n) }) : t('{n}% less than the week before', { n: number(-n) })}</small>
}
const Figures = ({ r }: { r: Report }) => <dl className="figures">
  <div><dt>{t('Time played')}</dt><dd>{duration(r.minutes)}</dd><Change now={r.minutes} was={r.minutesBefore} /></div>
  <div><dt>{t('Active people')}</dt><dd>{number(r.active)}</dd><small>{t('of {n}', { n: number(r.people) })}{r.away > 0 && `, ${t('{n} away', { n: number(r.away) })}`}</small></div>
  <div><dt>{t('Sessions')}</dt><dd>{number(r.sessions)}</dd><Change now={r.sessions} was={r.sessionsBefore} /></div>
  <div><dt>{t('Tasks finished')}</dt><dd>{number(r.tasks)}</dd></div></dl>
const Bars = ({ rows }: { rows: { person: Person; n: number; text: string }[] }) => <ul className="report-bars">{rows.map((x) => <li key={x.person.id}><WhoLink p={x.person} size={30} /><b>{x.text}</b><i style={{ width: `${Math.max(3, (x.n / rows[0].n) * 100)}%` }} /></li>)}</ul>
const Faces = ({ list }: { list: Person[] }) => <div className="faces">{list.map((p) => <WhoLink key={p.id} p={p} size={28} />)}</div>
const Said = ({ list }: { list: { person: Person; text: string }[] }) => <ul className="report-said">{list.map((x, i) => <li key={i}><WhoLink p={x.person} size={30} sub={x.text} /></li>)}</ul>
const Part = ({ title, children, wide }: { title: string; children: ReactNode; wide?: boolean }) => <section className={wide ? 'wide' : ''}><h2>{title}</h2>{children}</section>

export function ReportPage({ week }: { week?: string }) {
  const { ws, can } = useWs(), [, go] = useLocation(), data = useData<Report>(can('activity.all') ? `/report${week ? `?week=${week}` : ''}` : null), r = data.data, base = `/c/${ws.id}`, to = (iso: string) => go(`${base}/report/${iso}`)
  useEffect(() => { document.title = `${t('Weekly report')} – ${ws.name}` }, [ws])
  const most = Math.max(1, ...(r?.days ?? [])), quiet = r && !r.minutes && !r.sessions && !r.ranks.length && !r.tasks
  return <div className="doc-page report-page"><header className="doc-bar"><Link href={base} className="company">{ws.theme.logo ? <img className="logo" src={ws.theme.logo} alt="" /> : <span className="logo">{ws.name[0]?.toUpperCase()}</span>}<b>{ws.name}</b></Link>
    {r && <span className="row doc-tools"><Button small kind="quiet" onClick={() => print()}><Printer size={17} /><span>{t('Print')}</span></Button><Button small kind="quiet" onClick={() => saveFile(ws.id, `/report/pdf?week=${r.from}`, `${t('Weekly report')} ${r.from}`)}><FileDown size={17} /><span>{t('Export PDF')}</span></Button>{can('permissions') && !ws.me.viewing && <Link className="btn quiet small" href={`${base}/settings/report`}><Cog size={17} /><span>{t('Settings')}</span></Link>}</span>}</header>
    <main>{!can('activity.all') ? <Empty>{t("Your rank can't see the activity of the whole team.")}</Empty> : data.error && !r ? <Empty>{data.error}</Empty> : !r ? <Skeleton /> : <article>
      <div className="row between report-top"><div><h1>{t('Weekly report')}</h1><p className="muted">{span(r)}{r.running && ` (${t('not finished yet')})`}</p></div><span className="row tight report-move"><IconButton label={t('Week before')} onClick={() => to(move(r.from, -7))}><ChevronLeft size={20} /></IconButton><IconButton label={t('Week after')} disabled={r.running} onClick={() => to(move(r.from, 7))}><ChevronRight size={20} /></IconButton></span></div>
      <Figures r={r} />
      {quiet ? <Empty>{t('Nothing was recorded this week.')}</Empty> : <div className="report-parts">
        {r.minutes > 0 && <Part title={t('Time played each day')} wide><ol className="report-days">{r.days.map((n, i) => { const d = move(r.from, i); return <li key={d}><span>{n ? duration(n) : ''}</span><i style={{ height: `${Math.round((n / most) * 100)}px` }} /><small>{new Intl.DateTimeFormat(ws.language, { weekday: 'short', timeZone: 'UTC' }).format(Date.parse(d))}</small></li> })}</ol></Part>}
        {r.quotas.length > 0 && <Part title={t('Quotas')} wide><ul className="report-quotas">{r.quotas.map((q, i) => <li key={i}><div className="row between"><b>{q.name}</b><span>{t('{a} of {b}', { a: q.done, b: q.total })}</span></div><i className="meter"><i style={{ width: `${(q.done / q.total) * 100}%` }} /></i>{q.missed.length > 0 && !r.running && <details><summary>{q.missed.length === 1 ? t('1 person did not meet it') : t('{n} people did not meet it', { n: q.missed.length })}</summary><Faces list={q.missed} /></details>}</li>)}</ul></Part>}
        {r.top.length > 0 && <Part title={t('Who played the most')}><Bars rows={r.top.map((x) => ({ person: x.person, n: x.minutes, text: duration(x.minutes) }))} /></Part>}
        {r.hosts.length > 0 && <Part title={t('Who hosted the most')}><Bars rows={r.hosts.map((x) => ({ person: x.person, n: x.n, text: number(x.n) }))} /></Part>}
        {r.ranks.length > 0 && <Part title={t('Rank changes')}><Said list={r.ranks} /></Part>}
        {r.courses.length > 0 && <Part title={t('Courses passed')}><Said list={r.courses.map((x) => ({ person: x.person, text: x.name }))} /></Part>}
        {!!r.sanctions?.length && <Part title={t('Sanctions given')}><Said list={r.sanctions.map((x) => ({ person: x.person, text: x.name }))} /></Part>}
        {r.absent.length > 0 && <Part title={t('Had a spot and did not come')}><Said list={r.absent.map((x) => ({ person: x.person, text: x.n === 1 ? t('1 session') : t('{n} sessions', { n: x.n }) }))} /></Part>}
        {r.joined.length > 0 && <Part title={t('New in the team')}><Faces list={r.joined} /></Part>}
        {r.idle.length > 0 && !r.running && <Part title={t('Did not play this week')} wide><p className="muted">{t('Without counting whoever had time off.')}</p><Faces list={r.idle} /></Part>}</div>}
    </article>}</main></div>
}
export function ReportBlock({ block }: BlockProps) {
  const { ws, can } = useWs(), data = useData<Report>(can('activity.all') ? '/report' : null, samples.report())
  if (!can('activity.all')) return <Panel block={block} title={t('Weekly report')}><Empty>{t("Your rank can't see the activity of the whole team.")}</Empty></Panel>
  return <Panel block={block} title={t('Weekly report')} action={<Link className="btn quiet small" href={`/c/${ws.id}/report`}>{t('Open')}<ArrowRight size={16} /></Link>}><Load from={data}>{(r) => <><p className="muted report-when">{isoDate(r.from)} – {isoDate(r.to)}</p><Figures r={r} />{r.top[0] && <p className="report-star"><Who p={r.top[0].person} size={34} sub={t('Played the most: {time}', { time: duration(r.top[0].minutes) })} /></p>}</>}</Load></Panel>
}
export function ReportSettings({ Save }: { Save: (p: { dirty: boolean; onSave: () => Promise<unknown>; onReset: () => void }) => ReactNode }) {
  const { ws, send } = useWs(), data = useData<{ on: boolean; roles: string[] }>('/report/settings'), [v, set] = useState(data.data), saved = JSON.stringify(data.data)
  useEffect(() => set(data.data), [saved])
  if (!v) return <Skeleton rows={2} />
  return <><p>{t('Every Monday morning, the week of the whole team in one page: time played, quotas, sessions, rank changes and sanctions.')}</p>
    <section className="box"><Toggle label={t('Tell people when it is ready')} value={v.on} onChange={(on) => set({ ...v, on })} />{v.on && <RolePicker label={t('Who gets the notification')} hint={t('Only whoever can see the activity of the whole team gets it. Sanctions only show to those who can read them.')} roles={ws.roles} value={v.roles} onChange={(roles) => set({ ...v, roles })} />}</section>
    <div><Link className="btn soft" href={`/c/${ws.id}/report`}>{t('Open the last one')}<ArrowRight size={16} /></Link></div>
    <Save dirty={JSON.stringify(v) !== saved} onReset={() => set(data.data)} onSave={async () => { await send('/report/settings', 'PUT', v); refreshTopic('report') }} /></>
}
