import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Check, Gavel, Plus, Trash2 } from 'lucide-react'
import { defaultDiscipline, type Discipline, type SanctionType } from '../../shared/discipline.ts'
import type { Extra } from '../../shared/mini.ts'
import type { Check as Need } from '../../shared/promotion.ts'
import type { Person } from '../../shared/types.ts'
import { refreshAll, useData, useWs } from './api.ts'
import { Load, Panel, WhoLink, type BlockProps } from './blocks/kit.tsx'
import { ago, shortDate, t } from './i18n.ts'
import { AnyWho, outsideText, PersonPick, type Found } from './Outside.tsx'
import { Extras, Mini, MiniText, type MiniProps } from './Mini.tsx'
import { Checks, RankNeeds } from './Promotion.tsx'
import { samples } from './sample.ts'
import { uid } from './sections.ts'
import { ask, Button, ColorField, Dialog, Empty, IconButton, Long, Select, Text, Toggle, toast } from './ui.tsx'

// ---------- Rank proposals ----------
export type Proposal = { id: string; person: Person & { inTeam?: boolean }; from: string; to: string; up: boolean; reason: string; note: string; status: 'pending' | 'approved' | 'denied'; at: number; decidedAt: number | null; author: Person | null; reviewer: Person | null; extra?: Extra[]; checks?: Need[]; canDecide: boolean; mine: boolean }

export function ProposalForm({ p, why = '', to: first = '', onClose, preview }: MiniProps & { p: Person & { roleId?: string; rank?: number }; why?: string; to?: string; onClose: () => void }) {
  const { ws, send } = useWs(), [to, set] = useState(first), [reason, setReason] = useState(why), [stop, setStop] = useState(false), now = p.rank ?? 0, top = ws.me.isOwner ? 255 : ws.me.rank
  const kind = (rank: number) => (rank > now ? t('Promotion') : t('Demotion'))
  return <Mini id="promotion" preview={preview} name={p.displayName} onClose={onClose} ok={!!to && !stop} texts={{ reason }} onSend={(extra) => send(`/staff/${p.id}/proposals`, 'POST', { roleId: to, reason, extra })} fields={{
    rank: (f) => <><Select label={f.label} hint={f.help || undefined} value={to} onChange={set} options={[['', t('Choose one')], ...ws.roles.filter((r) => r.rank < top && r.id !== p.roleId).map((r): [string, string] => [r.id, preview ? r.name : `${r.name} (${kind(r.rank)})`])]} />{!preview && <RankNeeds id={p.id} roleId={ws.roles.some((r) => r.id === to && r.rank > now) ? to : ''} onStop={setStop} />}</>,
    reason: (f) => <MiniText long f={f} value={reason} onChange={setReason} /> }} />
}
const STATUS = () => ({ pending: t('Pending'), approved: t('Approved'), denied: t('Denied') })
export function ProposalItem({ x, who }: { x: Proposal; who?: boolean }) {
  const { send, ws } = useWs(), [say, setSay] = useState<'approved' | 'denied' | null>(null), [note, setNote] = useState('')
  const decide = async () => { await send(`/proposals/${x.id}`, 'POST', { status: say, note }); refreshAll(); setSay(null); toast(say === 'approved' ? t('Rank changed') : t('Proposal denied')) }
  return <li className="case"><div className="row between wrap">{who ? <AnyWho p={x.person} sub={`${x.from} → ${x.to}`} /> : <b className="row tight">{x.up ? <ArrowUp size={17} className="good" aria-label={t('Promotion')} /> : <ArrowDown size={17} className="bad" aria-label={t('Demotion')} />}{x.from} → {x.to}</b>}
    {x.canDecide && !ws.me.viewing ? <span className="row"><Button small onClick={() => setSay('approved')}><Check size={16} />{t('Approve')}</Button><Button small kind="quiet" onClick={() => setSay('denied')}>{t('Deny')}</Button></span> : <span className={`tag ${x.status}`}>{STATUS()[x.status]}</span>}</div>
    {x.reason && <p>{x.reason}</p>}{!!x.checks?.length && <Checks list={x.checks} />}<Extras x={x.extra} />
    <small className="muted">{x.author && t('Proposed by {name}, {when}', { name: x.author.displayName, when: ago(x.at) })}{x.reviewer && `. ${t('Decided by {name}', { name: x.reviewer.displayName })}`}{x.note && `: ${x.note}`}</small>
    {x.mine && x.status === 'pending' && <div><Button small kind="quiet" onClick={async () => { await send(`/proposals/${x.id}`, 'DELETE'); refreshAll() }}>{t('Withdraw')}</Button></div>}
    {say && <Dialog title={say === 'approved' ? t('Give {name} the rank {rank}?', { name: x.person.displayName, rank: x.to }) : t('Deny the proposal?')} onClose={() => setSay(null)}>{say === 'approved' && <p>{t('It changes in the Roblox group right away.')}</p>}<Text label={`${t('Note for {name}', { name: x.author?.displayName ?? '' })} (${t('optional')})`} value={note} maxLength={500} onChange={setNote} /><div className="row end"><Button onClick={() => setSay(null)}>{t('Cancel')}</Button><Button kind={say === 'approved' ? 'main' : 'danger'} onClick={decide}>{say === 'approved' ? t('Approve') : t('Deny')}</Button></div></Dialog>}</li>
}
/** Pick anyone, on the team or not, and propose a rank for them. */
function ProposeAnyone({ onClose }: { onClose: () => void }) {
  const [p, set] = useState<Found | null>(null)
  if (p?.canPropose) return <ProposalForm p={p} onClose={onClose} />
  return <Dialog title={t('Propose a rank')} onClose={onClose}><PersonPick label={t('Who is it for?')} value={p} onChange={set} />
    {p && <p className="error" role="alert">{p.inGroup ? t('You can only propose ranks for people below you.') : t('{name} is not in the group. They have to join it before they can get a rank.', { name: p.displayName })}</p>}</Dialog>
}
/** Every proposal, for notifications about people who have no page here. */
export function ProposalsDialog({ onClose }: { onClose: () => void }) {
  const data = useData<Proposal[]>('/proposals')
  return <Dialog wide title={t('Rank proposals')} onClose={onClose}><Load from={data}>{(d) => d.length ? <ul className="cases">{d.map((x) => <ProposalItem key={x.id} x={x} who />)}</ul> : <Empty>{t('Nobody has been proposed for a new rank.')}</Empty>}</Load></Dialog>
}
export function ProposalsBlock({ block }: BlockProps) {
  const data = useData<Proposal[]>('/proposals', samples.proposals()), only = block.props.view !== 'all'
  const { ws, can } = useWs(), [open, set] = useState(false)
  return <Panel block={block} title={t('Rank proposals')} action={can('staff.propose') && !ws.me.viewing && <Button small kind="quiet" onClick={() => set(true)}><Plus size={16} />{t('Propose')}</Button>}>{open && <ProposeAnyone onClose={() => set(false)} />}<Load from={data}>{(d) => { const rows = only ? d.filter((x) => x.status === 'pending') : d; return rows.length ? <ul className="cases">{rows.map((x) => <ProposalItem key={x.id} x={x} who />)}</ul> : <Empty>{t('Nobody has been proposed for a new rank.')}</Empty> }}</Load></Panel>
}

// ---------- Sanctions ----------
type Sanction = { id: string; name: string; color: string; points: number; reason: string; at: number; expiresAt: number | null; until: number | null; seenAt: number | null; reply: string; replyAt: number | null; revokedAt: number | null; revokeNote: string; revoker: Person | null; author: Person | null; extra?: Extra[]; active: boolean }
const effect = (x: Pick<SanctionType, 'points' | 'days' | 'suspends'>) => [x.points === 1 ? t('1 point') : x.points ? t('{n} points', { n: x.points }) : '', x.days ? t('expires in {n} days', { n: x.days }) : t('never expires'), x.suspends ? t('can’t enter for {n} days', { n: x.suspends }) : ''].filter(Boolean).join(', ')

export function SanctionForm({ p, onClose, preview }: MiniProps & { p: Person; onClose: () => void }) {
  const { ws, send } = useWs(), types = ws.discipline.types, [type, set] = useState(types[0]?.id ?? ''), [reason, setReason] = useState('')
  return <Mini id="sanction" preview={preview} name={p.displayName} onClose={onClose} ok={!!type} texts={{ reason }} onSend={(extra) => send(`/staff/${p.id}/sanctions`, 'POST', { type, reason, extra })}
    left={<small className="muted">{ws.discipline.show ? t('{name} will be told and can read it.', { name: p.displayName }) : t('{name} is not told.', { name: p.displayName })}</small>} fields={{
      type: (f) => <fieldset className="field"><legend>{f.label}</legend><div className="options">{types.map((x) => <label key={x.id}><input type="radio" name="sanction" checked={type === x.id} onChange={() => set(x.id)} /><i className="dot big" style={{ background: x.color }} /><span><b>{x.name}</b><small>{effect(x)}</small></span></label>)}</div></fieldset>,
      reason: (f) => <MiniText long f={f} value={reason} onChange={setReason} /> }} />
}
/** Points so far, against the limit of the company. */
const Points = ({ n, limit }: { n: number; limit: number }) => { const over = limit > 0 && n >= limit; return <div className={over ? 'points over' : 'points'}><b>{limit ? t('{a} of {b} points', { a: n, b: limit }) : n === 1 ? t('1 point') : t('{n} points', { n })}</b>
  {limit > 0 && limit <= 10 && <span className="pips" aria-hidden>{Array.from({ length: limit }, (_, i) => <i key={i} className={i < n ? 'on' : ''} />)}</span>}{limit > 10 && <span className="meter" aria-hidden><i style={{ width: `${Math.min(100, (n / limit) * 100)}%` }} /></span>}</div> }

export function SanctionsTab({ p }: { p: Person }) {
  const { ws, send } = useWs(), self = p.id === ws.me.id, data = useData<{ points: number; limit: number; canGive: boolean; items: Sanction[] }>(`/staff/${p.id}/sanctions`), [open, set] = useState(false), [answer, setAnswer] = useState<Sanction | null>(null), [back, setBack] = useState<Sanction | null>(null), [text, setText] = useState('')
  return <section className="person-card"><header><h2>{t('Sanctions')}</h2>{data.data?.canGive && !ws.me.viewing && <Button small onClick={() => set(true)}><Gavel size={16} />{t('Give a sanction')}</Button>}</header><Load from={data}>{(d) => <>
    {d.items.length > 0 && <Points n={d.points} limit={d.limit} />}{d.limit > 0 && d.points >= d.limit && !self && <p className="error">{t('They have reached the limit. It is time to talk to them or decide something else.')}</p>}
    {d.items.length ? <ul className="penalties">{d.items.map((x) => <li key={x.id} className={x.active ? '' : 'past'}><span className="penalty-icon" style={{ '--tint': x.color } as React.CSSProperties}><Gavel size={19} aria-hidden /></span>
      <div><div className="row wrap penalty-name"><b>{x.name}</b>{x.points > 0 && <span className="tag">{x.points === 1 ? t('1 point') : t('{n} points', { n: x.points })}</span>}{!x.active && <span className="tag">{x.revokedAt ? t('Taken back') : t('Expired')}</span>}</div><p>{x.reason}</p><Extras x={x.extra} />
        <small className="muted">{[x.author && t('{name}, {when}', { name: x.author.displayName, when: ago(x.at) }), x.until && x.until > Date.now() && !x.revokedAt ? t('suspended until {date}', { date: shortDate(x.until) }) : '', x.active && x.expiresAt ? t('expires on {date}', { date: shortDate(x.expiresAt) }) : '', !self && ws.discipline.show ? (x.seenAt ? t('read {when}', { when: ago(x.seenAt) }) : t('not read yet')) : ''].filter(Boolean).join(', ')}</small>
        {x.revokedAt && <small className="muted">{t('Taken back by {name}', { name: x.revoker?.displayName ?? '' })}{x.revokeNote && `: ${x.revokeNote}`}</small>}{x.reply && <blockquote><b>{t('Answer from {name}', { name: p.displayName })}</b><p>{x.reply}</p></blockquote>}</div>
      {!ws.me.viewing && (self ? ws.discipline.show && !x.replyAt : d.canGive && !x.revokedAt) && (self ? <Button small onClick={() => { setText(''); setAnswer(x) }}>{t('Answer')}</Button> : <Button small onClick={() => { setText(''); setBack(x) }}>{t('Take back')}</Button>)}</li>)}</ul> : <p className="muted">{self ? t('You have no sanctions.') : t('No sanctions.')}</p>}</>}</Load>
    {open && <SanctionForm p={p} onClose={() => set(false)} />}
    {answer && <Dialog title={t('Answer')} onClose={() => setAnswer(null)}><Long label={t('Your side of it')} hint={t('You can only answer once.')} value={text} onChange={setText} /><div className="row end"><Button kind="main" disabled={!text.trim()} onClick={async () => { await send(`/sanctions/${answer.id}/reply`, 'POST', { text }); refreshAll(); setAnswer(null); toast(t('Sent')) }}>{t('Send')}</Button></div></Dialog>}
    {back && <Dialog title={t('Take back this sanction?')} onClose={() => setBack(null)}><p>{t('Its points and its suspension stop counting. It stays in the list as taken back.')}</p><Text label={`${t('Reason')} (${t('optional')})`} value={text} maxLength={500} onChange={setText} /><div className="row end"><Button onClick={() => setBack(null)}>{t('Cancel')}</Button><Button kind="main" onClick={async () => { await send(`/sanctions/${back.id}/revoke`, 'POST', { note: text }); refreshAll(); setBack(null); toast(t('Taken back')) }}>{t('Take back')}</Button></div></Dialog>}</section>
}
export function SanctionsBlock({ block }: BlockProps) {
  const { can, ws } = useWs(), data = useData<{ limit: number; people: { person: Person; role: string; points: number; items: Sanction[] }[] }>(can('staff.sanction') ? '/sanctions' : null, samples.sanctions())
  if (!can('staff.sanction')) return <Panel block={block} title={t('Active sanctions')}><Empty>{t("Your rank can't see sanctions.")}</Empty></Panel>
  return <Panel block={block} title={t('Active sanctions')}><Load from={data}>{(d) => d.people.length ? <ul className="penalties listed">{d.people.map((x) => <li key={x.person.id}><div className="row between wrap"><WhoLink p={x.person} sub={x.role} /><Points n={x.points} limit={d.limit} /></div><div className="row wrap">{x.items.map((s) => <span key={s.id} className="tag team" title={s.reason}><i className="dot" style={{ background: s.color }} />{s.name}</span>)}</div></li>)}</ul> : <Empty>{t('Nobody has active sanctions.')}</Empty>}</Load></Panel>
}

export function SanctionSettings({ Save }: { Save: (p: { dirty: boolean; onSave: () => Promise<unknown>; onReset: () => void }) => React.ReactNode }) {
  const { ws, send, reload } = useWs(), [v, set] = useState<Discipline>(ws.discipline), saved = JSON.stringify(ws.discipline), change = (id: string, x: Partial<SanctionType>) => set({ ...v, types: v.types.map((y) => (y.id === id ? { ...y, ...x } : y)) })
  useEffect(() => set(ws.discipline), [saved])
  return <><p>{t('Decide which sanctions there are, what each one means and when to warn you that someone has had too many. The ones already given do not change.')}</p>
    <section className="box"><Text label={t('Warn when someone reaches')} hint={t('In points. With 0 there is no limit.')} type="number" min={0} max={1000} value={v.limit} onChange={(x) => set({ ...v, limit: Math.max(0, Math.round(+x)) })} /><Toggle label={t('The person is told, can read it and can answer')} value={v.show} onChange={(show) => set({ ...v, show })} /></section>
    {v.types.map((x) => <section className="box" key={x.id}><div className="row between"><Text label={t('Name')} value={x.name} maxLength={40} onChange={(name) => change(x.id, { name })} /><IconButton label={t('Delete type')} disabled={v.types.length < 2} onClick={() => set({ ...v, types: v.types.filter((y) => y !== x) })}><Trash2 size={17} /></IconButton></div>
      <ColorField label={t('Color')} value={x.color} onChange={(color) => change(x.id, { color })} />
      <div className="three"><Text label={t('Points')} type="number" min={0} max={100} value={x.points} onChange={(n) => change(x.id, { points: +n })} /><Text label={t('Expires after')} hint={t('Days. 0 is never.')} type="number" min={0} max={3650} value={x.days} onChange={(n) => change(x.id, { days: +n })} /><Text label={t('Suspended for')} hint={t('Days without entering. 0 is none.')} type="number" min={0} max={365} value={x.suspends} onChange={(n) => change(x.id, { suspends: +n })} /></div></section>)}
    <div className="row wrap"><Button disabled={v.types.length >= 20} onClick={() => set({ ...v, types: [...v.types, { id: uid(), name: t('New type'), color: '#0D69AC', points: 1, days: 30, suspends: 0 }] })}><Plus size={17} />{t('Add type')}</Button><Button kind="quiet" onClick={async () => { if (await ask(t('Go back to the original ones?'), t('Go back'))) set(defaultDiscipline(ws.language === 'es')) }}>{t('Go back to the original')}</Button></div>
    <Save dirty={JSON.stringify(v) !== saved} onReset={() => set(ws.discipline)} onSave={async () => { await send('/discipline', 'PUT', v); await reload() }} /></>
}
