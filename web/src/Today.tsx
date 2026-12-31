// What needs you, from every section, in one place.
import { useContext } from 'react'
import { useLocation } from 'wouter'
import { CalendarCheck, CalendarDays, ChevronRight, ClipboardPen, FileSignature, GraduationCap, Inbox, ListChecks, Sun, Target, TrendingUp, type LucideIcon } from 'lucide-react'
import type { Today, TodayItem } from '../../shared/today.ts'
import { OpenCtx, useData, useWs } from './api.ts'
import { Load, Panel, type BlockProps } from './blocks/kit.tsx'
import { clock, duration, isoDate, number, shortDate, t } from './i18n.ts'
import { samples } from './sample.ts'

const near = (at: number) => { const d = new Date(at), now = new Date(), days = Math.round((+new Date(d).setHours(0, 0, 0, 0) - +new Date(now).setHours(0, 0, 0, 0)) / 86400_000); return at <= +now ? t('Now') : `${days === 0 ? t('Today') : days === 1 ? t('Tomorrow') : shortDate(at)}, ${clock(at)}` }
const many = (n: number, one: string, more: string) => (n === 1 ? t(one) : t(more, { n: number(n) }))
function say(x: TodayItem): [LucideIcon, string, string, boolean?] {
  switch (x.kind) {
    case 'session': return [CalendarDays, x.title || t('Session'), `${near(x.at)}. ${x.host ? t('You host it') : x.slot || t('You are in')}`, x.at < Date.now() + 3600_000]
    case 'task': return [ListChecks, x.title, x.late ? t('Late since {date}', { date: isoDate(x.due) }) : x.due ? t('For {date}', { date: isoDate(x.due) }) : t('Urgent'), x.late]
    case 'sign': return [FileSignature, x.title, t('Read it and sign it')]
    case 'course': return [GraduationCap, x.title, t('{a} of {b} done', { a: x.done, b: x.total })]
    case 'quota': return [Target, x.title, t('{a} of {b}, until {date}', { a: x.metric === 'minutes' ? duration(x.value) : number(x.value), b: x.metric === 'minutes' ? duration(x.target) : number(x.target), date: shortDate(x.endsAt - 1) })]
    case 'form': return [ClipboardPen, x.title, many(x.n, '1 answer to review', '{n} answers to review')]
    case 'cases': return [Inbox, many(x.n, '1 case to answer', '{n} cases to answer'), x.who]
    case 'notices': return [CalendarCheck, many(x.n, '1 request for time off', '{n} requests for time off'), x.n === 1 ? x.who : t('{who} and others', { who: x.who })]
    case 'proposals': return [TrendingUp, many(x.n, '1 promotion to decide', '{n} promotions to decide'), x.n === 1 ? x.who : t('{who} and others', { who: x.who })]
    case 'marks': return [Target, many(x.n, 'The quota of 1 person to mark', 'The quotas of {n} people to mark'), t('Before the period ends')]
  }
}
export function TodayBlock({ block }: BlockProps) {
  const { ws } = useWs(), data = useData<Today>('/today', samples.today()), open = useContext(OpenCtx), [, nav] = useLocation()
  const to = (template: string) => { const p = ws.pages.find((x) => x.template === template && !x.hidden); if (p) nav(`/c/${ws.id}/${p.slug}`) }
  const go = (x: TodayItem) => { if (['session', 'task', 'sign', 'course', 'proposals'].includes(x.kind)) open(x.kind, x.id); else if (x.kind === 'form') nav(`/c/${ws.id}/forms/${x.id}/answers`); else to({ cases: 'cases', notices: 'notices', marks: 'quotas', quota: 'quotas' }[x.kind as 'cases']) }
  return <Panel block={block} title={t('Your day')}><Load from={data}>{({ items }) => items.length ? <ul className="day-list">{items.slice(0, block.props.limit ?? 6).map((x) => { const [I, title, sub, now] = say(x); return <li key={x.kind + x.id}><button type="button" className={now ? 'now' : ''} onClick={() => go(x)}><span className="day-icon"><I size={18} aria-hidden /></span><span><b>{title}</b><small>{sub}</small></span><ChevronRight size={17} aria-hidden /></button></li> })}
      {items.length > (block.props.limit ?? 6) && <li className="muted day-more">{t('And {n} more', { n: items.length - (block.props.limit ?? 6) })}</li>}</ul> : <div className="empty day-clear"><Sun size={26} aria-hidden /><p>{t('Nothing is waiting for you.')}</p></div>}</Load></Panel>
}
