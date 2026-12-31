// Each time someone is in the game: when they came in, when they left and how much of it counts for their quota.
import { useEffect, useState } from 'react'
import { Trash2 } from 'lucide-react'
import type { Stay, Stays } from '../../shared/stays.ts'
import { refreshAll, useData, useWs } from './api.ts'
import { Load, Panel, type BlockProps } from './blocks/kit.tsx'
import { clock, duration, longDate, number, shortDate, t } from './i18n.ts'
import { Extras } from './Mini.tsx'
import { samples } from './sample.ts'
import { ask, Button, Empty, IconButton, Segments, toast } from './ui.tsx'

const inside = (v: Stay) => Math.floor((v.end - v.start) / 60_000)
/** The next day is said when they leave after midnight. */
const left = (v: Stay) => longDate(v.start) === longDate(v.end) ? clock(v.end) : `${clock(v.end)} (${shortDate(v.end)})`
export function StayHistory({ id, start = 'week', quota }: { id: number; start?: string; quota?: boolean }) {
  const { send, can, ws } = useWs(), [span, setSpan] = useState(start), path = `/staff/${id}/stays?span=${span}`, data = useData<Stays>(path, samples.stays()), [older, setOlder] = useState<{ list: Stay[]; next: string } | null>(null), manage = can('activity.manage') && !ws.me.viewing
  useEffect(() => setOlder(null), [path, data.data])
  const remove = async (v: Stay) => { if (await ask(t('Remove it? Its time stops counting for quotas.'), t('Remove'))) send(v.byHand ? `/activity/${v.id}` : `/activity/stay/${v.id}`, 'DELETE').then(refreshAll, (e) => toast(e.message, true)) }
  return <div className="play-log"><Segments label="" value={span} onChange={setSpan} options={[['week', t('This week')], ['month', t('This month')], ['all', t('Always')]]} /><Load from={data}>{(d) => {
    const list = [...d.list, ...(older?.list ?? [])], next = older ? older.next : d.next, games = new Set(list.map((v) => v.game).filter(Boolean)).size > 1, days = list.reduce<[string, Stay[]][]>((all, v) => { const day = longDate(v.start), last = all.at(-1); if (last?.[0] === day) last[1].push(v); else all.push([day, [v]]); return all }, [])
    return <><dl className="play-sum"><div><dt>{t('Counts for the quota')}</dt><dd>{duration(d.counts)}</dd></div><div><dt>{t('Time inside the game')}</dt><dd>{duration(d.inGame)}</dd></div><div><dt>{t('Times they came in')}</dt><dd>{number(d.times)}</dd></div></dl>
      {quota && d.quotas.map((q) => <div key={q.id} className="play-quota"><div><b>{q.name}</b><small>{q.value >= q.target ? t('Done') : t('{time} to go, until {date}', { time: duration(q.target - q.value), date: shortDate(q.endsAt - 1) })}</small></div><span className="meter" role="progressbar" aria-label={q.name} aria-valuenow={Math.min(q.value, q.target)} aria-valuemax={q.target}><i style={{ width: `${Math.min(100, (q.value / q.target) * 100)}%` }} /></span><small>{t('{a} of {b}', { a: duration(q.value), b: duration(q.target) })}</small></div>)}
      {list.length ? <section>{days.map(([day, rows]) => <div key={day} className="play-day"><h4>{day}<small>{t('{time} count', { time: duration(rows.reduce((n, v) => n + v.counts, 0)) })}</small></h4><ul>{rows.map((v) => { const all = inside(v), away = Math.max(0, all - v.counts)
        return <li key={v.id}><div>{v.byHand ? <><b>{t('Added by hand')}</b><small>{[v.note, v.author && t('Added by {name}', { name: v.author })].filter(Boolean).join('. ')}</small></> : <><b>{v.live ? t('{from}, still inside', { from: clock(v.start) }) : `${clock(v.start)} – ${left(v)}`}</b><small>{[games && v.game, away > 0 && t('{time} inside, {away} away do not count', { time: duration(all), away: duration(away) })].filter(Boolean).join('. ')}</small></>}<Extras x={v.extra} /></div>{v.live && <span className="tag approved">{t('In the game')}</span>}<strong>{duration(v.counts)}</strong>
          {manage && !v.live && <IconButton label={t('Remove')} onClick={() => remove(v)}><Trash2 size={16} /></IconButton>}</li> })}</ul></div>)}
        {next && <div><Button small onClick={async () => { const more = await send<Stays>(`${path}&before=${next}`); setOlder({ list: [...(older?.list ?? []), ...more.list], next: more.next }) }}>{t('Show older ones')}</Button></div>}
        <p className="muted play-note">{d.afk ? t('It counts from when they come in until they leave, except when they go {n} minutes or more without doing anything.', { n: d.afk }) : t('It counts from when they come in until they leave.')}</p></section> : <Empty>{t('Nobody has seen them in the game in this time.')}</Empty>}</> }}</Load></div>
}
export function PlaysBlock({ block }: BlockProps) {
  const { ws } = useWs()
  return <Panel block={block} title={t('My time in the game')}><StayHistory key={block.props.span ?? 'week'} id={ws.me.id} start={block.props.span ?? 'week'} quota /></Panel>
}
