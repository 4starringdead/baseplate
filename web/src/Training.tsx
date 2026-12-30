// Training: the list of courses, doing one, following who does it, and writing them.
import { useEffect, useState } from 'react'
import { ArrowDown, ArrowUp, Award, BookOpen, Check, CircleCheckBig, ClipboardCheck, GraduationCap, Pencil, Plus, Trash2, X } from 'lucide-react'
import type { CourseCard, CourseFull, CourseState, Lesson, Pupil, Question } from '../../shared/courses.ts'
import { refreshAll, useData, useWs } from './api.ts'
import { VideoBlock } from './blocks/design.tsx'
import { Load, Panel, WhoLink, type BlockProps } from './blocks/kit.tsx'
import { Md } from './blocks/team.tsx'
import { ago, clock, shortDate, t } from './i18n.ts'
import { samples } from './sample.ts'
import { uid } from './sections.ts'
import { ask, Button, ColorField, Dialog, Empty, Fold, IconButton, ImageField, Long, RolePicker, Text, Toggle, toast } from './ui.tsx'

const STATE = (): Record<CourseState, [string, string]> => ({ new: [t('Not started'), ''], started: [t('In progress'), 'pending'], waiting: [t('Waiting to be signed off'), 'pending'], passed: [t('Passed'), 'approved'] })
const State = ({ s }: { s: CourseState }) => <span className={`tag ${STATE()[s][1]}`}>{STATE()[s][0]}</span>
const count = (n: number, one: string, many: string) => (n === 1 ? one : t(many, { n }))

export function CoursesBlock({ block }: BlockProps) {
  const { ws, can } = useWs(), data = useData<CourseCard[]>('/courses', samples.courses()), [open, set] = useState(''), [write, setWrite] = useState(false), left = block.props.show === 'left', edit = can('courses.manage') && !ws.me.viewing
  return <Panel block={block} title={left ? t('Courses to do') : t('Courses')} action={edit && !left && <Button small kind="quiet" onClick={() => setWrite(true)}><Plus size={16} />{t('New course')}</Button>}><Load from={data}>{(d) => { const list = left ? d.filter((x) => x.open && x.state !== 'passed') : d
    return list.length ? <div className="course-grid">{list.map((x) => { const all = x.lessons + +x.exam, done = x.done + +(x.exam && (x.state === 'passed' || x.state === 'waiting')), pct = x.state === 'passed' ? 100 : all ? (done / all) * 100 : 0
      return <button type="button" key={x.id} className="course-card" onClick={() => set(x.id)}><span className="course-top" style={{ backgroundColor: x.color, ...(x.image && { backgroundImage: `url("${x.image}")` }) }}>{!x.image && <GraduationCap size={34} aria-hidden />}</span>
        <span className="course-in"><b>{x.name}</b>{x.summary && <span className="muted">{x.summary}</span>}<small>{[x.lessons > 0 && count(x.lessons, t('1 lesson'), '{n} lessons'), x.exam && t('exam'), x.practical && t('practical')].filter(Boolean).join(', ')}</small>
          <span className="meter" role="progressbar" aria-label={t('Progress')} aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}><i style={{ width: `${pct}%` }} /></span><span className="row tight">{x.open ? <State s={x.state} /> : <span className="tag">{t('Draft')}</span>}</span></span></button> })}</div>
      : <Empty>{left ? t('You have no courses left.') : edit ? t('There are no courses yet. Write the first one.') : t('There are no courses yet.')}</Empty> }}</Load>
    {open && <CourseDialog id={open} onClose={() => set('')} />}{write && <CourseForm onClose={() => setWrite(false)} />}</Panel>
}

export function CourseDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { ws } = useWs(), data = useData<CourseFull>(`/courses/${id}`), [edit, set] = useState(false), [people, setPeople] = useState(false), c = data.data
  if (edit && c) return <CourseForm start={c} onClose={onClose} />
  return <Dialog wide title={c?.name ?? t('Course')} onClose={onClose} tool={c && !ws.me.viewing && c.canEdit && <IconButton label={t('Edit')} onClick={() => set(true)}><Pencil size={18} /></IconButton>}><Load from={data}>{(d) => <>
    {d.canSign && <div className="chips"><button type="button" aria-pressed={!people} onClick={() => setPeople(false)}>{t('Course')}</button><button type="button" aria-pressed={people} onClick={() => setPeople(true)}>{t('Who is doing it')}</button></div>}
    {people ? <Pupils c={d} /> : <Doing c={d} />}</>}</Load></Dialog>
}
type Result = { score: number; right: number; total: number; passed: boolean; state: CourseState; retryAt: number }
function Doing({ c }: { c: CourseFull }) {
  const { ws, send } = useWs(), first = c.lessons.find((l) => !c.done.includes(l.id))?.id ?? (c.exam && !c.examPassed && c.state !== 'passed' ? 'exam' : 'end'), [at, go] = useState(c.state === 'passed' || c.state === 'waiting' ? 'end' : first)
  const all = c.lessons.every((l) => c.done.includes(l.id)), finished = c.state === 'passed', i = c.lessons.findIndex((l) => l.id === at), lesson = c.lessons[i], next = c.lessons[i + 1]?.id ?? (c.exam ? 'exam' : 'end')
  const step = (id: string, label: string, ok: boolean, Icon: typeof BookOpen, off = false) => <li key={id}><button type="button" aria-current={at === id ? 'step' : undefined} disabled={off} onClick={() => go(id)}>{ok ? <CircleCheckBig size={17} className="good" aria-label={t('Done')} /> : <Icon size={17} aria-hidden />}<span>{label}</span></button></li>
  const read = async () => { if (!c.done.includes(lesson.id) && !finished && !ws.me.viewing) { await send(`/courses/${c.id}/lessons/${lesson.id}`, 'POST', { done: true }); refreshAll() } go(next) }
  return <div className="course"><nav aria-label={t('Steps')}><ol>{c.lessons.map((l) => step(l.id, l.title, c.done.includes(l.id) || finished, BookOpen))}{c.exam && step('exam', t('Exam'), c.examPassed || finished, ClipboardCheck, !all && !finished)}{step('end', c.practical ? t('Practical') : t('Result'), finished, Award)}</ol></nav>
    <div className="course-body" key={at}>{lesson ? <><h3>{lesson.title}</h3>{lesson.video && <div className="course-video"><VideoBlock block={{ props: { url: lesson.video, alt: lesson.title } } as any} /></div>}{lesson.image && <img src={lesson.image} alt="" />}{lesson.body && <Md>{lesson.body}</Md>}<div className="row end"><Button kind="main" onClick={read}>{c.done.includes(lesson.id) || finished ? t('Next') : t('Done, next')}</Button></div></>
      : at === 'exam' && c.exam ? <ExamForm c={c} onEnd={() => go('end')} />
      : <div className="course-end">{finished ? <><Award size={44} className="good" aria-hidden /><h3>{t('You have passed this course')}</h3>{c.passedAt && <p className="muted">{ago(c.passedAt)}</p>}</> : !all ? <><h3>{t('You still have lessons to do')}</h3><Button kind="main" onClick={() => go(first)}>{t('Continue')}</Button></> : c.exam && !c.examPassed ? <><h3>{t('Only the exam is left')}</h3><Button kind="main" onClick={() => go('exam')}>{t('Go to the exam')}</Button></> : <><ClipboardCheck size={44} aria-hidden /><h3>{t('Now the practical part')}</h3><p className="muted">{t('Whoever is in charge will test you in the game and sign it off. They already know you are ready.')}</p></>}</div>}</div></div>
}
function ExamForm({ c, onEnd }: { c: CourseFull; onEnd: () => void }) {
  const { ws, send } = useWs(), qs = c.exam!.questions, [a, set] = useState<(number | null)[]>(qs.map(() => null)), [r, setR] = useState<Result | null>(null), [, again] = useState(0), wait = Math.max(r?.retryAt ?? 0, c.retryAt), blocked = wait > Date.now()
  useEffect(() => { if (blocked) { const i = setInterval(() => again((n) => n + 1), 20_000); return () => clearInterval(i) } }, [blocked])
  if (c.examPassed || c.state === 'passed') return <div className="course-end"><CircleCheckBig size={44} className="good" aria-hidden /><h3>{t('Exam passed')}</h3>{(r?.score ?? c.score) !== null && <p className="muted">{t('You got {n} %', { n: r?.score ?? c.score ?? 0 })}</p>}<Button kind="main" onClick={onEnd}>{t('Continue')}</Button></div>
  if (r || blocked) return <div className="course-end"><h3>{t('Not this time')}</h3><p>{r ? t('{a} of {b} right. You need {n} %.', { a: r.right, b: r.total, n: c.exam!.pass }) : t('You got {n} %', { n: c.score ?? 0 })}</p>{blocked ? <p className="muted">{t('You can try again on {date}, at {time}.', { date: shortDate(wait), time: clock(wait) })}</p> : <Button kind="main" onClick={() => { set(qs.map(() => null)); setR(null) }}>{t('Try again')}</Button>}</div>
  return <form className="exam" onSubmit={(e) => e.preventDefault()}><p className="muted">{t('You need {n} % to pass.', { n: c.exam!.pass })}{c.exam!.wait > 0 && ` ${t('If you fail, you wait {n} h to try again.', { n: c.exam!.wait })}`}</p>
    {qs.map((q, i) => <fieldset className="field" key={q.id}><legend>{i + 1}. {q.text}</legend><div className="options">{q.options.map((o, j) => <label key={j}><input type="radio" name={q.id} checked={a[i] === j} onChange={() => set(a.map((x, k) => (k === i ? j : x)))} />{o}</label>)}</div></fieldset>)}
    <div className="row between"><small className="muted">{t('{a} of {b} answered', { a: a.filter((x) => x !== null).length, b: qs.length })}</small><Button kind="main" disabled={a.includes(null) || !!ws.me.viewing} onClick={async () => { setR(await send<Result>(`/courses/${c.id}/exam`, 'POST', { answers: a })); refreshAll() }}>{t('Hand it in')}</Button></div></form>
}
function Pupils({ c }: { c: CourseFull }) {
  const { ws, send } = useWs(), data = useData<Pupil[]>(`/courses/${c.id}/people`), sign = async (p: Pupil, passed: boolean) => {
    if (passed ? p.state !== 'waiting' && !(await ask(t('{name} has not finished it. Sign it off anyway?', { name: p.person.displayName }), t('Sign off'), true)) : !(await ask(t('Take it back? {name} will have to start again.', { name: p.person.displayName }), t('Take back')))) return
    try { await send(`/courses/${c.id}/people/${p.person.id}`, 'POST', { passed }); refreshAll(); toast(t('Saved')) } catch (e) { toast((e as Error).message, true) } }
  return <Load from={data}>{(d) => d.length ? <ul className="log pupils">{d.map((p) => <li key={p.person.id}><div><WhoLink p={p.person} sub={[c.lessons.length > 0 && t('{a} of {b} lessons', { a: p.done, b: c.lessons.length }), p.score !== null && t('exam {n} %', { n: p.score }), p.by && t('signed off by {name}', { name: p.by })].filter(Boolean).join(', ')} /></div><State s={p.state} />
    {!ws.me.viewing && (p.passedAt ? <Button small kind="quiet" onClick={() => sign(p, false)}>{t('Take back')}</Button> : <Button small kind={p.state === 'waiting' ? 'soft' : 'quiet'} onClick={() => sign(p, true)}><Check size={16} />{t('Sign off')}</Button>)}</li>)}</ul> : <Empty>{t('There is nobody to follow here.')}</Empty>}</Load>
}

/** Courses someone has passed, for their page. */
export function PassedCourses({ id }: { id: number }) {
  const list = useData<{ id: string; name: string; color: string; at: number }[]>(`/staff/${id}/courses`).data ?? [], [open, set] = useState('')
  return list.length ? <section className="person-card"><header><h2>{t('Courses')}</h2></header><ul className="docs">{list.map((c) => <li key={c.id}><button type="button" onClick={() => set(c.id)}><span className="row tight"><Award size={18} style={{ color: c.color }} aria-hidden /><b>{c.name}</b></span></button><small className="muted">{shortDate(c.at)}</small></li>)}</ul>{open && <CourseDialog id={open} onClose={() => set('')} />}</section> : null
}

// ---------- Writing them ----------
const swap = <T,>(list: T[], i: number, j: number) => { const out = [...list]; [out[i], out[j]] = [out[j], out[i]]; return out }
function Tools({ i, n, onMove, onDelete }: { i: number; n: number; onMove: (j: number) => void; onDelete: () => void }) {
  return <div className="row tight end"><IconButton label={t('Move up')} disabled={!i} onClick={() => onMove(i - 1)}><ArrowUp size={16} /></IconButton><IconButton label={t('Move down')} disabled={i === n - 1} onClick={() => onMove(i + 1)}><ArrowDown size={16} /></IconButton><IconButton label={t('Delete')} onClick={onDelete}><Trash2 size={16} /></IconButton></div>
}
function CourseForm({ start, onClose }: { start?: CourseFull; onClose: () => void }) {
  const { ws, send } = useWs(), [v, set] = useState({ name: start?.name ?? '', summary: start?.summary ?? '', image: start?.image ?? '', color: start?.color ?? ws.theme.accent, open: start?.open ?? true, roles: start?.roles ?? [], practical: start?.practical ?? false })
  const [lessons, setLessons] = useState<Lesson[]>(start?.lessons ?? [{ id: uid(), title: '', body: '', image: '', video: '' }]), [qs, setQs] = useState<Question[]>(start?.exam?.questions ?? []), [pass, setPass] = useState(start?.exam?.pass ?? 80), [wait, setWait] = useState(start?.exam?.wait ?? 0)
  const L = (id: string, x: Partial<Lesson>) => setLessons(lessons.map((l) => (l.id === id ? { ...l, ...x } : l))), Q = (id: string, x: Partial<Question>) => setQs(qs.map((q) => (q.id === id ? { ...q, ...x } : q)))
  const ready = v.name.trim() && lessons.every((l) => l.title.trim()) && qs.every((q) => q.text.trim() && q.options.every((o) => o.trim())) && (lessons.length || qs.length || v.practical)
  return <Dialog wide title={start ? t('Edit course') : t('New course')} onClose={onClose}>
    <Text label={t('Name')} value={v.name} maxLength={80} onChange={(name) => set({ ...v, name })} /><Text label={`${t('Description')} (${t('optional')})`} value={v.summary} maxLength={300} onChange={(summary) => set({ ...v, summary })} />
    <ColorField label={t('Color')} value={v.color} onChange={(color) => set({ ...v, color })} /><ImageField label={`${t('Cover image')} (${t('optional')})`} value={v.image} onChange={(image) => set({ ...v, image })} />
    <RolePicker label={t('Who is it for?')} roles={ws.roles} value={v.roles} onChange={(roles) => set({ ...v, roles })} />
    <Toggle label={t('People can see it')} value={v.open} onChange={(open) => set({ ...v, open })} />
    <h3>{t('Lessons')}</h3>{lessons.map((l, i) => <Fold key={l.id} title={`${i + 1}. ${l.title || t('New lesson')}`} open={!start?.lessons.some((x) => x.id === l.id)}><Text label={t('Title')} value={l.title} maxLength={120} onChange={(title) => L(l.id, { title })} /><Long label={t('Text')} hint={t('You can use Markdown: # titles, **bold**, - lists and [links](https://…).')} rows={8} value={l.body} onChange={(body) => L(l.id, { body })} />
      <Text label={`${t('YouTube video')} (${t('optional')})`} type="url" placeholder="https://youtu.be/…" value={l.video} onChange={(video) => L(l.id, { video })} /><ImageField label={`${t('Image')} (${t('optional')})`} value={l.image} onChange={(image) => L(l.id, { image })} /><Tools i={i} n={lessons.length} onMove={(j) => setLessons(swap(lessons, i, j))} onDelete={() => setLessons(lessons.filter((x) => x !== l))} /></Fold>)}
    <div><Button small onClick={() => setLessons([...lessons, { id: uid(), title: '', body: '', image: '', video: '' }])}><Plus size={16} />{t('Add lesson')}</Button></div>
    <h3>{t('Exam')}</h3><p className="muted">{t('It corrects itself. Mark the right answer of each question.')}</p>{qs.map((q, i) => <Fold key={q.id} title={`${i + 1}. ${q.text || t('New question')}`} open={!start?.exam?.questions.some((x) => x.id === q.id)}><Text label={t('Question')} value={q.text} maxLength={500} onChange={(text) => Q(q.id, { text })} />
      <fieldset className="field"><legend>{t('Answers')}</legend><ul className="answers-edit">{q.options.map((o, j) => <li key={j}><input type="radio" name={`right-${q.id}`} aria-label={t('This is the right one')} checked={q.right === j} onChange={() => Q(q.id, { right: j })} /><input aria-label={t('Answer {n}', { n: j + 1 })} placeholder={t('Answer {n}', { n: j + 1 })} value={o} maxLength={300} onChange={(e) => Q(q.id, { options: q.options.map((x, k) => (k === j ? e.target.value : x)) })} /><IconButton label={t('Remove')} disabled={q.options.length < 3} onClick={() => Q(q.id, { options: q.options.filter((_, k) => k !== j), right: q.right === j ? 0 : (q.right ?? 0) > j ? q.right! - 1 : q.right })}><X size={16} /></IconButton></li>)}</ul>{q.options.length < 8 && <div><Button small kind="quiet" onClick={() => Q(q.id, { options: [...q.options, ''] })}><Plus size={15} />{t('Add answer')}</Button></div>}</fieldset>
      <Tools i={i} n={qs.length} onMove={(j) => setQs(swap(qs, i, j))} onDelete={() => setQs(qs.filter((x) => x !== q))} /></Fold>)}
    <div><Button small onClick={() => setQs([...qs, { id: uid(), text: '', options: ['', ''], right: 0 }])}><Plus size={16} />{t('Add question')}</Button></div>
    {qs.length > 0 && <div className="person-form"><Text label={t('To pass (%)')} type="number" min={1} max={100} value={pass} onChange={(x) => setPass(Math.min(100, Math.max(1, Math.round(+x || 0))))} /><Text label={t('Hours to wait after failing')} hint={t('With 0 they can try again right away.')} type="number" min={0} max={720} value={wait} onChange={(x) => setWait(Math.max(0, Math.round(+x || 0)))} /></div>}
    <Toggle label={t('Someone has to sign off a practical part')} value={v.practical} onChange={(practical) => set({ ...v, practical })} />
    <div className="row between">{start ? <Button kind="danger" onClick={async () => { if (!(await ask(t('Delete this course? Everyone loses their progress in it.')))) return; await send(`/courses/${start.id}`, 'DELETE'); refreshAll(); onClose() }}>{t('Delete')}</Button> : <span />}<Button kind="main" disabled={!ready} onClick={async () => { await send(start ? `/courses/${start.id}` : '/courses', start ? 'PUT' : 'POST', { ...v, lessons, exam: { questions: qs, pass, wait } }); refreshAll(); toast(t('Saved')); onClose() }}>{t('Save course')}</Button></div></Dialog>
}
