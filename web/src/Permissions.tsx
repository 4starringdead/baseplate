import { useEffect, useState } from 'react'
import { Link } from 'wouter'
import { Crown, Ban, Check, Eye, Minus, Pencil, Plus, X } from 'lucide-react'
import { PERM_PRESETS, PERMS, type Limits, type Perm, type Person, type Role, type Team } from '../../shared/types.ts'
import { refreshAll, setViewAs, useWs } from './api.ts'
import { number, t } from './i18n.ts'
import { ask, Avatar, Button, ColorField, Dialog, Empty, IconButton, Loading, Select, Segments, Text, Toggle, toast } from './ui.tsx'
import { Who } from './blocks/kit.tsx'

const GROUPS = [...new Set(PERMS.map((p) => p.group))]
const labelOf = (p: Perm) => t(PERMS.find((x) => x.key === p)!.label)
const same = (a: Perm[], b: Perm[]) => a.length === b.length && a.every((x) => b.includes(x))
export const PRESETS = () => ({ none: t('No access'), staff: t('Staff'), manager: t('Manager'), admin: t('Full control') })
/** Turning anything on also lets them in; taking the entry away clears the rest. */
export const flip = (mine: Perm[], p: Perm, on: boolean): Perm[] => (p === 'access' && !on ? [] : on ? [...new Set<Perm>(['access', ...mine, p])] : mine.filter((x) => x !== p))

/** You can only hand out what you have yourself. */
function useGrant() {
  const { ws } = useWs()
  return { may: (p: Perm) => ws.me.isOwner || (p !== 'admin' && ws.me.perms.includes(p)), below: (r: Role) => ws.me.isOwner || r.rank < ws.me.rank }
}
function LimitSelect({ value, onChange }: { value: Limits; onChange: (v: Limits) => void }) {
  const { ws } = useWs()
  return <Select label={t('Highest rank they can give')} value={value.rank ?? ''} onChange={(rank) => onChange(rank ? { rank } : {})} options={[['', t('Any rank below theirs')], ...ws.roles.filter((r) => r.rank <= ws.me.maxRank).map((r): [string, string] => [r.id, r.name])]} />
}
function PermList({ value, onChange, limits, setLimits }: { value: Perm[]; onChange: (v: Perm[]) => void; limits: Limits; setLimits: (v: Limits) => void }) {
  const g = useGrant(), full = value.includes('admin')
  return <div className="perm-list">{GROUPS.map((x) => <fieldset className="field" key={x}><legend>{t(x)}</legend>{PERMS.filter((p) => p.group === x).map((p) => <div key={p.key} className={g.may(p.key) ? '' : 'locked'}><Toggle label={t(p.label)} value={full || value.includes(p.key)} onChange={(on) => g.may(p.key) && !(full && p.key !== 'admin') && onChange(flip(value, p.key, on))} />
    {p.key === 'staff.rank' && value.includes('staff.rank') && !full && <LimitSelect value={limits} onChange={setLimits} />}</div>)}</fieldset>)}</div>
}

export function Permissions() {
  const [tab, set] = useState('ranks')
  return <><Segments label={t('Give permissions to')} value={tab} onChange={set} options={[['ranks', t('Ranks')], ['people', t('People')]]} />{tab === 'ranks' ? <Ranks /> : <People />}<Preview /></>
}

// ---------- Ranks: every permission in one table ----------
function Ranks() {
  const { ws, send, reload } = useWs(), g = useGrant(), start = () => ({ perms: Object.fromEntries(ws.roles.map((r) => [r.id, r.perms])) as Record<string, Perm[]>, limits: Object.fromEntries(ws.roles.map((r) => [r.id, r.limits])) as Record<string, Limits> })
  const [v, set] = useState(start), dirty = JSON.stringify(v) !== JSON.stringify(start())
  useEffect(() => set(start()), [ws.roles])
  const put = (id: string, perms: Perm[]) => set({ ...v, perms: { ...v.perms, [id]: perms } })
  return <>
    <p className="muted">{t('Ranks come from your Roblox group. Someone with several ranks gets the permissions of all of them.')}</p>
    <div className="matrix"><table><thead><tr><th>{t('Permission')}</th>{ws.roles.map((r) => { const mine = v.perms[r.id] ?? [], preset = Object.entries(PERM_PRESETS).find(([, p]) => same(p, mine))?.[0] ?? ''
      return <th key={r.id} scope="col"><b>{r.name}</b><small>{number(r.memberCount)}</small><select aria-label={t('Quick setup for {name}', { name: r.name })} disabled={!g.below(r)} value={preset} onChange={(e) => e.target.value && put(r.id, PERM_PRESETS[e.target.value as 'staff'])}><option value="">{t('Custom')}</option>{Object.entries(PRESETS()).map(([k, l]) => <option key={k} value={k} disabled={!PERM_PRESETS[k as 'staff'].every(g.may)}>{l}</option>)}</select></th> })}</tr></thead>
      {GROUPS.map((x) => <tbody key={x}><tr className="matrix-group"><th scope="rowgroup">{t(x)}</th><td colSpan={ws.roles.length} /></tr>{PERMS.filter((p) => p.group === x).map((p) => <tr key={p.key}><th scope="row">{t(p.label)}</th>{ws.roles.map((r) => { const mine = v.perms[r.id] ?? [], full = mine.includes('admin'), on = full || mine.includes(p.key), locked = !g.below(r) || !g.may(p.key) || (full && p.key !== 'admin')
        return <td key={r.id}><button type="button" role="checkbox" aria-checked={on} aria-label={`${r.name}: ${t(p.label)}`} disabled={locked} className="tick" onClick={() => put(r.id, flip(mine, p.key, !on))}>{on && <Check size={15} strokeWidth={3} />}</button></td> })}</tr>)}</tbody>)}</table></div>
    {ws.roles.some((r) => v.perms[r.id]?.includes('staff.rank')) && <section className="box"><h2 className="small-title">{t('Highest rank they can give')}</h2>{ws.roles.filter((r) => v.perms[r.id]?.includes('staff.rank')).map((r) => <div className="row between" key={r.id}><b>{r.name}</b><select aria-label={r.name} style={{ width: 'auto' }} disabled={!g.below(r)} value={v.limits[r.id]?.rank ?? ''} onChange={(e) => set({ ...v, limits: { ...v.limits, [r.id]: e.target.value ? { rank: e.target.value } : {} } })}><option value="">{t('Any rank below theirs')}</option>{ws.roles.filter((x) => x.rank < r.rank && x.rank <= ws.me.maxRank).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></div>)}</section>}
    <Button onClick={async () => { const { people } = await send('/sync', 'POST'); await reload(); toast(t('Updated. {n} people have access.', { n: people })) }}>{t('Update from Roblox now')}</Button>
    {dirty && <div className="save-bar"><span>{t('You have unsaved changes')}</span><Button kind="quiet" onClick={() => set(start())}>{t('Discard')}</Button><Button kind="main" onClick={async () => { await send('/roles', 'PUT', v); await reload(); toast(t('Saved')) }}>{t('Save changes')}</Button></div>}
  </>
}

// ---------- Teams and people ----------
type FullTeam = Omit<Team, 'people'> & { people: { id: number; until?: string; head?: boolean; person?: Person }[] }
type Data = { teams: FullTeam[]; rules: { userId: number; allow: Perm[]; deny: Perm[]; person?: Person }[] }
function usePermissions() {
  const { send, ws } = useWs(), [data, set] = useState<Data | null>(null)
  const load = () => send<Data>('/permissions').then(set, (e) => toast(e.message, true))
  useEffect(() => { load() }, [ws.id])
  return { data, load }
}
/** Pick someone from the staff, or look up any member of the group by username. */
function FindPerson({ onPick, skip = [] }: { onPick: (p: Person) => void; skip?: number[] }) {
  const { send, ws } = useWs(), [people, set] = useState<Person[]>([]), [q, setQ] = useState('')
  useEffect(() => { send<Person[]>('/people').then(set, () => {}) }, [ws.id])
  const s = q.trim().toLowerCase().replace(/^@/, ''), found = s ? people.filter((p) => !skip.includes(p.id) && (p.username + ' ' + p.displayName).toLowerCase().includes(s)).slice(0, 6) : []
  return <div className="find"><form className="row" onSubmit={(e) => e.preventDefault()}><input type="search" aria-label={t('Roblox username')} placeholder={t('Search the staff or write any Roblox username')} value={q} onChange={(e) => setQ(e.target.value)} />
    <Button type="submit" disabled={!s} onClick={async () => { onPick(await send<Person>('/people/find', 'POST', { username: s })); setQ('') }}>{t('Look up in the group')}</Button></form>
    {found.length > 0 && <ul className="docs">{found.map((p) => <li key={p.id}><button type="button" onClick={() => { onPick(p); setQ('') }}><Who p={p} size={30} /></button></li>)}</ul>}</div>
}

export function Departments() {
  const { ws } = useWs(), { data, load } = usePermissions(), [edit, set] = useState<FullTeam | null>(null)
  return <><p className="muted">{t('A department gathers people of any rank, like Security or Human Resources. Whoever is in it gets its permissions on top of the ones from their rank.')}</p>
    {!data ? <Loading /> : data.teams.length ? <ul className="roles">{data.teams.map((g) => <li key={g.id}><i className="dot big" style={{ background: g.color }} /><div><b>{g.name}</b><small>{[...g.roles.map((r) => ws.roles.find((x) => x.id === r)?.name), g.people.length ? t('People: {n}', { n: g.people.length }) : ''].filter(Boolean).join(', ') || t('Nobody yet')}</small></div><span className="faces small">{g.people.slice(0, 5).map((p) => p.person && <Avatar key={p.id} p={p.person} size={28} />)}</span><Button small onClick={() => set(g)}><Pencil size={15} />{t('Edit')}</Button></li>)}</ul> : <Empty>{t('No departments yet.')}</Empty>}
    <Button onClick={() => set({ id: '', name: '', color: '#0D69AC', perms: ['access'], limits: {}, roles: [], people: [] })}><Plus size={17} />{t('New department')}</Button>
    {edit && <TeamForm start={edit} onClose={() => set(null)} done={async () => { await load(); set(null) }} />}</>
}
function TeamForm({ start, onClose, done }: { start: FullTeam; onClose: () => void; done: () => Promise<void> }) {
  const { ws, send, reload } = useWs(), [v, set] = useState(start)
  return <Dialog wide title={start.id ? start.name : t('New department')} onClose={onClose}>
    <Text label={t('Name')} value={v.name} maxLength={40} placeholder={t('Human Resources')} onChange={(name) => set({ ...v, name })} /><ColorField label={t('Color')} value={v.color} onChange={(color) => set({ ...v, color })} />
    <fieldset className="field"><legend>{t('Whole ranks')}</legend><div className="chips">{ws.roles.map((r) => <button type="button" key={r.id} aria-pressed={v.roles.includes(r.id)} onClick={() => set({ ...v, roles: v.roles.includes(r.id) ? v.roles.filter((x) => x !== r.id) : [...v.roles, r.id] })}>{r.name}</button>)}</div></fieldset>
    <fieldset className="field"><legend>{t('People')}</legend><FindPerson skip={v.people.map((p) => p.id)} onPick={(p) => { if (!v.people.some((x) => x.id === p.id)) set({ ...v, people: [...v.people, { id: p.id, person: p }] }) }} />
      {v.people.length > 0 && <ul className="log">{v.people.map((p) => <li key={p.id}><div>{p.person ? <Who p={p.person} size={30} /> : p.id}</div><button type="button" className="head-toggle" aria-pressed={!!p.head} onClick={() => set({ ...v, people: v.people.map((x) => (x.id === p.id ? { ...x, head: !x.head } : x)) })}><Crown size={14} aria-hidden />{t('Head')}</button><label className="until">{t('Until')}<input type="date" value={p.until ?? ''} onChange={(e) => set({ ...v, people: v.people.map((x) => (x.id === p.id ? { ...x, until: e.target.value || undefined } : x)) })} /></label><IconButton label={t('Remove')} onClick={() => set({ ...v, people: v.people.filter((x) => x.id !== p.id) })}><X size={16} /></IconButton></li>)}</ul>}
      <small>{t('The head adds and takes out people, gives them tasks, approves their time off, proposes them for a rank and marks their quotas.')} {t('Leave the date empty if it does not end. Whoever leaves the Roblox group loses access on their own.')}</small></fieldset>
    <h2 className="small-title">{t('What they can do')}</h2><PermList value={v.perms} onChange={(perms) => set({ ...v, perms })} limits={v.limits} setLimits={(limits) => set({ ...v, limits })} />
    <div className="row between">{start.id ? <Button kind="danger" onClick={async () => { if (!(await ask(t('Delete this department? Its people keep the permissions of their rank.')))) return; await send(`/teams/${start.id}`, 'DELETE'); await reload(); await done() }}>{t('Delete department')}</Button> : <span />}
      <Button kind="main" onClick={async () => { await send(start.id ? `/teams/${start.id}` : '/teams', start.id ? 'PUT' : 'POST', { ...v, people: v.people.map(({ id, until, head }) => ({ id, until, head })) }); await reload(); await done(); toast(t('Saved')) }}>{t('Save department')}</Button></div>
  </Dialog>
}

type Assigned = { id: string; name: string; color: string; perms: Perm[]; on: boolean; until: string; byRank: boolean; locked: boolean }
const adds = (perms: Perm[]) => {
  if (perms.includes('admin')) return t('It adds full control')
  const all = perms.filter((p) => p !== 'access').map(labelOf), some = all.slice(0, 3).join(', ')
  return all.length ? t('It adds: {list}', { list: all.length > 3 ? t('{list} and {n} more', { list: some, n: all.length - 3 }) : some }) : t('It adds no permissions')
}
/** Puts someone in departments, or takes them out, from their own page. */
export function AssignDepartments({ p, onClose }: { p: Person; onClose: () => void }) {
  const { ws, send, reload } = useWs(), [v, set] = useState<Assigned[] | null>(null), put = (id: string, x: Partial<Assigned>) => set(v!.map((d) => (d.id === id ? { ...d, ...x } : d)))
  useEffect(() => { send<Assigned[]>(`/access/${p.id}/departments`).then(set, (e) => { toast(e.message, true); onClose() }) }, [p.id])
  return <Dialog title={t('Departments of {name}', { name: p.displayName })} onClose={onClose}>{!v ? <Loading /> : !v.length ? <Empty action={<Link className="btn soft" href={`/c/${ws.id}/settings/departments`}>{t('Go to departments')}</Link>}>{t('There are no departments yet. Create the first one in Settings.')}</Empty> : <>
    <p className="muted">{t('Each one adds its permissions to the ones they already have.')}</p>
    <ul className="assign">{v.map((d) => <li key={d.id} className={d.on || d.byRank ? 'on' : ''}><label><input type="checkbox" checked={d.on || d.byRank} disabled={d.locked || d.byRank} onChange={(e) => put(d.id, { on: e.target.checked, until: '' })} /><i className="dot big" style={{ background: d.color }} /><span><b>{d.name}</b><small>{d.byRank ? t('They are in it because of their rank.') : d.locked ? t("It has permissions you can't give.") : adds(d.perms)}</small></span></label>
      {d.on && !d.byRank && <label className="until">{t('Until')}<input type="date" value={d.until} disabled={d.locked} onChange={(e) => put(d.id, { until: e.target.value })} /></label>}</li>)}</ul>
    <small className="muted">{t('Leave the date empty if it does not end. Whoever leaves the Roblox group loses access on their own.')}</small>
    <div className="row end"><Button kind="main" onClick={async () => { await send(`/access/${p.id}/departments`, 'PUT', { list: v.filter((d) => d.on).map(({ id, until }) => ({ id, until })) }); await reload(); refreshAll(); toast(t('Saved')); onClose() }}>{t('Save changes')}</Button></div></>}
  </Dialog>
}

type Access = { person: Person; role: string; teams: { name: string; color: string }[]; isOwner: boolean; perms: Perm[]; sources: Partial<Record<Perm, { kind: string; name: string }[]>>; allow: Perm[]; deny: Perm[]; editable: boolean }
function People() {
  const { data, load } = usePermissions(), [open, set] = useState<number | null>(null)
  return <><p className="muted">{t('Look someone up to see what they can do and why. You can also give or take a permission just for them.')}</p><FindPerson onPick={(p) => set(p.id)} />
    {data && data.rules.length > 0 && <section><h2 className="small-title">{t('People with exceptions')}</h2><ul className="roles">{data.rules.map((r) => <li key={r.userId}><div>{r.person && <Who p={r.person} />}</div>{r.deny.includes('access') ? <span className="tag denied">{t('Blocked')}</span> : <small>{[r.allow.length && t('{n} added', { n: r.allow.length }), r.deny.length && t('{n} taken away', { n: r.deny.length })].filter(Boolean).join(', ')}</small>}<Button small onClick={() => set(r.userId)}>{t('Review')}</Button></li>)}</ul></section>}
    {open && <PersonAccess id={open} onClose={() => { set(null); load() }} />}</>
}
function PersonAccess({ id, onClose }: { id: number; onClose: () => void }) {
  const { send, reload } = useWs(), g = useGrant(), [a, set] = useState<Access | null>(null), [allow, setAllow] = useState<Perm[]>([]), [deny, setDeny] = useState<Perm[]>([])
  useEffect(() => { send<Access>(`/access/${id}`).then((x) => { set(x); setAllow(x.allow); setDeny(x.deny) }, (e) => { toast(e.message, true); onClose() }) }, [id])
  if (!a) return null
  const dirty = !same(allow, a.allow) || !same(deny, a.deny), blocked = deny.includes('access')
  const from = (p: Perm) => { const s = (a.sources[p] ?? []).filter((x) => x.kind !== 'person'); return s.length ? s.map((x) => (x.kind === 'owner' ? t('Owner') : x.kind === 'team' ? t('Department {name}', { name: x.name }) : t('Rank {name}', { name: x.name }))).join(', ') : t('Not from any rank or department') }
  const put = (p: Perm, v: string) => { setAllow(v === 'yes' ? [...allow.filter((x) => x !== p), p] : allow.filter((x) => x !== p)); setDeny(v === 'no' ? [...deny.filter((x) => x !== p), p] : deny.filter((x) => x !== p)) }
  return <Dialog wide title={a.person.displayName} onClose={onClose}>
    <div className="row between wrap"><Who p={a.person} size={48} sub={`@${a.person.username}, ${a.isOwner ? t('Owner') : a.role}`} /><span className="row wrap">{a.teams.map((x) => <span key={x.name} className="tag team"><i className="dot" style={{ background: x.color }} />{x.name}</span>)}</span>
      {a.editable && <Button small kind={blocked ? 'soft' : 'danger'} onClick={() => put('access', blocked ? '' : 'no')}><Ban size={15} />{blocked ? t('Unblock') : t('Block access')}</Button>}</div>
    {!a.editable && <p className="muted">{a.isOwner ? t('The owner can always do everything.') : t('You can only change people below you.')}</p>}
    {blocked ? <p>{t('They can not enter, whatever their rank or departments say.')}</p> : <div className="scroll"><table className="access"><tbody>{PERMS.filter((p) => p.key !== 'access').map((p) => { const own = deny.includes(p.key) ? 'no' : allow.includes(p.key) ? 'yes' : '', base = (a.sources[p.key] ?? []).some((x) => x.kind !== 'person'), on = own === 'yes' || (own === '' && base)
      return <tr key={p.key}><td>{on ? <Check size={17} className="good" aria-label={t('Yes')} /> : <Minus size={17} className="muted" aria-label={t('No')} />}</td><td>{labelOf(p.key)}<small>{from(p.key)}</small></td><td>{a.editable && g.may(p.key) && <select aria-label={labelOf(p.key)} value={own} onChange={(e) => put(p.key, e.target.value)}><option value="">{t('Same as their rank')}</option><option value="yes">{t('Always')}</option><option value="no">{t('Never')}</option></select>}</td></tr> })}</tbody></table></div>}
    {a.editable && <div className="row end"><Button kind="main" disabled={!dirty} onClick={async () => { await send(`/access/${id}`, 'PUT', { allow, deny }); await reload(); toast(t('Saved')); onClose() }}>{t('Save changes')}</Button></div>}
  </Dialog>
}

// ---------- See it as someone else ----------
function Preview() {
  const { ws, can, reload, send } = useWs(), [v, set] = useState(''), [people, setPeople] = useState<Person[]>([])
  useEffect(() => { send<Person[]>('/people').then(setPeople, () => {}) }, [ws.id])
  if (!can('admin') || ws.me.viewing) return null
  return <section className="box"><h2 className="small-title">{t('Check the result')}</h2><p>{t('Open the dashboard exactly as another rank, department or person sees it. Nothing can be changed while you look.')}</p><div className="row wrap"><select aria-label={t('See as')} value={v} onChange={(e) => set(e.target.value)} style={{ width: 'auto', flex: '1 1 220px' }}><option value="">{t('Choose who')}</option>
    <optgroup label={t('Ranks')}>{ws.roles.filter((r) => r.perms.length).map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</optgroup>{ws.teams.length > 0 && <optgroup label={t('Departments')}>{ws.teams.map((r) => <option key={r.id} value={'g:' + r.id}>{r.name}</option>)}</optgroup>}<optgroup label={t('People')}>{people.map((p) => <option key={p.id} value={'u:' + p.id}>{p.displayName}</option>)}</optgroup></select>
    <Button disabled={!v} onClick={async () => { setViewAs(v); try { await reload(); location.assign(`/c/${ws.id}`) } catch (e) { setViewAs(''); throw e } }}><Eye size={17} />{t('See as')}</Button></div></section>
}
