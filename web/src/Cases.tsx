// Cases: a mailbox for questions, complaints and reports, each with a private conversation.
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Eye, EyeOff, Lock, Plus, Send, Trash2, VenetianMask } from 'lucide-react'
import type { Case, CaseKind, CasePost, CaseStatus, FullCase } from '../../shared/cases.ts'
import type { Person } from '../../shared/types.ts'
import { refreshTopic, useData, useWs } from './api.ts'
import { Load, Panel, Who, type BlockProps } from './blocks/kit.tsx'
import { ago, t } from './i18n.ts'
import { samples } from './sample.ts'
import { ask, Avatar, Button, ColorField, Dialog, Empty, IconButton, Long, RolePicker, Select, Text, Toggle, toast } from './ui.tsx'

type Kind = Omit<CaseKind, 'readers'> & { who: Person[] }
type Setup = { kinds: Kind[]; people: Person[] }
const again = () => refreshTopic('cases')
const STATUS = (x: Pick<Case, 'status' | 'canAttend'>): [string, string] => x.status === 'closed' ? ['', t('Closed')] : x.status === 'open' ? [x.canAttend ? 'denied' : 'pending', x.canAttend ? t('To answer') : t('Waiting for an answer')] : [x.canAttend ? '' : 'approved', x.canAttend ? t('Waiting for them') : t('Answered')]
/** Links people paste, ready to open. Everything else stays as text. */
const linked = (s: string): ReactNode[] => s.split(/(https?:\/\/[^\s<>"]+)/g).map((x, i) => (i % 2 ? <a key={i} href={x} target="_blank" rel="noopener noreferrer nofollow">{x}</a> : x))
const names = (list: Person[]) => list.length <= 3 ? new Intl.ListFormat(document.documentElement.lang || 'en').format(list.map((p) => p.displayName)) : t('{names} and {n} more', { names: list.slice(0, 2).map((p) => p.displayName).join(', '), n: list.length - 2 })
const Nobody = ({ size = 34 }: { size?: number }) => <span className="avatar nobody" style={{ width: size, height: size }}><VenetianMask size={size * 0.56} aria-hidden /></span>
const Author = ({ p, mine, sub, size }: { p: Person | null; mine: boolean; sub?: ReactNode; size?: number }) => p ? <Who p={p} size={size} sub={sub} /> : <span className="who"><Nobody size={size} /><span><b>{mine ? t('You, without your name') : t('Anonymous')}</b><small>{sub}</small></span></span>

export function CasesBlock({ block }: BlockProps) {
  const { ws } = useWs(), data = useData<Case[]>('/cases', samples.cases()), setup = useData<Setup>('/cases/setup').data, [open, set] = useState(''), [write, setWrite] = useState(false), [tab, setTab] = useState('')
  return <Panel block={block} title={t('Cases')} action={!ws.me.viewing && <Button small kind="main" onClick={() => setWrite(true)}><Plus size={16} />{t('New case')}</Button>}><Load from={data}>{(all) => {
    const mineOnly = block.props.scope === 'mine', work = mineOnly ? [] : all.filter((x) => x.canAttend), mine = all.filter((x) => x.mine), here = work.length ? tab || 'open' : 'mine'
    const lists: Record<string, Case[]> = { open: work.filter((x) => x.status !== 'closed').sort((a, b) => +(b.status === 'open') - +(a.status === 'open') || b.updated - a.updated), me: work.filter((x) => x.status !== 'closed' && x.assignee?.id === ws.me.id), closed: work.filter((x) => x.status === 'closed'), mine }, rows = lists[here]
    const chip = (id: string, label: string) => (id === 'open' || lists[id].length > 0) && <button type="button" key={id} aria-pressed={here === id} onClick={() => setTab(id)}>{label}{id !== 'closed' && lists[id].length > 0 && ` (${lists[id].length})`}</button>
    return <>{work.length > 0 && <div className="chips case-tabs">{chip('open', t('To attend to'))}{chip('me', t('Assigned to me'))}{chip('mine', t('Sent by me'))}{chip('closed', t('Closed'))}</div>}
      {rows.length ? <ul className="case-list">{rows.map((x) => { const k = setup?.kinds.find((y) => y.id === x.kind), [tag, says] = STATUS(x); return <li key={x.id}><button type="button" className={x.status === 'closed' ? 'past' : ''} onClick={() => set(x.id)}><i style={{ background: k?.color ?? 'var(--line-strong)' }} /><span><b>{x.title}</b><small>{[`#${x.number}`, k?.name, x.canAttend ? x.author?.displayName ?? t('Anonymous') : '', ago(x.updated)].filter(Boolean).join(', ')}</small></span><span className={`tag ${tag}`}>{says}</span>{x.assignee && <Avatar p={x.assignee} size={26} />}</button></li> })}</ul>
        : <Empty>{ws.me.viewing ? t('Cases are private. Go back to yourself to see yours.') : here === 'mine' ? t('Do you have a question, a complaint or an idea? Write it here. Only the people who attend to it can read it.') : t('Nothing left to answer.')}</Empty>}</> }}</Load>
    {open && <CaseDialog id={open} onClose={() => set('')} />}{write && <CaseForm onClose={() => setWrite(false)} onDone={(id) => { setWrite(false); set(id) }} />}</Panel>
}

export function CaseDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { ws, send, can } = useWs(), data = useData<FullCase>(`/cases/${id}`), setup = useData<Setup>('/cases/setup').data, [text, set] = useState(''), [inside, setInside] = useState(false), end = useRef<HTMLDivElement>(null), x = data.data, n = x?.posts.length
  useEffect(() => { end.current?.scrollIntoView({ block: 'nearest' }) }, [n])
  const act = async (p: Promise<unknown>) => { try { await p; again(); return true } catch (e) { toast((e as Error).message, true); return false } }
  const event = (p: CasePost, c: Case) => { const who = p.person?.displayName ?? (c.mine ? t('You') : t('Whoever wrote it')); return p.event === 'closed' ? t('{who} closed the case', { who }) : p.event === 'open' ? t('{who} opened it again', { who }) : t('{who} gave it to {name}', { who, name: p.body }) }
  return <Dialog wide title={x ? `${x.title}` : t('Case')} onClose={onClose}><Load from={data}>{(c) => { const k = setup?.kinds.find((y) => y.id === c.kind), [tag, says] = STATUS(c)
    return <div className="case-view"><div className="case-main"><div className="case-posts">{c.posts.map((p) => p.event ? <p key={p.id} className="case-event">{event(p, c)}, {ago(p.at)}</p> : <article key={p.id} className={p.inside ? 'inside' : p.fromAuthor ? '' : 'team'}><header><Author p={p.person} mine={c.mine} size={30} sub={ago(p.at)} />{p.inside && <span className="tag"><EyeOff size={12} aria-hidden /> {t('Only for the team')}</span>}</header><p className="lines">{linked(p.body)}</p></article>)}<div ref={end} /></div>
      <form onSubmit={async (e) => { e.preventDefault(); if (text.trim() && await act(send(`/cases/${c.id}`, 'POST', { body: text, inside }))) { set(''); setInside(false) } }}>
        <Long label={inside ? t('Note for the team') : c.status === 'closed' ? t('Write to open it again') : t('Your answer')} rows={3} value={text} onChange={set} />
        <div className="row between wrap">{c.canAttend ? <Toggle label={t('Only for the team')} value={inside} onChange={setInside} /> : <span />}<span className="row">{c.status !== 'closed' && <Button onClick={() => act(send(`/cases/${c.id}`, 'PATCH', { status: 'closed' }))}>{t('Close case')}</Button>}<button type="submit" className="btn main" disabled={!text.trim()}><Send size={16} />{inside ? t('Save note') : t('Send')}</button></span></div></form></div>
      <aside><dl><div><dt>{t('Status')}</dt><dd><span className={`tag ${tag}`}>{says}</span></dd></div><div><dt>{t('Type')}</dt><dd><i className="dot" style={{ background: k?.color }} />{k?.name ?? '–'}, #{c.number}</dd></div>
        <div><dt>{t('Sent by')}</dt><dd><Author p={c.author} mine={c.mine} size={28} sub={ago(c.at)} /></dd></div>
        {c.about && <div><dt>{t('It is about')}</dt><dd><Who p={c.about} size={28} /></dd></div>}{c.player && <div><dt>{t('Player')}</dt><dd><a href={`https://www.roblox.com/search/users?keyword=${encodeURIComponent(c.player)}`} target="_blank" rel="noopener noreferrer">{c.player}</a></dd></div>}
        <div><dt>{t('Attended by')}</dt><dd>{c.canAttend ? <select aria-label={t('Attended by')} value={c.assignee?.id ?? ''} onChange={(e) => act(send(`/cases/${c.id}`, 'PATCH', { assigneeId: e.target.value ? +e.target.value : null }))}><option value="">{t('Nobody yet')}</option>{c.readers.map((p) => <option key={p.id} value={p.id}>{p.displayName}</option>)}</select> : c.assignee ? <Who p={c.assignee} size={28} /> : t('Nobody yet')}</dd></div></dl>
        <p className="case-who"><Eye size={16} aria-hidden /><span>{t('{names} can read it.', { names: names(c.readers) })}{c.about && ` ${t('{name} can’t.', { name: c.about.displayName })}`}</span></p>
        {can('admin') && <Button small kind="quiet" onClick={async () => { if (await ask(t('Delete this case and its whole conversation?')) && await act(send(`/cases/${c.id}`, 'DELETE'))) onClose() }}><Trash2 size={15} />{t('Delete case')}</Button>}</aside></div> }}</Load></Dialog>
}

export function CaseForm({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => void }) {
  const { send } = useWs(), data = useData<Setup>('/cases/setup'), [v, set] = useState({ kind: '', title: '', body: '', aboutId: '', player: '', anonymous: false }), k = data.data?.kinds.find((x) => x.id === v.kind)
  return <Dialog title={k ? k.name : t('What is it about?')} onClose={onClose}><Load from={data}>{(d) => !k ? <div className="case-kinds">{d.kinds.map((x) => <button type="button" key={x.id} onClick={() => set({ ...v, kind: x.id, anonymous: false })}><i style={{ background: x.color }} /><b>{x.name}</b>{x.anonymous && <small>{t('You can send it without your name')}</small>}</button>)}</div> : <>
    {k.text && <p>{k.text}</p>}
    {k.about === 'staff' && <Select label={`${t('Who is it about?')} (${t('optional')})`} value={v.aboutId} onChange={(aboutId) => set({ ...v, aboutId })} options={[['', t('Nobody in particular')], ...d.people.map((p): [string, string] => [String(p.id), `${p.displayName} (@${p.username})`])]} />}
    {k.about === 'player' && <Text label={t('Roblox username of the player')} value={v.player} maxLength={60} onChange={(player) => set({ ...v, player })} />}
    <Text label={t('Title')} value={v.title} maxLength={140} onChange={(title) => set({ ...v, title })} /><Long label={t('What happened')} rows={6} value={v.body} onChange={(body) => set({ ...v, body })} />
    {k.anonymous && <Toggle label={t('Send it without my name')} value={v.anonymous} onChange={(anonymous) => set({ ...v, anonymous })} />}
    <p className="case-who"><Lock size={16} aria-hidden /><span>{(() => { const who = k.who.filter((p) => String(p.id) !== v.aboutId); return who.length ? t('Only {names} can read it.', { names: names(who) }) : t('Right now nobody else could attend to it. Talk to whoever runs the company.') })()}{v.anonymous && k.who.some((p) => String(p.id) !== v.aboutId) && ` ${t('Nobody will see who wrote it, not even them. Take care not to say it in the text.')}`}</span></p>
    <div className="row between"><Button onClick={() => set({ ...v, kind: '' })}>{t('Back')}</Button><Button kind="main" disabled={!v.title.trim() || !v.body.trim() || (k.about === 'player' && !v.player.trim())} onClick={async () => { const { id } = await send<{ id: string }>('/cases', 'POST', v); again(); toast(t('Sent')); onDone(id) }}>{t('Send')}</Button></div></>}</Load></Dialog>
}

export function CaseSettings({ Save }: { Save: (p: { dirty: boolean; onSave: () => Promise<unknown>; onReset: () => void }) => ReactNode }) {
  const { ws, send } = useWs(), data = useData<CaseKind[]>('/cases/kinds'), saved = JSON.stringify(data.data), [v, set] = useState(data.data)
  useEffect(() => set(data.data), [saved])
  if (!v) return <Load from={data}>{() => null}</Load>
  const up = (i: number, x: Partial<CaseKind>) => set(v.map((y, j) => (j === i ? { ...y, ...x } : y))), move = (i: number, to: number) => { const l = [...v]; l.splice(to, 0, ...l.splice(i, 1)); set(l) }
  return <><p>{t('What people can write about in the section Cases. To attend to them, a rank needs the permission “{perm}”.', { perm: t('Attend to the questions, complaints and reports people send') })}</p>
    {v.map((k, i) => <section key={k.id || i} className="box"><div className="row between rule-pick"><Text label={t('Name')} value={k.name} maxLength={60} onChange={(name) => up(i, { name })} /><IconButton label={t('Move up')} disabled={!i} onClick={() => move(i, i - 1)}><ArrowUp size={17} /></IconButton><IconButton label={t('Move down')} disabled={i === v.length - 1} onClick={() => move(i, i + 1)}><ArrowDown size={17} /></IconButton><IconButton label={t('Delete type')} disabled={v.length === 1} onClick={() => set(v.filter((_, j) => j !== i))}><Trash2 size={17} /></IconButton></div>
      <ColorField label={t('Color')} value={k.color} onChange={(color) => up(i, { color })} /><Long label={`${t('Help for whoever writes')} (${t('optional')})`} rows={2} value={k.text} onChange={(text) => up(i, { text })} />
      <Select label={t('It asks about')} value={k.about} onChange={(about) => up(i, { about: about as CaseKind['about'] })} options={[['', t('Nobody')], ['staff', t('Someone in the team')], ['player', t('A player of the game')]]} />
      <Toggle label={t('It can be sent without a name')} value={k.anonymous} onChange={(anonymous) => up(i, { anonymous })} /><RolePicker label={t('Who gets it')} none={t('Everyone who attends to cases')} hint={t('Full control always gets it. The person a case is about never does.')} roles={ws.roles} value={k.readers} onChange={(readers) => up(i, { readers })} /></section>)}
    <div><Button onClick={() => set([...v, { id: Math.random().toString(36).slice(2, 12), name: t('New type'), text: '', color: '#0D69AC', about: '', anonymous: false, readers: [] }])}><Plus size={17} />{t('Add type')}</Button></div>
    <Save dirty={JSON.stringify(v) !== saved} onReset={() => set(data.data)} onSave={async () => { await send('/cases/kinds', 'PUT', { kinds: v }); again() }} /></>
}
