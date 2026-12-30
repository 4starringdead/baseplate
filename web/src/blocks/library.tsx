import { useState } from 'react'
import { ArrowBigUp, Pencil, Plus, TrendingUp } from 'lucide-react'
import type { Collection, CollectionField, Person } from '../../../shared/types.ts'
import { refreshAll, useData, useWs } from '../api.ts'
import { ago, isoDate, number, t } from '../i18n.ts'
import { PEOPLE, samples } from '../sample.ts'
import { ask, Button, Dialog, Empty, IconButton, Long, RolePicker, Select, Text, Toggle, toast } from '../ui.tsx'
import { ProposalForm } from '../Discipline.tsx'
import { AnyWho, outsideText, PersonPick, type Found } from '../Outside.tsx'
import { Load, Panel, Who, type BlockProps } from './kit.tsx'

// ---------- Custom lists ----------
export type Rec = { id: string; data: Record<string, any>; /** The people named in the entry. */ who: Record<string, Found | null>; /** Their last rank proposal since the entry, for those who deal with them. */ proposal: { to: string; status: 'pending' | 'approved' | 'denied' } | null; person: Person; at: number; votes: number; voted: boolean }
export const sampleWho = (fields: CollectionField[], i: number) => Object.fromEntries(fields.filter((f) => f.type === 'member').map((f) => [f.id, { ...PEOPLE[i], inTeam: true, inGroup: true, role: '', roleId: '', rank: 0, canPropose: false }]))
const example = (f: CollectionField, i: number) => ({ text: `${f.name} ${i + 1}`, long: t('A few lines of text.'), number: (i + 1) * 10, date: new Date().toISOString().slice(0, 10), select: f.options?.[i % f.options.length], check: i % 2 === 0, link: 'https://www.roblox.com', member: PEOPLE[i].id })[f.type]
export function CollectionBlock({ block }: BlockProps) {
  const { ws, can, send } = useWs()
  const c = ws.collections.find((x) => x.id === block.props.collectionId)
  const data = useData<Rec[]>(c ? `/collections/${c.id}/records` : null, c && [0, 1, 2].map((i) => ({ id: String(i), data: Object.fromEntries(c.fields.map((f) => [f.id, example(f, i)])), who: sampleWho(c.fields, i), proposal: null, person: PEOPLE[i], at: Date.now(), votes: 5 - i, voted: i === 0 })))
  const [edit, set] = useState<Rec | 'new' | null>(null), [rank, setRank] = useState<{ p: Found; why: string } | null>(null)
  if (!c) return <Panel block={block} title={t('List')}><Empty>{t('Choose which list to show here.')}</Empty></Panel>
  const mayAdd = can('records.manage') || !c.addRoles.length || c.addRoles.some((r) => ws.me.tokens.includes(r))
  const [first, ...rest] = c.fields, status = c.fields.find((f) => f.type === 'select')
  const named = c.fields.find((f) => f.type === 'member'), long = c.fields.find((f) => f.type === 'long')
  const show = (f: CollectionField, r: Rec) => {
    const v = r.data[f.id]
    if (v === undefined || v === '') return null
    if (f.type === 'member') { const p = r.who[f.id]; return p ? <AnyWho p={p} size={28} sub={p.inTeam ? undefined : outsideText(p)} /> : t('No longer in the team') }
    if (f.type === 'date') return isoDate(v)
    if (f.type === 'number') return number(v)
    if (f.type === 'check') return v ? t('Yes') : null
    if (f.type === 'link') return <a href={v} target="_blank" rel="noopener noreferrer">{v.replace(/^https?:\/\/(www\.)?/, '').slice(0, 40)}</a>
    return f.type === 'select' ? <span className="tag">{v}</span> : v
  }
  const mayEdit = (r: Rec) => can('records.manage') || r.person.id === ws.me.id || c.manageRoles.some((x) => ws.me.tokens.includes(x))
  const vote = (r: Rec) => c.voting && <button type="button" className="vote" aria-pressed={r.voted} onClick={async () => { await send(`/collections/${c.id}/records/${r.id}/vote`, 'POST'); refreshAll() }}><ArrowBigUp size={17} />{r.votes}<span className="sr">{t('votes')}</span></button>
  const pen = (r: Rec) => mayEdit(r) && <IconButton label={t('Edit')} onClick={() => set(r)}><Pencil size={16} /></IconButton>
  // From an entry about someone to a proposal for their next rank.
  const next = (r: Rec) => (r.proposal ? <span className={`tag ${r.proposal.status}`}>{r.proposal.status === 'pending' ? t('Proposed for {rank}', { rank: r.proposal.to }) : r.proposal.status === 'approved' ? t('Promoted to {rank}', { rank: r.proposal.to }) : t('Proposal denied')}</span> : null)
  const mayAsk = (r: Rec) => !ws.me.viewing && named && r.who[named.id]?.canPropose && r.proposal?.status !== 'pending' ? r.who[named.id]! : null
  const askRank = (r: Rec) => { const p = mayAsk(r); return p && <Button small kind="soft" onClick={() => setRank({ p, why: long ? String(r.data[long.id] ?? '') : '' })}><TrendingUp size={16} />{t('Propose a rank')}</Button> }
  const card = (r: Rec, skip?: string) => <article key={r.id} className="card"><div className="row between"><div className="card-title">{show(first, r)}</div>{pen(r)}</div>{rest.filter((f) => f.id !== skip && r.data[f.id] !== undefined).map((f) => <div key={f.id} className="card-field"><small>{f.name}</small>{show(f, r)}</div>)}{(next(r) || mayAsk(r)) && <div className="row wrap">{next(r)}{askRank(r)}</div>}{c.voting && <div className="row between"><small>{t('By {name}', { name: r.person.displayName })}</small>{vote(r)}</div>}</article>
  return <Panel block={block} title={c.name} action={mayAdd && <Button small kind="quiet" onClick={() => set('new')}><Plus size={16} />{t('Add')}</Button>}>
    <Load from={data}>{(d) => !d.length ? <Empty>{mayAdd ? t('Nothing here yet. Add the first entry.') : t('Nothing here yet.')}</Empty>
      : block.props.view === 'board' && status ? <div className="board">{[...(status.options ?? []), ''].map((o) => { const rows = d.filter((r) => (r.data[status.id] ?? '') === o); return (o || rows.length > 0) && <div key={o}><h3>{o || t('No status')} <small>{rows.length}</small></h3>{rows.map((r) => card(r, status.id))}</div> })}</div>
      : block.props.view === 'cards' ? <div className="cards">{d.map((r) => card(r))}</div>
      : <div className="scroll"><table><thead><tr>{c.fields.map((f) => <th key={f.id} className={f.type === 'number' ? 'num' : ''}>{f.name}</th>)}{c.voting && <th>{t('Votes')}</th>}<th><span className="sr">{t('Edit')}</span></th></tr></thead><tbody>{d.map((r) => <tr key={r.id}>{c.fields.map((f) => <td key={f.id} className={f.type === 'number' ? 'num' : ''}>{show(f, r)}</td>)}{c.voting && <td>{vote(r)}</td>}<td className="num"><span className="row end">{next(r)}{askRank(r)}{pen(r)}</span></td></tr>)}</tbody></table></div>}</Load>
    {rank && <ProposalForm p={rank.p} why={rank.why} onClose={() => setRank(null)} />}
    {edit && <RecordForm c={c} start={edit === 'new' ? undefined : edit} onClose={() => set(null)} />}
  </Panel>
}
function RecordForm({ c, start, onClose }: { c: Collection; start?: Rec; onClose: () => void }) {
  const { send } = useWs(), [v, setAll] = useState<Record<string, any>>(start?.data ?? {}), [who, setWho] = useState<Record<string, Found | null>>(start?.who ?? {})
  const path = `/collections/${c.id}/records${start ? '/' + start.id : ''}`
  return <Dialog title={start ? t('Edit entry') : t('New entry')} onClose={onClose}>
    {c.fields.map((f) => { const val = v[f.id] ?? '', set = (x: any) => setAll({ ...v, [f.id]: x }), label = f.required ? f.name : `${f.name} (${t('optional')})`
      if (f.type === 'long') return <Long key={f.id} label={label} value={val} onChange={set} />
      if (f.type === 'check') return <Toggle key={f.id} label={f.name} value={!!val} onChange={set} />
      if (f.type === 'member') return <PersonPick key={f.id} label={label} value={who[f.id] ?? null} onChange={(p) => { setWho({ ...who, [f.id]: p }); set(p?.id ?? '') }} />
      if (f.type === 'select') return <Select key={f.id} label={label} value={val} onChange={set} options={[['', '–'], ...(f.options ?? []).map((o): [string, string] => [o, o])]} />
      return <Text key={f.id} label={label} type={{ number: 'number', date: 'date', link: 'url' }[f.type as string] ?? 'text'} value={val} onChange={set} /> })}
    <div className="row between">{start ? <Button kind="danger" onClick={async () => { if (!(await ask(t('Delete this entry?')))) return; await send(path, 'DELETE'); refreshAll(); onClose() }}>{t('Delete')}</Button> : <span />}<Button kind="main" onClick={async () => { await send(path, start ? 'PUT' : 'POST', { data: v }); refreshAll(); toast(t('Saved')); onClose() }}>{t('Save')}</Button></div>
  </Dialog>
}
