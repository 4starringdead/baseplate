import { useState } from 'react'
import { Check, MessageSquareText, X } from 'lucide-react'
import type { Person, Quota } from '../../shared/types.ts'
import { refreshAll, useData, useWs } from './api.ts'
import { Load, Who } from './blocks/kit.tsx'
import { ago, number, t } from './i18n.ts'
import { Button, Dialog, Empty, IconButton, Segments, toast } from './ui.tsx'

export type Mark = { value: number; note: string; by: string; at: number }
export type QuotaPerson = { person: Person; value: number; away: boolean; mark?: Mark | null; canMark?: boolean }
type Q = Pick<Quota, 'id' | 'target' | 'unit' | 'name'>
const UP_TO = 10

/** Says how much of a quota someone has done: yes or no, or a number. It is saved as soon as it is chosen. */
export function MarkControl({ q, x, shift = 0 }: { q: Q; x: QuotaPerson; shift?: number }) {
  const { send } = useWs(), [text, setText] = useState<string | null>(null), [note, setNote] = useState<string | null>(null), mark = x.mark ?? null
  const save = (value: number | null, words = mark?.note ?? '') => send(`/quotas/${q.id}/marks/${x.person.id}`, 'PUT', { value, note: words, shift }).then(() => { refreshAll(); toast(t('Saved')) }, (e) => { toast(e.message, true); setText(null) })
  const type = () => { const n = Number(text); if (text !== null && text.trim() && Number.isInteger(n) && n >= 0 && n !== mark?.value) save(n); setText(null) }
  const label = `${x.person.displayName}, ${q.name}`
  return <div className="mark" role="group" aria-label={label}>
    {q.target === 1 ? <div className="segments">{([[1, t('Done'), Check], [0, t('Not done'), X]] as const).map(([n, l, I]) => <button type="button" key={n} aria-pressed={mark?.value === n} onClick={() => save(mark?.value === n ? null : n)}><I size={15} aria-hidden />{l}</button>)}</div>
      : q.target <= UP_TO ? <><div className="chips">{Array.from({ length: q.target + 1 }, (_, n) => <button type="button" key={n} aria-pressed={mark?.value === n} onClick={() => save(mark?.value === n ? null : n)}>{n}</button>)}</div>{q.unit && <small>{q.unit}</small>}</>
        : <span className="row tight"><input type="number" min={0} aria-label={t('Amount for {name}', { name: label })} value={text ?? mark?.value ?? ''} placeholder="–" onChange={(e) => setText(e.target.value)} onBlur={type} onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur() }} /><small>/ {number(q.target)} {q.unit}</small></span>}
    {mark && <IconButton label={mark.note ? t('Change the note') : t('Add a note')} aria-pressed={!!mark.note} title={mark.note || undefined} onClick={() => setNote(mark.note)}><MessageSquareText size={16} /></IconButton>}
    {note !== null && <Dialog title={t('Note for {name}', { name: x.person.displayName })} onClose={() => setNote(null)}><input autoFocus aria-label={t('Note')} value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} /><p className="muted small-text">{t('{name} can read it.', { name: x.person.displayName })}</p><div className="row end"><Button kind="main" onClick={async () => { await save(mark!.value, note); setNote(null) }}>{t('Save')}</Button></div></Dialog>}
  </div>
}
/** Who said it, for the person and for the rest. */
export const MarkNote = ({ x }: { x: QuotaPerson }) => (x.mark === undefined ? null : x.mark ? <small className="muted">{t('Marked by {name}, {when}', { name: x.mark.by, when: ago(x.mark.at) })}{x.mark.note && `: ${x.mark.note}`}</small> : <small className="muted">{t('Not marked yet')}</small>)

type Row = Quota & { endsAt: number; people: QuotaPerson[] }
/** Everything this person has to mark, of this period or the one before. */
export function MarkTeam({ onClose }: { onClose: () => void }) {
  const [shift, set] = useState('0'), data = useData<Row[]>(`/quotas?scope=team&shift=${shift}`)
  return <Dialog wide title={t('Mark quotas')} onClose={onClose}><Segments label={t('Which period')} value={shift} onChange={set} options={[['0', t('The current one')], ['-1', t('The one before')]]} />
    <Load from={data}>{(d) => d.length ? <div className="quotas">{d.map((q) => <section key={q.id}><h3>{q.name} <small>{t('{a} of {b} marked', { a: q.people.filter((x) => x.mark).length, b: q.people.length })}</small></h3><ul className="marks">{q.people.map((x) => <li key={x.person.id}><Who p={x.person} size={30} sub={x.away ? t('Away, not required') : undefined} /><MarkControl key={shift} q={q} x={x} shift={+shift} /></li>)}</ul></section>)}</div> : <Empty>{t('You have nothing to mark.')}</Empty>}</Load></Dialog>
}
