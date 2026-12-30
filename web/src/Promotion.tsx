// What someone needs to go up: the list with what they meet, who is ready, and where each company decides it.
import { useEffect, useState } from 'react'
import { ArrowUp, Check, Circle, Plus, Trash2, TrendingUp } from 'lucide-react'
import { Link } from 'wouter'
import { asksNothing, emptyRequirement, type Check as Item, type Next, type Promotion, type Requirement } from '../../shared/promotion.ts'
import { refreshAll, useData, useWs } from './api.ts'
import { Load, Panel, WhoLink, type BlockProps } from './blocks/kit.tsx'
import { ProposalForm } from './Discipline.tsx'
import { duration, fullDate, number, t } from './i18n.ts'
import type { Found } from './Outside.tsx'
import { samples } from './sample.ts'
import { Button, Dialog, Empty, IconButton, Select, Text, Toggle, toast } from './ui.tsx'

const NAMES = (): Record<Item['key'], string> => ({ minutes: t('Time played'), days: t('Time in the rank'), hosted: t('Sessions hosted'), attended: t('Sessions attended'), quotas: t('Quotas met in a row'), clean: t('No active sanctions'), form: t('Form'), courses: t('Courses passed') })
const days = (n: number) => (n === 1 ? t('1 day') : t('{n} days', { n: number(n) }))
const amount = (k: Item['key'], n: number) => (k === 'minutes' ? duration(n) : k === 'days' ? days(n) : number(n))
const name = (x: Item) => (x.key === 'form' ? t('“{name}” accepted', { name: x.name ?? '' }) : NAMES()[x.key])

/** Every requirement, with a tick on the ones that are met. */
export function Checks({ list }: { list: Item[] }) {
  return <ul className="needs">{list.map((x) => <li key={x.key} className={x.met ? 'met' : ''}>{x.met ? <Check size={16} aria-label={t('Met')} /> : <Circle size={16} aria-label={t('Not met yet')} />}<span>{name(x)}{x.key === 'courses' && x.name && <small className="left">{t('Missing: {list}', { list: x.name })}</small>}</span>
    {x.key !== 'clean' && x.key !== 'form' && <small>{x.met ? amount(x.key, x.target) : t('{done} of {target}', { done: amount(x.key, x.value), target: amount(x.key, x.target) })}</small>}</li>)}</ul>
}
const met = (n: Pick<Next, 'checks'>) => n.checks.filter((x) => x.met).length

/** While proposing someone: what the chosen rank asks for. */
export function RankNeeds({ id, roleId, onStop }: { id: number; roleId: string; onStop: (stop: boolean) => void }) {
  const { ws } = useWs(), data = useData<{ list: Next[] }>(roleId && ws.promotion[roleId] ? `/staff/${id}/next?to=${roleId}` : null), n = roleId && ws.promotion[roleId] ? data.data?.list[0] : undefined, stop = !!n && n.strict && !n.ready && !ws.me.isOwner
  useEffect(() => onStop(stop), [stop])
  return n ? <div className="needs-box"><b>{n.ready ? t('Meets everything for {rank}', { rank: n.role }) : t('Meets {a} of {b} requirements', { a: met(n), b: n.checks.length })}</b><Checks list={n.checks} />{!n.ready && <small className={stop ? 'error' : 'muted'}>{stop ? t('This rank can only be proposed when everything is met.') : t('You can propose it anyway. Whoever decides sees this too.')}</small>}</div> : null
}

/** On the page of a person: what is left for their next rank. */
export function NextCards({ id, self, name: who, list, canSet }: { id: number; self: boolean; name: string; list: Next[]; canSet: boolean }) {
  const { ws, send } = useWs(), [open, set] = useState(false), [day, setDay] = useState('')
  return <>{list.map((n, i) => <section className="person-card" key={n.roleId}><header><h2>{t('Next rank: {rank}', { rank: n.role })}</h2><span className={`tag ${n.ready ? 'approved' : ''}`}>{n.ready ? t('Ready') : t('{a} of {b}', { a: met(n), b: n.checks.length })}</span></header>
    <Checks list={n.checks} />
    {n.ready && self && <p className="muted needs-note">{t('You meet everything. Now it is up to whoever decides.')}</p>}
    {i === list.length - 1 && <p className="muted needs-note"><span>{n.known ? t('In this rank since {date}. Everything counts from then.', { date: fullDate(new Date(n.since).toLocaleDateString('sv')) }) : t('We only know about this rank since {date}. Everything counts from then.', { date: fullDate(new Date(n.since).toLocaleDateString('sv')) })}</span>
      {canSet && !ws.me.viewing && <button type="button" className="link" onClick={() => { setDay(new Date(n.since).toLocaleDateString('sv')); set(true) }}>{t('Correct the date')}</button>}</p>}</section>)}
    {open && <Dialog title={t('Since when do they have this rank?')} onClose={() => set(false)}><Text label={t('Date')} type="date" value={day} onChange={setDay} /><p className="muted">{t('The time played and the sessions of {name} count from that day.', { name: who })}</p><div className="row end"><Button onClick={() => set(false)}>{t('Cancel')}</Button><Button kind="main" disabled={!day} onClick={async () => { await send(`/staff/${id}/rank-since`, 'PUT', { date: day }); refreshAll(); toast(t('Saved')); set(false) }}>{t('Save')}</Button></div></Dialog>}</>
}

export type Ready = { person: Found; next: Next[]; asked: string }
export function ReadyBlock({ block }: BlockProps) {
  const { ws, can } = useWs(), data = useData<Ready[]>('/ready', samples.ready()), close = block.props.close !== false, [form, set] = useState<{ p: Found; to: string } | null>(null), rules = Object.keys(ws.promotion).length > 0
  const row = (x: Ready, n: Next) => <li className="case" key={x.person.id + n.roleId}><div className="row between wrap"><WhoLink p={x.person} sub={`${x.person.role} → ${n.role}`} />
    {x.asked === n.roleId ? <span className="tag pending">{t('Already proposed')}</span> : x.person.canPropose && !ws.me.viewing && (n.ready || !n.strict || ws.me.isOwner) ? <Button small kind={n.ready ? undefined : 'quiet'} onClick={() => set({ p: x.person, to: n.roleId })}><TrendingUp size={16} />{t('Propose')}</Button> : null}</div>{!n.ready && <Checks list={n.checks.filter((y) => !y.met)} />}</li>
  return <Panel block={block} title={t('Ready to go up')}>{form && <ProposalForm p={form.p} to={form.to} onClose={() => set(null)} />}<Load from={data}>{(d) => {
    const all = d.flatMap((x) => x.next.map((n) => ({ x, n }))), yes = all.filter((y) => y.n.ready), near = all.filter((y) => !y.n.ready && met(y.n) * 2 >= y.n.checks.length).slice(0, 8)
    if (!d.length && !rules) return <Empty action={can('permissions') ? <Link className="btn soft" href={`/c/${ws.id}/settings/promotions`}>{t('Set the requirements')}</Link> : undefined}>{t('No rank has requirements yet.')}</Empty>
    return <>{yes.length ? <ul className="cases">{yes.map((y) => row(y.x, y.n))}</ul> : <Empty>{t('Nobody meets everything right now.')}</Empty>}{close && near.length > 0 && <><h3 className="near-title">{t('Almost there')}</h3><ul className="cases">{near.map((y) => row(y.x, y.n))}</ul></>}</> }}</Load></Panel>
}

export function PromotionSettings({ Save }: { Save: (p: { dirty: boolean; onSave: () => Promise<unknown>; onReset: () => void }) => React.ReactNode }) {
  const { ws, send, reload } = useWs(), saved = JSON.stringify(ws.promotion), [v, set] = useState<Promotion>(ws.promotion), forms = useData<{ id: string; name: string }[]>('/forms'), courses = useData<{ id: string; name: string }[]>('/courses/names').data ?? []
  useEffect(() => set(ws.promotion), [saved])
  // From the highest to the lowest. Nobody goes up to the lowest one or to owner.
  const roles = ws.roles.filter((r) => r.rank > 0).sort((a, b) => b.rank - a.rank), change = (id: string, x: Partial<Requirement>) => set({ ...v, [id]: { ...v[id], ...x } }), n = (x: string | number) => Math.max(0, Math.round(+x || 0))
  return <><p>{t('Decide what someone needs before going up to each rank. It shows in the proposals, in the list of who is ready and on the page of each person.')}</p>
    {roles.filter((r) => r.rank < 255 && roles.some((x) => x.rank < r.rank)).map((r) => { const q = v[r.id], under = roles.filter((x) => x.rank < r.rank)
      if (!q) return <section className="box needs-off" key={r.id}><div className="row between wrap"><div><h3>{r.name}</h3><small className="muted">{t('Asks for nothing')}</small></div><Button small onClick={() => set({ ...v, [r.id]: emptyRequirement([under[0].id]) })}><Plus size={16} />{t('Add requirements')}</Button></div></section>
      return <section className="box" key={r.id}><div className="row between"><h3 className="row tight"><ArrowUp size={18} aria-hidden />{t('To go up to {rank}', { rank: r.name })}</h3><IconButton label={t('Remove the requirements of {rank}', { rank: r.name })} onClick={() => { const { [r.id]: _, ...rest } = v; set(rest) }}><Trash2 size={17} /></IconButton></div>
        <fieldset className="field"><legend>{t('Coming from')}</legend><div className="chips">{under.map((x) => <button type="button" key={x.id} aria-pressed={q.from.includes(x.id)} onClick={() => change(r.id, { from: q.from.includes(x.id) ? q.from.filter((y) => y !== x.id) : [...q.from, x.id] })}>{x.name}</button>)}</div>{!q.from.length && <small className="error">{t('Choose at least one.')}</small>}</fieldset>
        <div className="three"><Text label={t('Hours played')} type="number" min={0} max={10000} step="0.5" value={q.minutes / 60} onChange={(x) => change(r.id, { minutes: Math.round(Math.max(0, +x || 0) * 60) })} /><Text label={t('Days in the rank')} type="number" min={0} max={3650} value={q.days} onChange={(x) => change(r.id, { days: n(x) })} /><Text label={t('Quotas in a row')} type="number" min={0} max={12} value={q.quotas} onChange={(x) => change(r.id, { quotas: n(x) })} />
          <Text label={t('Sessions hosted')} type="number" min={0} max={1000} value={q.hosted} onChange={(x) => change(r.id, { hosted: n(x) })} /><Text label={t('Sessions attended')} type="number" min={0} max={1000} value={q.attended} onChange={(x) => change(r.id, { attended: n(x) })} /></div>
        <small className="muted">{t('With 0 it is not asked. Quotas in a row are finished weeks or months with everything met, and time off does not count against anyone.')}</small>
        {(!!forms.data?.length || q.form) && <Select label={t('Form that has to be accepted')} value={q.form} onChange={(form) => change(r.id, { form })} options={[['', t('None')], ...(forms.data ?? []).map((f): [string, string] => [f.id, f.name])]} />}
        {courses.length > 0 && <fieldset className="field"><legend>{t('Courses they need')}</legend><div className="chips">{courses.map((x) => { const on = !!q.courses?.includes(x.id); return <button type="button" key={x.id} aria-pressed={on} onClick={() => change(r.id, { courses: on ? q.courses!.filter((y) => y !== x.id) : [...(q.courses ?? []), x.id] })}>{x.name}</button> })}</div></fieldset>}
        <Toggle label={t('No active sanctions')} value={q.clean} onChange={(clean) => change(r.id, { clean })} />
        <Toggle label={t('Nobody can propose them until everything is met')} value={q.strict} onChange={(strict) => change(r.id, { strict })} />{asksNothing(q) && <small className="error">{t('This rank still asks for nothing, so it will not be saved.')}</small>}</section> })}
    <Save dirty={JSON.stringify(v) !== saved} onReset={() => set(ws.promotion)} onSave={async () => { await send('/promotion', 'PUT', { promotion: v }); await reload() }} /></>
}
