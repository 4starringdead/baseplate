import { useContext, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'wouter'
import { ArrowLeft, ArrowRight, ArrowUpRight, Check, Clock, X } from 'lucide-react'
import { problem, steps, visible, type Answers, type Question } from '../../../shared/forms.ts'
import { call, FormCtx, refreshAll, SampleCtx, useData, useWs, type FormData_ } from '../api.ts'
import { shortDate, t } from '../i18n.ts'
import { Button, Empty, Loading } from '../ui.tsx'
import { Load, Panel, type BlockProps } from './kit.tsx'
import { Md } from './team.tsx'

const sample = (): Question[] => [
  { id: '1', type: 'short', label: t('What time zone are you in?'), required: true }, { id: '2', type: 'one', label: t('Have you been staff somewhere else?'), options: [t('Yes'), t('No')], required: true }, { id: '3', type: 'long', label: t('Why do you want to join?') },
]
const store = { get: (k: string): Answers => { try { return JSON.parse(localStorage[k] ?? '{}') } catch { return {} } }, set: (k: string, v: Answers | null) => { try { if (v) localStorage[k] = JSON.stringify(v); else delete localStorage[k] } catch { /* private mode */ } } }

/** One question with the control that suits it. */
export function Ask({ f, value, error, onChange }: { f: Question; value: string | string[] | undefined; error: string; onChange: (v: string | string[]) => void }) {
  const id = 'q-' + f.id, v = typeof value === 'string' ? value : '', many = Array.isArray(value) ? value : []
  const shared = { id, 'aria-invalid': !!error || undefined, 'aria-describedby': error ? id + '-e' : undefined }
  const options = (kind: 'radio' | 'checkbox', list: string[]) => <div className="options">{list.map((o) => <label key={o}><input type={kind} name={id} checked={kind === 'radio' ? v === o : many.includes(o)} onChange={() => onChange(kind === 'radio' ? o : many.includes(o) ? many.filter((x) => x !== o) : [...many, o])} /><span>{o}</span></label>)}</div>
  const range = Array.from({ length: (f.max ?? 5) - (f.min ?? 1) + 1 }, (_, i) => String(i + (f.min ?? 1)))
  const group = ['one', 'many', 'scale'].includes(f.type), title = <>{f.label}{!f.required && <small> ({t('optional')})</small>}</>
  const body = {
    short: <input {...shared} value={v} maxLength={f.max ?? 300} onChange={(e) => onChange(e.target.value)} />, long: <textarea {...shared} rows={5} value={v} maxLength={f.max ?? 5000} onChange={(e) => onChange(e.target.value)} />,
    number: <input {...shared} type="number" value={v} onChange={(e) => onChange(e.target.value)} />, date: <input {...shared} type="date" value={v} onChange={(e) => onChange(e.target.value)} />, link: <input {...shared} type="url" placeholder="https://" value={v} onChange={(e) => onChange(e.target.value)} />,
    list: <select {...shared} value={v} onChange={(e) => onChange(e.target.value)}><option value="">{t('Choose one')}</option>{f.options?.map((o) => <option key={o}>{o}</option>)}</select>,
    one: options('radio', f.options ?? []), many: options('checkbox', f.options ?? []), step: null,
    scale: <div className="scale">{range.map((n) => <button type="button" key={n} aria-pressed={v === n} onClick={() => onChange(n)}>{n}</button>)}</div>,
    agree: <label className="agree"><input {...shared} type="checkbox" checked={v === 'yes'} onChange={(e) => onChange(e.target.checked ? 'yes' : '')} /><span>{title}</span></label>,
  }[f.type]
  const more = <>{f.help && <Md>{f.help}</Md>}{body}{(f.type === 'long' || f.type === 'short') && !!f.min && v.length < f.min && <small>{t('{n} more characters', { n: f.min - v.trim().length })}</small>}{error && <p className="error" id={id + '-e'}>{t(error)}</p>}</>
  if (f.type === 'agree') return <div className="ask" data-q={f.id}>{more}</div>
  return group ? <fieldset className="ask" data-q={f.id}><legend>{title}</legend>{more}</fieldset> : <div className="ask" data-q={f.id}><label htmlFor={id}>{title}</label>{more}</div>
}

export function FormView({ data, reload, signIn }: { data: FormData_; reload: () => Promise<void>; signIn?: React.ReactNode }) {
  const form = data.form!, key = `form-${form.id}-${data.user?.id ?? 0}`, isSample = useContext(SampleCtx)
  const [answers, set] = useState<Answers>(() => (isSample ? {} : store.get(key))), [errors, setErrors] = useState<Record<string, string>>({}), [at, setAt] = useState(0), [sent, setSent] = useState(false)
  const top = useRef<HTMLDivElement>(null)
  const shown = useMemo(() => visible(form.fields, answers), [form.fields, answers]), screens = steps(shown), i = Math.min(at, Math.max(0, screens.length - 1)), screen = screens[i]
  if (sent) return <div className="form-done"><Check size={34} /><h2>{t('Sent')}</h2><p>{form.thanks || t('Thank you. We have received your answers.')}</p></div>
  const past = data.mine.length > 0 && <ul className="form-past">{data.mine.map((m) => <li key={m.id}><span className={`tag ${m.status}`}>{{ pending: t('Pending'), accepted: t('Accepted'), denied: t('Declined') }[m.status]}</span><div><b>{shortDate(m.at)}</b>{m.reply && <p>{m.reply}</p>}</div></li>)}</ul>
  if (data.why === 'signin') return <div className="form-body"><p>{t('Sign in with your Roblox account to answer.')}</p>{signIn}</div>
  if (data.why) return <div className="form-body"><div className="form-done">{data.mine[0]?.status === 'pending' ? <Clock size={34} /> : <X size={34} />}<p>{t(data.why)}</p></div>{past}</div>
  const check = (list: Question[]) => { const e = Object.fromEntries(list.map((f) => [f.id, problem(f, answers[f.id])]).filter(([, m]) => m)); setErrors(e); const first = Object.keys(e)[0]; if (first) setTimeout(() => { const el = top.current?.querySelector<HTMLElement>(`[data-q="${CSS.escape(first)}"]`); el?.scrollIntoView({ block: 'center', behavior: 'smooth' }); el?.querySelector<HTMLElement>('input,textarea,select,button')?.focus({ preventScroll: true }) }, 30); return !first }
  const go = (n: number) => { setAt(n); top.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }
  const last = i >= screens.length - 1
  return <div className="form-body" ref={top}>
    {past}
    {data.user && <p className="muted">{form.anonymous ? t('Your name is not saved with the answers.') : t('Answering as {name}.', { name: '@' + data.user.username })}</p>}
    {screens.length > 1 && <div className="form-progress"><i style={{ width: `${((i + 1) / screens.length) * 100}%` }} /><small>{t('Step {a} of {b}', { a: i + 1, b: screens.length })}</small></div>}
    {screen?.step && <header><h2>{screen.step.label}</h2>{screen.step.help && <Md>{screen.step.help}</Md>}</header>}
    {screen?.fields.map((f) => <Ask key={f.id} f={f} value={answers[f.id]} error={errors[f.id] ?? ''} onChange={(v) => { const n = { ...answers, [f.id]: v }; set(n); if (!isSample) store.set(key, n); if (errors[f.id]) setErrors({ ...errors, [f.id]: '' }) }} />)}
    <div className="row between">{i > 0 ? <Button onClick={() => go(i - 1)}><ArrowLeft size={17} />{t('Back')}</Button> : <span />}
      {last ? <Button kind="main" onClick={async () => { if (!check(shown)) { const bad = screens.findIndex((s) => s.fields.some((f) => problem(f, answers[f.id]))); if (bad >= 0) setAt(bad); return } await call(`/forms/${data.company.id}/${form.id}`, 'POST', { answers }); store.set(key, null); setSent(true); refreshAll(); await reload() }}>{form.button || t('Send')}</Button>
        : <Button kind="main" onClick={() => { if (check(screen.fields)) go(i + 1) }}>{t('Next')}<ArrowRight size={17} /></Button>}</div>
  </div>
}

export function FormBlock({ block }: BlockProps) {
  const ctx = useContext(FormCtx), isSample = useContext(SampleCtx), { ws } = useWs(), [data, set] = useState<FormData_ | null>(null), [error, setError] = useState('')
  const id: string = block.props.formId ?? '', load = async () => { try { set(await call(`/forms/${ws.id}/${id}`)); setError('') } catch (e) { setError((e as Error).message) } }
  useEffect(() => { if (!ctx && id && !isSample) load() }, [id, ws.id])
  const box = (x: React.ReactNode) => <div className="panel"><div className="panel-body">{x}</div></div>
  if (ctx?.data) return box(<FormView data={ctx.data} reload={ctx.reload} signIn={ctx.signIn} />)
  if (isSample) return box(<FormView reload={async () => {}} data={{ company: ws, user: null, why: '', mine: [], form: { id: 's', slug: '', name: '', fields: sample(), blocks: [], look: {}, button: '', thanks: '', anonymous: false } }} />)
  if (!id) return box(<Empty>{t('Choose which form to show here.')}</Empty>)
  return box(error ? <Empty>{error}</Empty> : data ? data.form ? <FormView key={data.form.id} data={data} reload={load} /> : <Empty>{t('That form does not exist.')}</Empty> : <Loading />)
}

export type FormRow = { id: string; slug: string; name: string; open: boolean; who: string; canManage: boolean; canReview: boolean; canFill: boolean; total: number; pending: number }
export function FormsBlock({ block }: BlockProps) {
  const { ws, can } = useWs(), review = block.props.view === 'review'
  const data = useData<FormRow[]>('/forms', [{ id: '1', slug: '', name: t('Staff application'), open: true, who: 'anyone', canManage: true, canReview: true, canFill: true, total: 12, pending: 3 }, { id: '2', slug: '', name: t('Exam'), open: true, who: 'group', canManage: true, canReview: true, canFill: true, total: 40, pending: 0 }])
  return <Panel block={block} title={review ? t('To review') : t('Open forms')} action={can('forms.manage') && review && <Link className="btn quiet small" href={`/c/${ws.id}/forms`}>{t('Manage forms')}</Link>}>
    <Load from={data}>{(d) => { const list = d.filter((f) => (review ? f.canReview : f.canFill)); return list.length ? <ul className="docs">{list.map((f) => <li key={f.id}>
      {review ? <Link className="doc-link" href={`/c/${ws.id}/forms/${f.id}/answers`}><b>{f.name}</b><small>{t('{n} answers', { n: f.total })}</small></Link> : <a className="doc-link" href={`/f/${ws.id}/${f.slug}`} target="_blank" rel="noopener"><b>{f.name}</b></a>}
      {review ? <span className={f.pending ? 'tag pending' : 'tag'}>{f.pending ? t('{n} pending', { n: f.pending }) : t('Up to date')}</span> : <ArrowUpRight size={18} aria-hidden />}</li>)}</ul> : <Empty>{review ? t('There are no forms for you to review.') : t('Nothing is open right now.')}</Empty> }}</Load></Panel>
}
