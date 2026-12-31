// Things to do: a list or a board, for each person or for a whole department.
import { useState } from 'react'
import { CalendarClock, Check, Flag, Hand, ListChecks, Pencil, Plus, Trash2, X } from 'lucide-react'
import type { Task, TaskStatus } from '../../shared/tasks.ts'
import type { Person } from '../../shared/types.ts'
import { refreshAll, useData, useWs } from './api.ts'
import { Load, Panel, Who, type BlockProps } from './blocks/kit.tsx'
import { ago, isoDate, t } from './i18n.ts'
import { samples } from './sample.ts'
import { ask, Avatar, Button, Dialog, Empty, IconButton, Long, Segments, Select, Text, toast } from './ui.tsx'

const COLUMNS = (): [TaskStatus, string][] => [['todo', t('To do')], ['doing', t('In progress')], ['done', t('Done')]]
const today = () => new Date().toLocaleDateString('sv')
const PRIORITY = () => [t('Normal'), t('Important'), t('Urgent')]
const late = (x: Task) => !!x.due && x.status !== 'done' && x.due < today()

const useMove = () => { const { send } = useWs(); return (id: string, v: object) => send(`/tasks/${id}`, 'PATCH', v).then(refreshAll, (e) => toast(e.message, true)) }
function Marks({ x }: { x: Task }) {
  const n = x.steps.filter((s) => s.done).length
  return <span className="task-marks">{x.priority > 0 && x.status !== 'done' && <span className={`tag ${x.priority === 2 ? 'denied' : 'pending'}`}><Flag size={12} aria-hidden /> {PRIORITY()[x.priority]}</span>}
    {x.due && <span className={late(x) ? 'bad' : ''}><CalendarClock size={14} aria-hidden />{x.due === today() ? t('Today') : isoDate(x.due)}{late(x) && <span className="sr">{t('Late')}</span>}</span>}
    {x.steps.length > 0 && <span><ListChecks size={14} aria-hidden />{n}/{x.steps.length}</span>}
    {x.team && <span className="tag team"><i className="dot" style={{ background: x.team.color }} />{x.team.name}</span>}</span>
}
const Faces = ({ people }: { people: Person[] }) => <span className="faces small" title={people.map((p) => p.displayName).join(', ')}>{people.slice(0, 4).map((p) => <Avatar key={p.id} p={p} size={26} />)}{people.length > 4 && <small className="muted">+{people.length - 4}</small>}<span className="sr">{people.map((p) => p.displayName).join(', ')}</span></span>

export function TasksBlock({ block }: BlockProps) {
  const { ws } = useWs(), data = useData<Task[]>('/tasks', samples.tasks()), move = useMove(), board = block.props.view === 'board'
  const [who, setWho] = useState<'mine' | 'all'>(block.props.scope === 'all' ? 'all' : 'mine'), [open, set] = useState(''), [write, setWrite] = useState(false), [old, setOld] = useState(false), [over, setOver] = useState('')
  const tick = (x: Task) => <button type="button" className={`task-tick ${x.status === 'done' ? 'on' : ''}`} disabled={!x.canMove || !!ws.me.viewing} aria-label={x.status === 'done' ? t('Open “{name}” again', { name: x.title }) : t('Finish “{name}”', { name: x.title })} onClick={() => move(x.id, { status: x.status === 'done' ? 'todo' : 'done' })}><Check size={15} /></button>
  return <Panel block={block} title={t('Tasks')} action={!ws.me.viewing && <Button small kind="quiet" onClick={() => setWrite(true)}><Plus size={16} />{t('New task')}</Button>}><Load from={data}>{(d) => {
    const forMe = (x: Task) => x.mine || x.canTake, others = d.some((x) => !forMe(x)), rows = who === 'mine' ? d.filter(forMe) : d, left = rows.filter((x) => x.status !== 'done'), done = rows.filter((x) => x.status === 'done').sort((a, b) => (b.doneAt ?? 0) - (a.doneAt ?? 0))
    return <>{(others || who === 'all') && <div className="chips task-who"><button type="button" aria-pressed={who === 'mine'} onClick={() => setWho('mine')}>{t('Mine')}</button><button type="button" aria-pressed={who === 'all'} onClick={() => setWho('all')}>{t('All I can see')}</button></div>}
      {board ? <div className="board task-board">{COLUMNS().map(([k, label]) => { const list = k === 'done' ? done.slice(0, 20) : rows.filter((x) => x.status === k)
        return <div key={k} className={over === k ? 'over' : ''} onDragOver={(e) => { e.preventDefault(); setOver(k) }} onDragLeave={(e) => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver('') }} onDrop={(e) => { e.preventDefault(); setOver(''); const x = d.find((y) => y.id === e.dataTransfer.getData('text/plain')); if (x?.canMove && x.status !== k) void move(x.id, { status: k }) }}><h3>{label} <small>{list.length}</small></h3>
          {list.map((x) => <button type="button" key={x.id} className={`task-card ${k === 'done' ? 'past' : ''}`} draggable={x.canMove && !ws.me.viewing} onDragStart={(e) => e.dataTransfer.setData('text/plain', x.id)} onClick={() => set(x.id)}><b>{x.title}</b><Marks x={x} />{x.people.length > 0 && <Faces people={x.people} />}</button>)}{!list.length && <p className="muted task-none">{t('Nothing here')}</p>}</div> })}</div>
        : <>{left.length ? <ul className="task-list">{left.map((x) => <li key={x.id}>{tick(x)}<button type="button" className="task-open" onClick={() => set(x.id)}><b>{x.title}</b><Marks x={x} /></button>{x.canTake && !ws.me.viewing ? <Button small onClick={() => move(x.id, { take: true })}><Hand size={15} />{t('I’ll do it')}</Button> : <Faces people={x.people} />}</li>)}</ul> : <Empty>{who === 'mine' ? t('You have nothing to do.') : t('There are no open tasks.')}</Empty>}
          {done.length > 0 && <><button type="button" className="link task-old" aria-expanded={old} onClick={() => setOld(!old)}>{old ? t('Hide the finished ones') : t('Finished: {n}', { n: done.length })}</button>{old && <ul className="task-list">{done.slice(0, 30).map((x) => <li key={x.id} className="past">{tick(x)}<button type="button" className="task-open" onClick={() => set(x.id)}><b>{x.title}</b></button><Faces people={x.people} /></li>)}</ul>}</>}</>}</> }}</Load>
    {open && <TaskDialog id={open} onClose={() => set('')} />}{write && <TaskForm onClose={() => setWrite(false)} />}</Panel>
}

export function TaskDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { send, ws } = useWs(), data = useData<Task[]>('/tasks', samples.tasks()), move = useMove(), [edit, set] = useState(false), x = data.data?.find((y) => y.id === id)
  if (edit && x) return <TaskForm start={x} onClose={onClose} />
  return <Dialog title={x?.title ?? t('Task')} onClose={onClose}><Load from={data}>{() => !x ? <Empty>{t('This task no longer exists, or it was finished a while ago.')}</Empty> : <>
    <Marks x={x} />{x.body && <p className="lines">{x.body}</p>}
    {x.steps.length > 0 && <ul className="task-steps">{x.steps.map((s, i) => <li key={i}><label><input type="checkbox" checked={s.done} disabled={!x.canMove || !!ws.me.viewing} onChange={(e) => move(x.id, { step: { i, text: s.text, done: e.target.checked } })} /><span>{s.text}</span></label></li>)}</ul>}
    {x.people.length > 0 ? <div className="faces">{x.people.map((p) => <Who key={p.id} p={p} size={30} />)}</div> : <p className="muted">{t('Nobody has it yet.')}</p>}
    {x.canMove && !ws.me.viewing && <Segments label={t('How is it going?')} value={x.status} onChange={(status) => move(x.id, { status })} options={COLUMNS()} />}
    <small className="muted">{t('From {name}, {when}', { name: x.author.displayName, when: ago(x.at) })}</small>
    {!ws.me.viewing && (x.canEdit || x.canTake) && <div className="row between">{x.canEdit ? <Button kind="danger" onClick={async () => { if (!(await ask(t('Delete this task?')))) return; await send(`/tasks/${x.id}`, 'DELETE'); refreshAll(); onClose() }}><Trash2 size={16} />{t('Delete')}</Button> : <span />}
      <span className="row">{x.canTake && <Button kind="main" onClick={() => move(x.id, { take: true })}><Hand size={16} />{t('I’ll do it')}</Button>}{x.canEdit && <Button onClick={() => set(true)}><Pencil size={16} />{t('Edit')}</Button>}</span></div>}</>}</Load></Dialog>
}

export function TaskForm({ start, onClose }: { start?: Task; onClose: () => void }) {
  const { ws, send } = useWs(), reach = useData<{ people: Person[]; teams: { id: string; name: string }[] }>('/tasks/people').data, me = { id: ws.me.id, username: ws.me.username, displayName: ws.me.displayName, avatar: ws.me.avatar }
  const [v, set] = useState({ title: start?.title ?? '', body: start?.body ?? '', due: start?.due ?? '', priority: String(start?.priority ?? 0), teamId: start?.team?.id ?? '', steps: start?.steps ?? [] }), [people, setPeople] = useState<Person[]>(start ? start.people : [me]), [step, setStep] = useState('')
  const free = (reach?.people ?? []).filter((p) => !people.some((x) => x.id === p.id)), add = () => { if (!step.trim()) return; set({ ...v, steps: [...v.steps, { text: step.trim(), done: false }] }); setStep('') }
  const teams = reach?.teams ?? [], options = start?.team && !teams.some((g) => g.id === start.team!.id) ? [...teams, start.team] : teams
  return <Dialog title={start ? t('Edit task') : t('New task')} onClose={onClose}>
    <Text label={t('What has to be done?')} value={v.title} maxLength={140} autoFocus onChange={(title) => set({ ...v, title })} />
    <Long label={`${t('Description')} (${t('optional')})`} rows={3} value={v.body} onChange={(body) => set({ ...v, body })} />
    <fieldset className="field"><legend>{t('Who is it for?')}</legend>{people.length > 0 && <div className="chips">{people.map((p) => <span className="chip" key={p.id}><Avatar p={p} size={22} />&nbsp;{p.id === ws.me.id ? t('Me') : p.displayName}<IconButton label={t('Remove {name}', { name: p.displayName })} onClick={() => setPeople(people.filter((x) => x !== p))}><X size={14} /></IconButton></span>)}</div>}
      {free.length > 0 && <select aria-label={t('Add someone')} value="" onChange={(e) => { const p = free.find((x) => x.id === +e.target.value); if (p) setPeople([...people, p]) }}><option value="">{t('Add someone')}</option>{free.map((p) => <option key={p.id} value={p.id}>{p.displayName} (@{p.username})</option>)}</select>}</fieldset>
    {options.length > 0 && <Select label={t('Department')} hint={t('Without anyone chosen, anybody in the department can take it.')} value={v.teamId} onChange={(teamId) => set({ ...v, teamId })} options={[['', t('None')], ...options.map((g): [string, string] => [g.id, g.name])]} />}
    <Text label={`${t('For when')} (${t('optional')})`} type="date" value={v.due} onChange={(due) => set({ ...v, due })} /><Segments label={t('Priority')} value={v.priority} onChange={(priority) => set({ ...v, priority })} options={PRIORITY().map((x, i): [string, string] => [String(i), x])} />
    <fieldset className="field"><legend>{`${t('Steps')} (${t('optional')})`}</legend>{v.steps.length > 0 && <ul className="task-steps">{v.steps.map((s, i) => <li key={i}><span>{s.text}</span><IconButton label={t('Remove')} onClick={() => set({ ...v, steps: v.steps.filter((_, j) => j !== i) })}><X size={15} /></IconButton></li>)}</ul>}
      <div className="row"><input aria-label={t('New step')} placeholder={t('New step')} value={step} maxLength={200} onChange={(e) => setStep(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }} /><Button disabled={!step.trim()} onClick={add}>{t('Add')}</Button></div></fieldset>
    <div className="row end"><Button onClick={onClose}>{t('Cancel')}</Button><Button kind="main" disabled={!v.title.trim() || (!people.length && !v.teamId)} onClick={async () => { await send(start ? `/tasks/${start.id}` : '/tasks', start ? 'PUT' : 'POST', { ...v, steps: step.trim() ? [...v.steps, { text: step.trim(), done: false }] : v.steps, people: people.map((p) => p.id) }); refreshAll(); toast(t('Saved')); onClose() }}>{start ? t('Save') : t('Create task')}</Button></div></Dialog>
}
