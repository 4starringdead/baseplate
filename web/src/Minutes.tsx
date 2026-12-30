import { useState } from 'react'
import { Search } from 'lucide-react'
import type { Person } from '../../shared/types.ts'
import { useData, useWs } from './api.ts'
import { Load } from './blocks/kit.tsx'
import { duration, t } from './i18n.ts'
import { Mini, MiniText, type MiniProps } from './Mini.tsx'
import { samples } from './sample.ts'
import { Avatar, Text } from './ui.tsx'

type Mate = Person & { role: string }
/** Adds played time by hand, to one person or to many at once. */
export function AddMinutes({ to, onClose, preview }: MiniProps & { to?: Person; onClose: () => void }) {
  const { send, can } = useWs(), people = useData<Mate[]>(to ? null : can('staff.view') ? '/staff' : '/people', samples.staff())
  const [v, set] = useState({ minutes: '30', date: new Date().toLocaleDateString('sv'), note: '' }), [chosen, pick] = useState<number[]>(to ? [to.id] : []), [q, setQ] = useState('')
  const n = Number(v.minutes), ok = chosen.length > 0 && Number.isInteger(n) && n >= 1 && n <= 1440
  const flip = (ids: number[]) => pick(ids.every((x) => chosen.includes(x)) ? chosen.filter((x) => !ids.includes(x)) : [...new Set([...chosen, ...ids])])
  return <Mini id="minutes" preview={preview} onClose={onClose} title={to && t('Add minutes to {name}', { name: to.displayName })} name={to?.displayName} ok={ok} texts={{ note: v.note }}
    button={!ok ? undefined : chosen.length === 1 ? t('Add {time}', { time: duration(n) }) : t('Add {time} to {n} people', { time: duration(n), n: chosen.length })}
    onSend={(extra) => send('/activity', 'POST', { ...v, minutes: n, userIds: chosen, extra })} fields={{
      people: (f) => !to && <Load from={people}>{(d) => {
        const s = q.trim().toLowerCase(), ranks = [...new Set(d.map((p) => p.role).filter(Boolean))]
        return <fieldset className="field"><legend>{f.label}</legend>
          {ranks.length > 1 && <div className="chips">{[[t('Everyone'), d] as const, ...ranks.map((r) => [r, d.filter((p) => p.role === r)] as const)].map(([l, x]) => <button type="button" key={l} aria-pressed={x.every((p) => chosen.includes(p.id))} onClick={() => flip(x.map((p) => p.id))}>{l}</button>)}</div>}
          <label className="find-box"><Search size={16} aria-hidden /><input type="search" aria-label={t('Search by name')} placeholder={t('Search by name')} value={q} onChange={(e) => setQ(e.target.value)} /></label>
          <div className="pick-people">{d.filter((p) => (p.username + ' ' + p.displayName).toLowerCase().includes(s)).map((p) => <label key={p.id}><input type="checkbox" checked={chosen.includes(p.id)} onChange={() => flip([p.id])} /><Avatar p={p} size={28} /><span>{p.displayName}<small>{p.role || '@' + p.username}</small></span></label>)}</div></fieldset>
      }}</Load>,
      quick: (f) => f.options.length > 0 && <div className="chips" role="group" aria-label={f.label}>{f.options.map((x) => <button type="button" key={x} aria-pressed={n === +x} onClick={() => set({ ...v, minutes: x })}>{duration(+x)}</button>)}</div>,
      minutes: (f) => <Text label={f.label} type="number" min={1} max={1440} value={v.minutes} onChange={(minutes) => set({ ...v, minutes })} />,
      date: (f) => <Text label={f.label} type="date" value={v.date} onChange={(date) => set({ ...v, date })} />,
      note: (f) => <MiniText f={f} value={v.note} max={200} onChange={(note) => set({ ...v, note })} />,
    }} />
}
