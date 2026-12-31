// "When this happens, do that."
import { useEffect, useState } from 'react'
import { ArrowDown, History, Pencil, Plus, Trash2, TriangleAlert, X, Zap } from 'lucide-react'
import type { Action, Automation, AutomationRun, Trigger } from '../../shared/automations.ts'
import type { Person } from '../../shared/types.ts'
import { refreshTopic, useData, useWs } from './api.ts'
import { Load, WhoLink } from './blocks/kit.tsx'
import { ago, t, tServer } from './i18n.ts'
import { ask, Button, Dialog, Empty, IconButton, Long, RolePicker, Select, Text, Toggle, toast } from './ui.tsx'

type Named = { id: string; name: string }
type Options = { quotas: Named[]; courses: Named[]; forms: Named[]; departments: Named[] }
type Draft = { id?: string; name: string; trigger: Trigger; roles: string[]; actions: Action[] }
const WHEN = (): [Trigger['kind'], string][] => [['quota', t('They miss a quota')], ['inactive', t('They stop playing')], ['absent', t('They don’t come to sessions they had a spot in')], ['points', t('They reach a number of sanction points')], ['course', t('They pass a course')], ['form', t('Their form is accepted')], ['ready', t('They meet everything for a rank')], ['rank', t('Their rank changes')], ['joined', t('They join the team')]]
const DO = (): [Action['kind'], string][] => [['message', t('Send them a notification')], ['tell', t('Notify whoever leads them')], ['sanction', t('Give them a sanction')], ['propose', t('Propose them for a rank')], ['task', t('Give them a task')], ['department', t('Put them in a department')], ['note', t('Write a note in their history')], ['post', t('Post on the wall')]]
const blank = (kind: Action['kind'], id = ''): Action => ({ kind, id, text: '', days: 0, roles: [] })
const called = (l: Named[] | undefined, id: string, any: string) => (id ? l?.find((x) => x.id === id)?.name ?? t('something that no longer exists') : any)

function useSay() {
  const { ws } = useWs(), o = useData<Options>('/automations/options').data
  const when = ({ kind, n, id }: Trigger): string => ({
    quota: () => (n === 1 ? t('misses {quota}', { quota: called(o?.quotas, id, t('any quota')) }) : t('misses {quota} {n} times in a row', { quota: called(o?.quotas, id, t('any quota')), n })),
    inactive: () => (n === 1 ? t('spends a day without playing') : t('spends {n} days without playing', { n })), absent: () => (n === 1 ? t('doesn’t come to a session') : t('doesn’t come to {n} sessions in 30 days', { n })), points: () => t('reaches {n} sanction points', { n }),
    course: () => t('passes {name}', { name: called(o?.courses, id, t('any course')) }), form: () => t('has {name} accepted', { name: called(o?.forms, id, t('any form')) }),
    ready: () => t('meets everything for {name}', { name: called(ws.roles, id, t('their next rank')) }), rank: () => (id ? t('becomes {name}', { name: called(ws.roles, id, '') }) : t('changes rank')), joined: () => t('joins the team'),
  })[kind]()
  const what = (a: Action): string => ({
    message: () => t('send them “{text}”', { text: a.text }), tell: () => (a.roles.length ? t('tell the people you chose “{text}”', { text: a.text }) : t('tell whoever leads them “{text}”', { text: a.text })), sanction: () => t('give them {name}', { name: called(ws.discipline.types, a.id, '') }),
    propose: () => t('propose them for {name}', { name: called(ws.roles, a.id, t('their next rank')) }), task: () => t('give them the task “{text}”', { text: a.text }), department: () => t('put them in {name}', { name: called(o?.departments, a.id, '') }), note: () => t('write in their history “{text}”', { text: a.text }), post: () => t('post “{text}”', { text: a.text }),
  })[a.kind]()
  return { o, when, what }
}
export function Automations() {
  const { ws, send } = useWs(), data = useData<Automation[]>('/automations'), { o, when, what } = useSay(), [edit, set] = useState<Draft | null>(null), [runs, setRuns] = useState<Automation | null>(null), first = ws.discipline.types[0]
  const again = () => refreshTopic('automations'), flip = async (a: Automation) => { try { await send(`/automations/${a.id}`, 'PATCH', { on: !a.on }); again() } catch (e) { toast((e as Error).message, true) } }
  const ideas: Draft[] = [
    ...(first ? [{ name: t('Two missed quotas'), trigger: { kind: 'quota', n: 2, id: '' } as Trigger, roles: [], actions: [{ ...blank('sanction', first.id), text: t('Has missed the quota {n} times in a row.') }] }] : []),
    { name: t('Ready to go up'), trigger: { kind: 'ready', n: 0, id: '' }, roles: [], actions: [{ ...blank('propose'), text: t('Meets everything for the rank.') }] },
    { name: t('Two weeks without playing'), trigger: { kind: 'inactive', n: 14, id: '' }, roles: [], actions: [{ ...blank('message'), text: t('We miss you, {name}! If you need some time off, ask for it here.') }, { ...blank('tell'), text: t('{name} has not played for {n} days.') }] },
    { name: t('Welcome'), trigger: { kind: 'joined', n: 0, id: '' }, roles: [], actions: [{ ...blank('message'), text: t('Welcome to the team, {name}! Start with the documents and the training.') }] },
  ]
  return <><p>{t('Write a rule once and it works on its own. It checks every few minutes and does each thing only once per person.')}</p>
    <Load from={data}>{(list) => <>{list.length > 0 && <ul className="rules">{list.map((a) => <li key={a.id} className={a.on ? 'box' : 'box off'}><div className="row between"><h3>{a.name}</h3><Toggle label={a.on ? t('On') : t('Off')} value={a.on} onChange={() => flip(a)} /></div>
        <p className="rule-text">{t('When someone {what}', { what: when(a.trigger) })}{a.actions.map((x, i) => <span key={i}><ArrowDown size={15} aria-hidden />{what(x)}</span>)}</p>
        {a.paused && <p className="rule-alert"><TriangleAlert size={17} aria-hidden />{t('It stopped by itself because it was going to apply to {n} people at once. Check that everything is right and turn it on again. Whoever meets it now will be left out.', { n: a.paused })}</p>}
        {!a.owner && <p className="rule-alert"><TriangleAlert size={17} aria-hidden />{t('Whoever wrote it is no longer here.')}</p>}
        <div className="row between wrap"><small className="muted">{a.runs ? (a.runs === 1 ? t('It has worked once, {when}', { when: ago(a.lastAt!) }) : t('It has worked {n} times, the last one {when}', { n: a.runs, when: ago(a.lastAt!) })) : t('It has not had to do anything yet')}{a.owner && `. ${t('It acts as {name}', { name: a.owner.displayName })}`}</small>
          <span className="row tight">{a.runs > 0 && <Button small kind="quiet" onClick={() => setRuns(a)}>{a.failing ? <TriangleAlert size={16} /> : <History size={16} />}{t('What it did')}</Button>}<IconButton label={t('Edit “{name}”', { name: a.name })} onClick={() => set({ id: a.id, name: a.name, trigger: a.trigger, roles: a.roles, actions: a.actions })}><Pencil size={17} /></IconButton><IconButton label={t('Delete “{name}”', { name: a.name })} onClick={async () => { if (!(await ask(t('Delete this automation?')))) return; await send(`/automations/${a.id}`, 'DELETE'); again() }}><Trash2 size={17} /></IconButton></span></div></li>)}</ul>}
      <div><Button kind={list.length ? 'soft' : 'main'} onClick={() => set({ name: '', trigger: { kind: 'quota', n: 2, id: '' }, roles: [], actions: [blank('message')] })}><Plus size={17} />{t('New automation')}</Button></div>
      {ideas.some((x) => !list.some((a) => a.trigger.kind === x.trigger.kind)) && <section><h2 className="idea-title">{t('Ideas to start')}</h2><div className="rule-ideas">{ideas.filter((x) => !list.some((a) => a.trigger.kind === x.trigger.kind)).map((x) => <button type="button" key={x.name} onClick={() => set(x)}><Zap size={18} aria-hidden /><b>{x.name}</b><small>{t('When someone {what}', { what: when(x.trigger) })}: {x.actions.map((y) => DO().find(([k]) => k === y.kind)![1].toLowerCase()).join(', ')}</small></button>)}</div></section>}</>}</Load>
    {edit && <Editor start={edit} o={o} onClose={() => { set(null); again() }} />}{runs && <Runs a={runs} onClose={() => setRuns(null)} />}</>
}
function Runs({ a, onClose }: { a: Automation; onClose: () => void }) {
  const data = useData<AutomationRun[]>(`/automations/${a.id}/runs`)
  return <Dialog title={a.name} onClose={onClose}><Load from={data}>{(list) => <ul className="rule-runs">{list.map((r, i) => <li key={i}><WhoLink p={r.person} size={32} sub={ago(r.at)} />{r.state === 'ok' ? <span className="tag approved">{t('Done')}</span> : <span className="tag denied">{t('Something failed')}</span>}{r.detail && <p>{r.detail.split('\n').map(tServer).join(' ')}</p>}</li>)}</ul>}</Load></Dialog>
}
function Editor({ start, o, onClose }: { start: Draft; o?: Options; onClose: () => void }) {
  const { ws, send } = useWs(), [v, set] = useState(start), [now, setNow] = useState(false), [hits, setHits] = useState<Person[] | null>(null), x = v.trigger, key = JSON.stringify([x, v.roles])
  useEffect(() => { let live = true; const wait = setTimeout(() => send<{ people: Person[] }>('/automations/preview', 'POST', { trigger: x, roles: v.roles }).then((r) => live && setHits(r.people), () => live && setHits(null)), 300); return () => { live = false; clearTimeout(wait) } }, [key])
  const trigger = (y: Partial<Trigger>) => set({ ...v, trigger: { ...x, ...y } }), change = (i: number, y: Partial<Action>) => set({ ...v, actions: v.actions.map((a, k) => (k === i ? { ...a, ...y } : a)) }), pick = (l: Named[] | undefined): [string, string][] => (l ?? []).map((y) => [y.id, y.name]), ranks = [...ws.roles].filter((r) => r.rank > 0 && r.rank < 255).sort((a, b) => b.rank - a.rank)
  const number = (label: string, max: number) => <Text label={label} type="number" min={1} max={max} value={x.n || ''} onChange={(n) => trigger({ n: Math.min(max, Math.max(0, Math.round(+n))) })} />
  const says = (a: Action) => ['message', 'tell', 'post', 'note'].includes(a.kind), bad = !v.name.trim() || (['quota', 'inactive', 'absent', 'points'].includes(x.kind) && !x.n) || !v.actions.length || v.actions.some((a) => ((says(a) || a.kind === 'task') && !a.text.trim()) || (['sanction', 'department'].includes(a.kind) && !a.id))
  return <Dialog wide title={start.id ? t('Edit automation') : t('New automation')} onClose={onClose}>
    <Text label={t('Name')} value={v.name} maxLength={80} placeholder={t('For example: two missed quotas')} onChange={(name) => set({ ...v, name })} />
    <section className="rule-step"><h3>{t('When')}</h3><Select label={t('What happens')} value={x.kind} onChange={(k) => trigger({ kind: k as Trigger['kind'], id: '', n: { quota: 2, inactive: 14, absent: 2, points: ws.discipline.limit || 3 }[k] ?? 0 })} options={WHEN()} />
      {x.kind === 'quota' && <div className="two"><Select label={t('Quota')} value={x.id} onChange={(id) => trigger({ id })} options={[['', t('Any quota')], ...pick(o?.quotas)]} />{number(t('Times in a row'), 12)}</div>}
      {x.kind === 'quota' && <small className="muted">{t('Only finished weeks and months count. Whoever had time off is left out.')}</small>}
      {x.kind === 'inactive' && <>{number(t('Days without playing'), 365)}<small className="muted">{t('Time off does not count. If nobody at all has played, it waits, because the game script may have stopped.')}</small></>}
      {x.kind === 'absent' && <>{number(t('Sessions missed in 30 days'), 30)}<small className="muted">{t('Whoever had time off that day is not counted.')}</small></>}
      {x.kind === 'points' && number(t('Points'), 1000)}{x.kind === 'course' && <Select label={t('Course')} value={x.id} onChange={(id) => trigger({ id })} options={[['', t('Any course')], ...pick(o?.courses)]} />}{x.kind === 'form' && <Select label={t('Form')} value={x.id} onChange={(id) => trigger({ id })} options={[['', t('Any form')], ...pick(o?.forms)]} />}
      {(x.kind === 'ready' || x.kind === 'rank') && <Select label={t('Rank')} hint={x.kind === 'ready' ? t('What each rank asks for is set in Promotions.') : undefined} value={x.id} onChange={(id) => trigger({ id })} options={[['', x.kind === 'ready' ? t('Their next one') : t('Any rank')], ...pick(ranks)]} />}
      <RolePicker label={t('Who it applies to')} roles={ws.roles} value={v.roles} onChange={(roles) => set({ ...v, roles })} /></section>
    <section className="rule-step"><h3>{t('Then')}</h3>{v.actions.map((a, i) => <div className="box" key={i}><div className="row between rule-pick"><Select label={t('What to do')} value={a.kind} onChange={(k) => change(i, blank(k as Action['kind'], k === 'sanction' ? ws.discipline.types[0]?.id : ''))} options={DO()} />{v.actions.length > 1 && <IconButton label={t('Remove')} onClick={() => set({ ...v, actions: v.actions.filter((_, k) => k !== i) })}><X size={18} /></IconButton>}</div>
        {a.kind === 'sanction' && <Select label={t('Type')} value={a.id} onChange={(id) => change(i, { id })} options={pick(ws.discipline.types)} />}{a.kind === 'propose' && <Select label={t('Rank')} hint={t('It only proposes. Someone still has to approve it.')} value={a.id} onChange={(id) => change(i, { id })} options={[['', t('Their next one')], ...pick(ranks)]} />}
        {a.kind === 'department' && <div className="two"><Select label={t('Department')} value={a.id} onChange={(id) => change(i, { id })} options={[['', t('Choose')], ...pick(o?.departments)]} /><Text label={t('Days inside (0 is forever)')} type="number" min={0} max={365} value={a.days} onChange={(n) => change(i, { days: Math.max(0, Math.round(+n)) })} /></div>}
        {a.kind === 'task' && <div className="two"><Text label={t('Task')} maxLength={140} value={a.text} onChange={(text) => change(i, { text })} /><Text label={t('Days to do it (0 is no date)')} type="number" min={0} max={365} value={a.days} onChange={(n) => change(i, { days: Math.max(0, Math.round(+n)) })} /></div>}
        {a.kind === 'tell' && <RolePicker label={t('Who to notify')} none={t('Whoever leads them')} roles={ws.roles} value={a.roles} onChange={(roles) => change(i, { roles })} />}
        {says(a) && <Long label={t('Text')} hint={t('You can use {name}, {user}, {rank} and {n}.')} rows={2} value={a.text} onChange={(text) => change(i, { text })} />}{(a.kind === 'sanction' || a.kind === 'propose') && <Long label={t('Reason')} hint={t('You can use {name}, {user}, {rank} and {n}.')} rows={2} value={a.text} onChange={(text) => change(i, { text })} />}</div>)}
      {v.actions.length < 5 && <div><Button small kind="quiet" onClick={() => set({ ...v, actions: [...v.actions, blank('message')] })}><Plus size={16} />{t('Do something else too')}</Button></div>}</section>
    {hits && <section className="rule-step rule-now"><b>{hits.length === 0 ? t('Right now it applies to nobody.') : hits.length === 1 ? t('Right now it applies to 1 person.') : t('Right now it applies to {n} people.', { n: hits.length })}</b>
      {hits.length > 0 && <><p>{hits.slice(0, 6).map((p) => p.displayName).join(', ')}{hits.length > 6 && '…'}</p><Toggle label={t('Do it for them too')} value={now} onChange={setNow} /><small className="muted">{now ? t('It will be done as soon as you save.') : t('They are left out. It only works with what happens from now on.')}</small></>}</section>}
    <p className="muted">{t('It acts in your name and with your permissions. If you lose one, it stops being able to do that.')}</p>
    <div className="row end"><Button onClick={onClose}>{t('Cancel')}</Button><Button kind="main" disabled={bad || !!ws.me.viewing} onClick={async () => { await send(start.id ? `/automations/${start.id}` : '/automations', start.id ? 'PUT' : 'POST', { ...v, now }); toast(start.id ? t('Saved') : t('It is working')); onClose() }}>{t('Save')}</Button></div></Dialog>
}
