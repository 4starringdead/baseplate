// When someone played, for how long, and in which of the company's games.
import { useEffect, useState } from 'react'
import { Gamepad2, Trash2 } from 'lucide-react'
import type { Play, Plays } from '../../shared/plays.ts'
import { refreshAll, useData, useWs } from './api.ts'
import { Load, Panel, type BlockProps } from './blocks/kit.tsx'
import { ago, clock, duration, longDate, number, t } from './i18n.ts'
import { Extras } from './Mini.tsx'
import { samples } from './sample.ts'
import { Button, Empty, IconButton, Segments, toast } from './ui.tsx'

const long = (v: Play) => Math.floor((v.end - v.start) / 60_000)
const nameOf = (x: { place: string; name?: string; game?: string }) => x.name || x.game || (x.place ? t('Game {id}', { id: x.place }) : t('Before games were told apart'))
export function PlayHistory({ id, start = 'month' }: { id: number; start?: string }) {
  const { send, can, ws } = useWs(), [span, setSpan] = useState(start), [game, setGame] = useState<string | null>(null), path = `/staff/${id}/plays?span=${span}${game === null ? '' : `&game=${encodeURIComponent(game)}`}`
  const data = useData<Plays>(path, samples.plays()), [older, setOlder] = useState<{ list: Play[]; next: string } | null>(null)
  useEffect(() => setOlder(null), [path, data.data])
  return <div className="play-log"><Segments label={t('From when')} value={span} onChange={setSpan} options={[['week', t('This week')], ['month', t('This month')], ['all', t('Always')]]} /><Load from={data}>{(d) => {
    const list = [...d.list, ...(older?.list ?? [])], next = older ? older.next : d.next, most = Math.max(1, ...d.games.map((g) => g.minutes)), days = list.reduce<[string, Play[]][]>((all, v) => { const day = longDate(v.start), last = all.at(-1); if (last?.[0] === day) last[1].push(v); else all.push([day, [v]]); return all }, [])
    if (!d.games.length && !d.visits) return <Empty>{t('Nothing played in this time.')}</Empty>
    return <><dl className="play-sum"><div><dt>{t('Time played')}</dt><dd>{duration(d.minutes)}</dd></div><div><dt>{t('Times in the game')}</dt><dd>{number(d.visits)}</dd></div><div><dt>{t('Longest one')}</dt><dd>{duration(d.longest)}</dd></div></dl>
      {d.games.length > 0 && <section><h3>{t('Games')}</h3><ul className="play-games">{d.games.map((g) => <li key={g.place}><button type="button" aria-pressed={game === g.place} title={game === g.place ? t('Show every game') : t('Show only this game')} onClick={() => setGame(game === g.place ? null : g.place)}><Gamepad2 size={18} aria-hidden /><span><b>{nameOf(g)}</b><small>{g.visits === 1 ? t('1 time, {when}', { when: ago(g.last) }) : t('{n} times, the last one {when}', { n: number(g.visits), when: ago(g.last) })}</small></span><strong>{duration(g.minutes)}</strong><i style={{ width: `${Math.max(2, (g.minutes / most) * 100)}%` }} /></button></li>)}</ul></section>}
      <section><h3>{t('History')}</h3>{days.map(([day, rows]) => <div key={day} className="play-day"><h4>{day}<small>{duration(rows.reduce((n, v) => n + long(v), 0))}</small></h4><ul>{rows.map((v) => <li key={v.id}><div>{v.job === 'manual' ? <><b>{t('Added by hand')}</b><small>{[v.note, v.author && t('Added by {name}', { name: v.author })].filter(Boolean).join('. ')}</small></> : <><b>{clock(v.start)} – {clock(v.end)}</b><small>{nameOf(v)}</small></>}<Extras x={v.extra} /></div><strong>{duration(long(v))}</strong>
          {can('activity.manage') && !ws.me.viewing && <IconButton label={t('Remove')} onClick={() => send(`/activity/${v.id}`, 'DELETE').then(refreshAll, (e) => toast(e.message, true))}><Trash2 size={16} /></IconButton>}</li>)}</ul></div>)}
        {next && <div><Button small onClick={async () => { const more = await send<Plays>(`${path}&before=${next}`); setOlder({ list: [...(older?.list ?? []), ...more.list], next: more.next }) }}>{t('Show older ones')}</Button></div>}</section></> }}</Load></div>
}
export function PlaysBlock({ block }: BlockProps) {
  const { ws } = useWs()
  return <Panel block={block} title={t('My games')}><PlayHistory key={block.props.span ?? 'month'} id={ws.me.id} start={block.props.span ?? 'month'} /></Panel>
}
