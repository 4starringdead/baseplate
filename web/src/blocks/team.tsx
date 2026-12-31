import { lazy, Suspense, useContext, useEffect, useState } from 'react'
import { Link } from 'wouter'
import { Pin, PinOff, Plus, SmilePlus, Trash2 } from 'lucide-react'
import type { Person } from '../../../shared/types.ts'
import { OnlineCtx, refreshAll, refreshTopic, SampleCtx, useData, useWs } from '../api.ts'
import { ago, duration, isoDate, number, shortDate, t } from '../i18n.ts'
import { samples } from '../sample.ts'
import { ask, Avatar, Button, Dialog, Empty, IconButton, ImageField, Long, Select, Text, toast } from '../ui.tsx'
import type { Extra } from '../../../shared/mini.ts'
import { Extras, Mini, type MiniProps } from '../Mini.tsx'
import { AddMinutes } from '../Minutes.tsx'
import { Load, Panel, WhoLink, type BlockProps } from './kit.tsx'

const load = () => import('./markdown.tsx'), Rich = lazy(load)
setTimeout(load, 300)
/** Text with format. While the formatter downloads, the plain text is already there. */
export const Md = ({ children }: { children: string }) => <div className="md"><Suspense fallback={<p style={{ whiteSpace: 'pre-wrap' }}>{children.replace(/[*_`#]{1,3}/g, '')}</p>}><Rich>{children}</Rich></Suspense></div>

// ---------- Wall ----------
type Post = { id: string; person: Person; body: string; image: string; pinned: boolean; at: number; extra?: Extra[]; reactions?: { emoji: string; n: number; mine: boolean; who: string }[] }
const EMOJI = ['👍', '❤️', '🎉', '😂', '👀', '🫡']
function Reactions({ post }: { post: Post }) {
  const { send } = useWs(), [open, set] = useState(false), list = post.reactions ?? []
  const react = (emoji: string) => { set(false); send(`/posts/${post.id}/react`, 'POST', { emoji }).then(() => refreshTopic('posts'), (e) => toast(e.message, true)) }
  return <><button type="button" className="icon-btn" aria-label={t('React')} title={t('React')} aria-expanded={open} onClick={() => set(!open)}><SmilePlus size={16} /></button>
    {(list.length > 0 || open) && <div className="reactions">{list.map((r) => <button type="button" key={r.emoji} aria-pressed={r.mine} aria-label={`${r.emoji} ${r.n}: ${r.who}`} title={r.who} onClick={() => react(r.emoji)}>{r.emoji} <b>{r.n}</b></button>)}{open && EMOJI.filter((e) => !list.some((r) => r.emoji === e)).map((e) => <button type="button" className="new" key={e} aria-label={t('React with {emoji}', { emoji: e })} onClick={() => react(e)}>{e}</button>)}</div>}</>
}
export function PostForm({ inline, onClose, preview }: MiniProps & { inline?: boolean; onClose: () => void }) {
  const { send } = useWs(), [text, setText] = useState(''), [image, setImage] = useState('')
  return <Mini id="post" preview={preview} inline={inline} onClose={onClose} ok={!!text.trim() || !!image} onSend={async (extra) => { await send('/posts', 'POST', { body: text, image, extra }); setText(''); setImage('') }} fields={{
    body: (f) => <Long label={f.label} hint={f.help || undefined} value={text} onChange={setText} rows={3} placeholder={f.placeholder} />, image: (f) => <ImageField label={f.label} value={image} onChange={setImage} /> }} />
}
export function WallBlock({ block }: BlockProps) {
  const { ws, can, send } = useWs()
  const posts = useData<Post[]>(`/posts?limit=${block.props.limit ?? 5}`, samples.posts())
  const [open, setOpen] = useState(false)
  return (
    <Panel block={block} title={t('Wall')} action={can('wall.post') && !block.props.composer && <Button small kind="quiet" onClick={() => setOpen(true)}><Plus size={16} />{t('Write')}</Button>}>
      {can('wall.post') && block.props.composer && <div className="composer"><PostForm inline onClose={() => {}} /></div>}
      <Load from={posts}>{(d) => d.length ? <div className="posts">{d.map((p) => (
        <article key={p.id}>
          <div className="row between"><WhoLink p={p.person} sub={ago(p.at)} />
            <div className="row tight tools">{p.reactions && <Reactions post={p} />}{p.pinned && !can('wall.pin') && <Pin size={16} aria-label={t('Pinned')} />}
              {can('wall.pin') && <IconButton label={p.pinned ? t('Unpin') : t('Pin')} aria-pressed={p.pinned} onClick={async () => { await send(`/posts/${p.id}`, 'PATCH', { pinned: !p.pinned }); refreshAll() }}>{p.pinned ? <PinOff size={16} /> : <Pin size={16} />}</IconButton>}
              {(can('wall.delete') || p.person.id === ws.me.id) && <IconButton label={t('Delete post')} onClick={async () => { if ((await ask(t('Delete this post? This cannot be undone.')))) { await send(`/posts/${p.id}`, 'DELETE'); refreshAll() } }}><Trash2 size={16} /></IconButton>}
            </div></div>
          <Md>{p.body}</Md>{p.image && <img className="post-image" src={p.image} alt="" loading="lazy" />}<Extras x={p.extra} />
        </article>))}</div> : <Empty>{can('wall.post') ? t('No posts yet. Write the first one.') : t('No posts yet.')}</Empty>}</Load>
      {open && <PostForm onClose={() => setOpen(false)} />}
    </Panel>
  )
}

// ---------- Activity ----------
export function ActivityBlock({ block }: BlockProps) {
  const { can } = useWs()
  const scope = block.props.scope === 'all' && can('activity.all') ? 'all' : 'mine', n = Number(block.props.days ?? 14)
  const data = useData<{ days: { date: string; minutes: number }[]; total: number }>(`/activity?scope=${scope}&days=${n}`, samples.activity(n))
  return (
    <Panel block={block} title={scope === 'all' ? t('Team activity') : t('My activity')} action={scope === 'all' && <AddMinutesButton />}>
      <Load from={data}>{(d) => {
        const max = Math.max(60, ...d.days.map((x) => x.minutes)), top = Math.ceil(max / 60) * 60, every = Math.ceil(d.days.length / 7)
        return <figure className="chart"><figcaption>{t('{time} in the last {n} days', { time: duration(d.total), n })}</figcaption>
          <div className="bars" style={{ '--n': d.days.length } as React.CSSProperties}><span className="axis top">{duration(top)}</span>
            {d.days.map((x, i) => <div key={x.date} className="bar" role="img" tabIndex={0} aria-label={`${isoDate(x.date)}: ${duration(x.minutes)}`}><i style={{ height: `${(x.minutes / top) * 100}%` }} /><span className="tip">{isoDate(x.date)}<b>{duration(x.minutes)}</b></span>{(d.days.length - 1 - i) % every === 0 && <em>{isoDate(x.date)}</em>}</div>)}
          </div></figure>
      }}</Load>
    </Panel>
  )
}
function AddMinutesButton() {
  const { ws, can } = useWs(), sample = useContext(SampleCtx), [open, set] = useState(false)
  if (!can('activity.manage') || ws.me.viewing) return null
  return <><Button small kind="quiet" disabled={sample} onClick={() => set(true)}><Plus size={16} />{t('Add minutes')}</Button>{open && <AddMinutes onClose={() => set(false)} />}</>
}
export function LeaderboardBlock({ block }: BlockProps) {
  const { can } = useWs()
  const data = useData<{ person: Person; minutes: number }[]>(can('activity.all') ? `/leaderboard?limit=${block.props.limit ?? 8}` : null, samples.leaderboard())
  return (
    <Panel block={block} title={t('Most active this week')} action={<AddMinutesButton />}>
      {can('activity.all') ? <Load from={data}>{(d) => d.some((x) => x.minutes) ? <ol className="ranking">{d.map((x) => <li key={x.person.id}><WhoLink p={x.person} size={30} /><span className="meter"><i style={{ width: `${(x.minutes / Math.max(1, d[0].minutes)) * 100}%` }} /></span><b>{duration(x.minutes)}</b></li>)}</ol> : <Empty>{t('Nobody has played yet this week.')}</Empty>}</Load>
        : <Empty>{t("Your rank can't see the team's activity.")}</Empty>}
    </Panel>
  )
}
export function PersonSelect({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const people = useData<Person[]>('/people', [])
  return <Select label={label} value={value} onChange={onChange} options={[['', t('Choose a person')], ...(people.data ?? []).map((p): [string, string] => [String(p.id), `${p.displayName} (@${p.username})`])]} />
}

export const STATS: Record<string, string> = { members: 'People in the team', group: 'Members in the group', minutes: 'Played this week', sessions: 'Sessions this week', away: 'Away today', pending: 'Requests to review' }
export function StatBlock({ block }: BlockProps) {
  const { can } = useWs()
  const m: string = block.props.metric ?? 'members'
  const blocked = (m === 'minutes' && !can('activity.all')) || (m === 'pending' && !can('notices.manage'))
  const data = useData<{ value: number; before?: number; trend?: number[] }>(blocked ? null : `/stat/${m}`, samples.stat()), d = data.data, up = d?.before ? Math.round(((d.value - d.before) / d.before) * 100) : 0
  const show = (n: number) => (m === 'minutes' ? duration(n) : number(n)), most = Math.max(1, ...(d?.trend ?? []))
  return <div className="stat-in"><span>{block.props.title || t(STATS[m])}</span><div className="row"><b>{d ? show(d.value) : '–'}</b>{!!d?.before && <small title={t('Last week: {n}', { n: show(d.before) })}>{up !== 0 && Math.abs(up) < 1000 ? <span className={up > 0 ? 'good' : ''}>{up > 0 ? '▲' : '▼'} {number(Math.abs(up))}%</span> : t('Last week: {n}', { n: show(d.before) })}</small>}</div>
    {!!d?.trend?.some((n, i) => n && i < 7) && <svg className="spark" viewBox="0 0 78 26" role="img" aria-label={t('The last eight weeks')}>{d.trend.map((n, i) => <rect key={i} x={i * 10} y={26 - Math.max(2, (n / most) * 26)} width="7" height={Math.max(2, (n / most) * 26)} rx="1.5" className={i === 7 ? 'on' : ''} />)}</svg>}</div>
}

// ---------- Who is here ----------
export function OnlineBlock({ block }: BlockProps) {
  const { can } = useWs(), here = useContext(OnlineCtx), isSample = useContext(SampleCtx), key = here.map((x) => x.id).join(), data = useData<(Person & { role: string })[]>(can('staff.view') ? '/online' : null, samples.staff().slice(0, 3))
  useEffect(() => { if (!isSample) refreshTopic('online') }, [key])
  return <Panel block={block} title={t('Here now')}>{!can('staff.view') ? <Empty>{t("Your rank can't see the staff list.")}</Empty> : <Load from={data}>{(d) => d.length ? <ul className="here">{d.map((p) => <li key={p.id}><WhoLink p={p} sub={p.role} live /></li>)}</ul> : <Empty>{t('Nobody else is here.')}</Empty>}</Load>}</Panel>
}

// ---------- Staff ----------
type Member = Person & { teams?: { name: string; color: string }[]; role: string; roleId: string; rank: number; away: boolean; minutes: number | null }
export function StaffBlock({ block }: BlockProps) {
  const { ws, can } = useWs()
  const data = useData<Member[]>(can('staff.view') ? '/staff' : null, samples.staff())
  const [q, setQ] = useState(''), [role, setRole] = useState(''), [dep, setDep] = useState('')
  if (!can('staff.view')) return <Panel block={block} title={t('Staff')}><Empty>{t("Your rank can't see the staff list.")}</Empty></Panel>
  return (
    <Panel block={block} title={t('Staff')} action={<AddMinutesButton />}><Load from={data}>{(d) => {
      const deps = [...new Set(d.flatMap((p) => p.teams?.map((g) => g.name) ?? []))].sort()
      const s = q.toLowerCase(), rows = d.filter((p) => (!role || p.role === role) && (!dep || (dep === '-' ? !p.teams?.length : p.teams?.some((g) => g.name === dep))) && (p.username + ' ' + p.displayName).toLowerCase().includes(s))
      const tag = (p: Member) => <>{p.teams?.map((g) => <span key={g.name} className="tag team"><i className="dot" style={{ background: g.color }} />{g.name}</span>)}{p.away && <span className="tag">{t('Away')}</span>}</>
      return <>
        <div className="filters"><input type="search" aria-label={t('Search by name')} placeholder={t('Search by name')} value={q} onChange={(e) => setQ(e.target.value)} />
          <select aria-label={t('Rank')} value={role} onChange={(e) => setRole(e.target.value)}><option value="">{t('All ranks')}</option>{[...new Set(d.map((p) => p.role))].filter(Boolean).map((r) => <option key={r}>{r}</option>)}</select>
          {deps.length > 0 && <select aria-label={t('Department')} value={dep} onChange={(e) => setDep(e.target.value)}><option value="">{t('All departments')}</option>{deps.map((n) => <option key={n}>{n}</option>)}<option value="-">{t('In no department')}</option></select>}</div>
        {!rows.length ? <Empty>{t('Nobody matches.')}</Empty> : block.props.view === 'cards'
          ? <div className="people">{rows.map((p) => <Link key={p.id} href={`/c/${ws.id}/people/${p.id}`}><Avatar p={p} size={64} /><b>{p.displayName}</b><small>{p.role}</small>{tag(p)}</Link>)}</div>
          : <div className="scroll"><table><thead><tr><th>{t('Name')}</th><th>{t('Rank')}</th>{d[0]?.minutes !== null && <th className="num">{t('This week')}</th>}</tr></thead>
            <tbody>{rows.map((p) => <tr key={p.id}><td><WhoLink p={p} /></td><td>{p.role} {tag(p)}</td>{p.minutes !== null && <td className="num">{duration(p.minutes)}</td>}</tr>)}</tbody></table></div>}
      </>
    }}</Load></Panel>
  )
}

