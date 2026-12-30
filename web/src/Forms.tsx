import { useEffect, useMemo, useState } from 'react'
import { Link, Redirect, useLocation } from 'wouter'
import { ArrowLeft, Check, ChevronDown, Copy, Download, ExternalLink, Plus, ThumbsDown, ThumbsUp, Trash2, X } from 'lucide-react'
import { FORM_STARTERS, QUESTION_TYPES, visible, type Answers, type Form, type Question, type QuestionType, type Submission } from '../../shared/forms.ts'
import { FORM_LAYOUTS } from '../../shared/templates.ts'
import type { BlockType, Page, Person } from '../../shared/types.ts'
import { call, FormCtx, refreshAll, SampleCtx, useData, useWs, WsCtx, type Boot, type FormData_, type WsContext, type WsData } from './api.ts'
import { FormView, type FormRow } from './blocks/forms.tsx'
import { Load, Who } from './blocks/kit.tsx'
import { Canvas, lookStyle } from './Canvas.tsx'
import { Editor } from './Editor.tsx'
import { ago, isoDate, loadLang, number, setLang, shortDate, t } from './i18n.ts'
import { makeBlocks, uid } from './sections.ts'
import { SignInForm } from './SignIn.tsx'
import { applyTheme, loadFonts } from './theme.ts'
import { ask, Button, Dialog, Empty, IconButton, Loading, Long, Reorder, RolePicker, Segments, Select, Text, Toggle, toast } from './ui.tsx'

const PUBLIC: BlockType[] = ['text', 'image', 'shape', 'button', 'icon', 'video', 'form']
const preview = (ws: WsData, f: Form): FormData_ => ({ company: ws, user: null, why: '', mine: [], form: { ...f, button: f.settings.button, thanks: f.settings.thanks, anonymous: f.settings.who === 'anonymous' } })

// ---------- List ----------
export function FormsPage() {
  const { ws, send, can } = useWs(), data = useData<FormRow[]>('/forms'), [adding, set] = useState(false), [, go] = useLocation()
  const create = async (s: (typeof FORM_STARTERS)[number]) => {
    const fields = s.fields.map((f) => ({ ...f, label: t(f.label), options: f.options?.map((o) => t(o)), correct: f.correct?.map((o) => t(o)), showIf: f.showIf && { ...f.showIf, values: f.showIf.values.map((o) => t(o)) } }))
    const blocks = makeBlocks(FORM_LAYOUTS[0].blocks); if (s.text) blocks[2].props.text = t(s.text)
    const { id } = await send('/forms', 'POST', { starter: s.id, name: t(s.name), fields, blocks }); go(`/c/${ws.id}/forms/${id}/questions`)
  }
  return <div className="settings"><div className="row between"><h1>{t('Forms')}</h1>{can('forms.manage') && <Button kind="main" onClick={() => set(true)}><Plus size={17} />{t('New form')}</Button>}</div><div className="settings-body">
    <Load from={data}>{(d) => { const mine = d.filter((f) => f.canManage || f.canReview); return mine.length ? <ul className="docs">{mine.map((f) => <li key={f.id}><Link className="doc-link" href={`/c/${ws.id}/forms/${f.id}/${f.canReview ? 'answers' : 'questions'}`}><b>{f.name}</b><small>{t('{n} answers', { n: f.total })}</small></Link>{f.pending > 0 && <span className="tag pending">{t('{n} pending', { n: f.pending })}</span>}<span className={f.open ? 'tag approved' : 'tag'}>{f.open ? t('Receiving answers') : t('Closed')}</span></li>)}</ul> : <Empty>{t('No forms yet. Create one for applications, exams, appeals or feedback.')}</Empty> }}</Load>
    {adding && <Dialog title={t('New form')} onClose={() => set(false)}><p>{t('Start from one of these. You can change everything.')}</p><ul className="docs">{FORM_STARTERS.map((s) => <li key={s.id}><button type="button" onClick={() => create(s).catch((e) => toast(e.message, true))}><b>{t(s.name)}</b><small>{t('{n} questions', { n: s.fields.filter((f) => f.type !== 'step').length })}</small></button></li>)}</ul></Dialog>}
  </div></div>
}

// ---------- One form ----------
export function FormPage({ id, tab }: { id: string; tab: string }) {
  const { ws, can, send } = useWs(), rows = useData<FormRow[]>('/forms'), row = rows.data?.find((f) => f.id === id), manage = can('forms.manage')
  const [form, set] = useState<Form | null>(null), [saved, setSaved] = useState(''), [, go] = useLocation()
  useEffect(() => { if (manage) send<Form>(`/forms/${id}`).then((f) => { set(f); setSaved(JSON.stringify(f)) }, (e) => { toast(e.message, true); go(`/c/${ws.id}/forms`) }) }, [id, manage])
  const dirty = !!form && JSON.stringify(form) !== saved
  useEffect(() => { if (!dirty) return; const stop = (e: BeforeUnloadEvent) => e.preventDefault(); addEventListener('beforeunload', stop); return () => removeEventListener('beforeunload', stop) }, [dirty])
  const save = async (f: Form) => { const { slug } = await send(`/forms/${id}`, 'PUT', f); const n = { ...f, slug }; set(n); setSaved(JSON.stringify(n)); refreshAll(); toast(t('Saved')) }
  if (!rows.data || (manage && !form)) return <Loading />
  if (!row || (!manage && !row.canReview)) return <Empty>{t('That form does not exist.')}</Empty>
  const link = `${location.origin}/f/${ws.id}/${form?.slug ?? row.slug}`, open = form?.open ?? row.open
  const tabs = [row.canReview && ['answers', t('Answers')], manage && ['questions', t('Questions')], manage && ['options', t('Options')]].filter((x): x is string[] => !!x), now = tabs.some((x) => x[0] === tab) ? tab : tabs[0][0]
  return <div className="settings form-page"><Link className="back" href={`/c/${ws.id}/forms`}><ArrowLeft size={16} />{t('Forms')}</Link>
    <div className="row between wrap"><h1>{form?.name ?? row.name}</h1><div className="row wrap">{open ? <><Button small onClick={() => navigator.clipboard.writeText(link).then(() => toast(t('Copied')), () => toast(link))}><Copy size={15} />{t('Copy link')}</Button><a className="btn soft small" href={link} target="_blank" rel="noopener"><ExternalLink size={15} />{t('See it')}</a></> : <span className="tag">{t('Closed')}</span>}
      {manage && form && <Button small kind={open ? 'soft' : 'main'} disabled={dirty} title={dirty ? t('Save your changes first') : undefined} onClick={() => save({ ...form, open: !open })}>{open ? t('Close form') : t('Open form')}</Button>}</div></div>
    <nav aria-label={t('Form')}>{tabs.map(([k, l]) => <Link key={k} href={`/c/${ws.id}/forms/${id}/${k}`} aria-current={k === now ? 'page' : undefined}>{l}</Link>)}{manage && <Link href={`/c/${ws.id}/forms/${id}/design`} onClick={async (e) => { if (!dirty) return; e.preventDefault(); if (await ask(t('Your changes to this form are not saved.'), t('Leave without saving'))) go(`/c/${ws.id}/forms/${id}/design`) }}>{t('Design')}</Link>}</nav>
    <div className="settings-body">{now === 'answers' ? <Inbox id={id} name={row.name} /> : form && (now === 'questions' ? <Questions form={form} set={set} /> : <Options form={form} set={set} gone={() => go(`/c/${ws.id}/forms`)} />)}
      {dirty && now !== 'answers' && <div className="save-bar"><span>{t('You have unsaved changes')}</span><Button kind="quiet" onClick={() => set(JSON.parse(saved))}>{t('Discard')}</Button><Button kind="main" onClick={() => save(form!)}>{t('Save changes')}</Button></div>}</div>
  </div>
}

export function FormDesign({ id }: { id: string }) {
  const { ws, send, can } = useWs(), [form, set] = useState<Form | null>(null), [, go] = useLocation(), [dirty, setDirty] = useState(false)
  useEffect(() => { send<Form>(`/forms/${id}`).then(set, (e) => { toast(e.message, true); go(`/c/${ws.id}/forms`) }) }, [id])
  const ctx = useMemo(() => form && { name: form.name, data: preview(ws, form), reload: async () => {} }, [form, ws])
  if (!can('forms.manage')) return <Redirect to={`/c/${ws.id}`} />
  if (!form || !ctx) return <Loading />
  const page: Page = { id: form.id, slug: form.slug, name: form.name, icon: 'ClipboardPen', template: 'form', roles: [], editors: [], hidden: false, position: 0, rev: 1, blocks: form.blocks, look: form.look }
  return <FormCtx.Provider value={ctx}><Editor page={page} form={id} only={PUBLIC} onDirty={setDirty} header={(doc, d, saved) => <><Button kind="quiet" onClick={async () => { if (!dirty || (await ask(t('Your changes to this canvas are not saved.'), t('Leave without saving')))) go(`/c/${ws.id}/forms/${id}/questions`) }}>{t('Exit')}</Button><h1 className="editor-title">{form.name}</h1><Button kind="main" disabled={!d} onClick={async () => { await send(`/forms/${id}`, 'PUT', doc); saved(); toast(t('Saved')) }}>{d ? t('Save changes') : t('Saved')}</Button></>} /></FormCtx.Provider>
}

// ---------- Questions ----------
export const typeNames = (): Record<QuestionType, string> => ({ short: t('Short text'), long: t('Long text'), one: t('One option'), many: t('Several options'), list: t('Drop-down list'), scale: t('Scale'), number: t('Number'), date: t('Date'), link: t('Link'), agree: t('Box to tick'), step: t('New step') })
const CHOICE: QuestionType[] = ['one', 'many', 'list']
export const blankQuestion = (type: QuestionType, names?: Record<QuestionType, string>): Question => ({ id: uid(), type, label: names?.[type] ?? '', required: type !== 'step', ...(CHOICE.includes(type) ? { options: [t('Option {n}', { n: 1 }), t('Option {n}', { n: 2 })] } : {}), ...(type === 'scale' ? { min: 1, max: 5 } : {}) })
function Questions({ form, set }: { form: Form; set: (f: Form) => void }) {
  const [open, setOpen] = useState<string | null>(null), names = typeNames(), { ws } = useWs(), [look, setLook] = useState(false)
  const fields = form.fields, put = (x: Question[]) => set({ ...form, fields: x }), change = (id: string, x: Partial<Question>) => put(fields.map((f) => (f.id === id ? { ...f, ...x } : f)))
  const add = (type: QuestionType) => { const q = blankQuestion(type); put([...fields, { ...q, label: type === 'step' ? t('New step') : '' }]); setOpen(q.id) }
  return <>
    <Reorder items={fields.map((f) => ({ ...f, key: f.id }))} onChange={(x) => put(x.map(({ key, ...f }) => f))}>{(f, i) => <div className={`question ${f.type === 'step' ? 'step' : ''}`}>
      <button type="button" className="question-top" aria-expanded={open === f.id} onClick={() => setOpen(open === f.id ? null : f.id)}><span><b>{f.label || t('Untitled question')}</b><small>{[names[f.type], f.required ? t('Required') : '', f.showIf ? t('With a condition') : '', f.correct?.length ? t('Points: {n}', { n: f.points ?? 0 }) : ''].filter(Boolean).join(', ')}</small></span><ChevronDown size={18} /></button>
      {open === f.id && <QuestionForm f={f} before={fields.slice(0, i).filter((x) => ['one', 'many', 'list', 'scale', 'agree'].includes(x.type))} names={names} change={(x) => change(f.id, x)} copy={() => { const n = { ...f, id: uid() }; delete (n as { key?: string }).key; put(fields.toSpliced(i + 1, 0, n)); setOpen(n.id) }} remove={() => put(fields.filter((x) => x.id !== f.id).map((x) => (x.showIf?.id === f.id ? { ...x, showIf: undefined } : x)))} />}
    </div>}</Reorder>
    <section className="box"><h2 className="small-title">{t('Add a question')}</h2><div className="chips">{QUESTION_TYPES.map((k) => <button type="button" key={k} onClick={() => add(k)}>{names[k]}</button>)}</div></section>
    <Button onClick={() => setLook(true)}>{t('Try it')}</Button>
    {look && <Dialog wide title={form.name} onClose={() => setLook(false)}><SampleCtx.Provider value><FormView data={preview(ws, form)} reload={async () => {}} /></SampleCtx.Provider></Dialog>}
  </>
}
export function QuestionForm({ f, before, names, change, copy, remove, simple }: { simple?: boolean; f: Question; before: Question[]; names: Record<QuestionType, string>; change: (x: Partial<Question>) => void; copy: () => void; remove: () => void }) {
  const choice = CHOICE.includes(f.type), options = f.options ?? [], source = before.find((b) => b.id === f.showIf?.id)
  const answersOf = (b: Question) => (b.type === 'agree' ? ['yes'] : b.type === 'scale' ? Array.from({ length: (b.max ?? 5) - (b.min ?? 1) + 1 }, (_, i) => String(i + (b.min ?? 1))) : b.options ?? [])
  const num = (v: string) => (v === '' ? undefined : +v), tick = (list: string[], x: string) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x])
  return <div className="question-form">
    <Long label={f.type === 'step' ? t('Title of the step') : t('Question')} rows={2} value={f.label} onChange={(label) => change({ label })} />
    <div className="two"><Select label={t('Type')} value={f.type} onChange={(type) => change({ type: type as QuestionType, ...(CHOICE.includes(type as QuestionType) && !options.length ? { options: [t('Option {n}', { n: 1 })] } : {}), correct: undefined, points: undefined })} options={QUESTION_TYPES.filter((k) => !simple || k !== 'step').map((k) => [k, names[k]])} />{f.type !== 'step' && <div className="field end-align"><Toggle label={t('Required')} value={!!f.required} onChange={(required) => change({ required })} /></div>}</div>
    <Long label={t('Help')} rows={2} value={f.help ?? ''} placeholder={t('Optional. You can use Markdown.')} onChange={(help) => change({ help: help || undefined })} />
    {choice && <fieldset className="field"><legend>{t('Options')}</legend>{options.map((o, i) => <div className="row" key={i}><input aria-label={t('Option {n}', { n: i + 1 })} value={o} maxLength={200} onChange={(e) => change({ options: options.map((x, j) => (j === i ? e.target.value : x)), correct: f.correct?.map((x) => (x === o ? e.target.value : x)) })} />
      {f.correct && <IconButton label={t('Right answer')} aria-pressed={f.correct.includes(o)} onClick={() => change({ correct: tick(f.correct!, o) })}><Check size={18} /></IconButton>}<IconButton label={t('Remove')} disabled={options.length < 2} onClick={() => change({ options: options.filter((_, j) => j !== i), correct: f.correct?.filter((x) => x !== o) })}><X size={16} /></IconButton></div>)}<Button small onClick={() => change({ options: [...options, t('Option {n}', { n: options.length + 1 })] })}><Plus size={15} />{t('Add option')}</Button></fieldset>}
    {(f.type === 'short' || f.type === 'long') && <div className="two"><Text label={t('Fewest characters')} type="number" min={0} value={f.min ?? ''} onChange={(v) => change({ min: num(v) })} /><Text label={t('Most characters')} type="number" min={1} value={f.max ?? ''} onChange={(v) => change({ max: num(v) })} /></div>}
    {(f.type === 'number' || f.type === 'scale') && <div className="two"><Text label={t('From')} type="number" value={f.min ?? ''} onChange={(v) => change({ min: num(v) })} /><Text label={t('To')} type="number" max={f.type === 'scale' ? 10 : undefined} value={f.max ?? ''} onChange={(v) => change({ max: num(v) })} /></div>}
    {!simple && (choice || f.type === 'short' || f.type === 'number') && <><Toggle label={t('Grade this question')} value={!!f.correct} onChange={(on) => change(on ? { correct: [], points: 1 } : { correct: undefined, points: undefined })} />{f.correct && <div className="two"><Text label={t('Points')} type="number" min={0} value={f.points ?? 1} onChange={(v) => change({ points: num(v) ?? 0 })} />{choice ? <p className="muted end-align">{t('Tick the right options above.')}</p> : <Text label={t('Right answers, separated by commas')} value={f.correct.join(', ')} onChange={(v) => change({ correct: v.split(',').map((x) => x.trimStart()) })} />}</div>}</>}
    {before.length > 0 && <div className="field"><Select label={t('Show it')} value={f.showIf?.id ?? ''} onChange={(id) => change({ showIf: id ? { id, values: [] } : undefined })} options={[['', t('Always')], ...before.map((b): [string, string] => [b.id, t('Depending on "{name}"', { name: b.label.slice(0, 60) })])]} />{source && <div className="chips">{answersOf(source).map((o) => <button type="button" key={o} aria-pressed={f.showIf!.values.includes(o)} onClick={() => change({ showIf: { id: source.id, values: tick(f.showIf!.values, o) } })}>{source.type === 'agree' ? t('Ticked') : o}</button>)}</div>}</div>}
    <div className="row between"><Button small kind="danger" onClick={remove}><Trash2 size={15} />{t('Delete')}</Button><Button small onClick={copy}><Copy size={15} />{t('Duplicate')}</Button></div>
  </div>
}

// ---------- Options ----------
function Options({ form, set, gone }: { form: Form; set: (f: Form) => void; gone: () => void }) {
  const { ws, send, can } = useWs(), s = form.settings, put = (x: Partial<Form['settings']>) => set({ ...form, settings: { ...s, ...x } }), total = form.fields.reduce((a, f) => a + (f.correct?.length ? f.points ?? 0 : 0), 0)
  return <>
    <section className="box"><Text label={t('Name')} value={form.name} maxLength={80} onChange={(name) => set({ ...form, name })} /><Text label={t('Address')} hint={`${location.origin}/f/${ws.id}/${form.slug}`} value={form.slug} maxLength={40} onChange={(slug) => set({ ...form, slug })} /></section>
    <section className="box"><h2 className="small-title">{t('Who can answer')}</h2><Select label={t('People')} value={s.who} onChange={(who) => put({ who: who as 'anyone' })} options={[['anyone', t('Anyone with a Roblox account')], ['group', t('Members of the Roblox group')], ['staff', t('Only the staff')], ['anonymous', t('Anyone, without a name')]]} hint={s.who === 'anonymous' ? t('Nobody signs in, so you can not know who answered or limit how many times.') : undefined} />
      {s.who === 'staff' && <RolePicker label={t('Which part of the staff')} roles={ws.roles} value={s.audience} onChange={(audience) => put({ audience })} />}
      {s.who !== 'anonymous' && <><Toggle label={t('Only one answer per person')} value={s.once} onChange={(once) => put({ once })} />{!s.once && <Text label={t('Days to wait before trying again')} type="number" min={0} value={s.cooldown} onChange={(v) => put({ cooldown: +v })} />}</>}
      <div className="two"><Text label={t('Last day')} type="date" value={s.closes} onChange={(closes) => put({ closes })} /><Text label={t('Most answers')} hint={t('0 means no limit.')} type="number" min={0} value={s.max} onChange={(v) => put({ max: +v })} /></div></section>
    <section className="box"><h2 className="small-title">{t('Review')}</h2><RolePicker label={t('Who reviews')} none={t('Only who can review every form')} roles={ws.roles} value={s.reviewers} onChange={(reviewers) => put({ reviewers })} />
      {can('staff.rank') && s.who !== 'anonymous' && <Select label={t('Rank to give when accepting')} hint={t('Reviewers can give this rank even if they can not change ranks elsewhere.')} value={s.acceptRole} onChange={(acceptRole) => put({ acceptRole })} options={[['', t('None')], ...ws.roles.filter((r) => r.rank <= ws.me.maxRank || r.id === s.acceptRole).map((r): [string, string] => [r.id, r.name])]} />}
      {total > 0 && <><Text label={t('Points to pass, out of {n}', { n: total })} type="number" min={0} max={total} value={s.pass} onChange={(v) => put({ pass: +v })} /><Toggle label={t('Decline on its own whoever does not pass')} value={s.autoDeny} onChange={(autoDeny) => put({ autoDeny })} /></>}</section>
    <section className="box"><h2 className="small-title">{t('Texts')}</h2><Text label={t('Button')} value={s.button} maxLength={40} placeholder={t('Send')} onChange={(button) => put({ button })} /><Long label={t('After sending')} rows={2} value={s.thanks} placeholder={t('Thank you. We have received your answers.')} onChange={(thanks) => put({ thanks })} /></section>
    <Button kind="danger" onClick={async () => { if (!(await ask(t('Delete this form and all its answers? This cannot be undone.')))) return; await send(`/forms/${form.id}`, 'DELETE'); refreshAll(); gone() }}>{t('Delete form')}</Button>
  </>
}

// ---------- Answers ----------
const said = (f: Question, a: string | string[] | undefined) => (a === undefined ? '' : Array.isArray(a) ? a.join(', ') : f.type === 'agree' ? t('Yes') : f.type === 'date' ? isoDate(a) : a)
function Inbox({ id, name }: { id: string; name: string }) {
  const { send } = useWs(), [status, setStatus] = useState('pending'), [open, set] = useState<string | null>(null), data = useData<Submission[]>(`/forms/${id}/submissions?status=${status}`)
  const csv = async () => {
    const rows = await send<(Submission & { answers: Answers; fields: Question[] })[]>(`/forms/${id}/submissions?status=all`), cols = new Map<string, string>()
    for (const r of rows) for (const f of r.fields) if (f.type !== 'step') cols.set(f.id, f.label)
    // A leading = + - @ would run as a formula in a spreadsheet.
    const cell = (x: unknown) => { const s = String(x ?? ''); return `"${(/^[=+\-@\t\r]/.test(s) ? "'" + s : s).replaceAll('"', '""')}"` }
    const text = [[t('Date'), t('Who'), t('Status'), t('Points'), ...cols.values()], ...rows.map((r) => [new Date(r.at).toISOString(), r.person?.username ?? '', r.status, r.score ?? '', ...[...cols.keys()].map((k) => { const f = r.fields.find((x) => x.id === k); return f ? said(f, r.answers[k]) : '' })])].map((x) => x.map(cell).join(',')).join('\r\n')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['\ufeff' + text], { type: 'text/csv' })); a.download = `${name}.csv`; a.click(); URL.revokeObjectURL(a.href)
  }
  return <><div className="row between wrap"><Segments label={t('Status')} value={status} onChange={setStatus} options={[['pending', t('Pending')], ['accepted', t('Accepted')], ['denied', t('Declined')]]} /><Button small onClick={csv}><Download size={15} />{t('Download as CSV')}</Button></div>
    <Load from={data}>{(d) => d.length ? <ul className="docs answers">{d.map((s) => <li key={s.id}><button type="button" onClick={() => set(s.id)}>{s.person ? <Who p={s.person} sub={[s.role, ago(s.at)].filter(Boolean).join(', ')} /> : <span><b>{t('Anonymous')}</b> <small>{ago(s.at)}</small></span>}</button>{s.score !== null && <span className="tag">{s.score}/{s.total}</span>}{(s.up > 0 || s.down > 0) && <small className="row"><ThumbsUp size={14} />{s.up}<ThumbsDown size={14} />{s.down}</small>}</li>)}</ul> : <Empty>{status === 'pending' ? t('Nothing to review.') : t('Nothing here yet.')}</Empty>}</Load>
    {open && <Answer form={id} id={open} onClose={() => set(null)} next={() => { const l = data.data ?? [], n = l[l.findIndex((x) => x.id === open) + 1]; set(n?.id ?? null) }} />}</>
}
type FullAnswer = Submission & { reply: string; reviewer: string; decidedAt: number | null; fields: Question[]; answers: Answers; pass: number; acceptRole: string; own: boolean; others: { id: string; status: string; at: number }[]; notes: { id: string; person: Person; body: string; at: number }[] }
function Answer({ form, id, onClose, next }: { form: string; id: string; onClose: () => void; next: () => void }) {
  const { send, can } = useWs(), path = `/forms/${form}/submissions/${id}`, data = useData<FullAnswer>(path), [reply, setReply] = useState(''), [note, setNote] = useState(''), [rank, setRank] = useState(true)
  useEffect(() => { setReply(''); setNote(''); setRank(true) }, [id])
  const states: Record<string, string> = { pending: t('Pending'), accepted: t('Accepted'), denied: t('Declined') }
  return <Dialog wide title={data.data ? data.data.person?.displayName ?? t('Anonymous') : ''} onClose={onClose}><Load from={data}>{(s) => {
    const decide = async (status: string) => { const { ranked } = await send(path + '/decide', 'POST', { status, reply, rank: rank && !!s.acceptRole }); refreshAll(); toast(ranked ? t('Accepted, and now {name}', { name: ranked }) : states[status]); if (status !== 'pending') next() }
    const vote = async (v: number) => { await send(path + '/vote', 'POST', { value: s.myVote === v ? 0 : v }); refreshAll() }
    return <><div className="row between wrap">{s.person ? <Who p={s.person} size={44} sub={['@' + s.person.username, s.role].filter(Boolean).join(', ')} /> : <span />}<div className="row"><span className={`tag ${s.status}`}>{states[s.status]}</span>{s.score !== null && <span className={`tag ${s.pass ? (s.score >= s.pass ? 'approved' : 'denied') : ''}`}>{t('{a} of {b} points', { a: s.score, b: s.total! })}</span>}{s.person && <a className="btn soft small" href={`https://www.roblox.com/users/${s.person.id}/profile`} target="_blank" rel="noopener noreferrer">{t('Open in Roblox')}</a>}</div></div>
      <small>{shortDate(s.at)}{s.others.length > 0 && '. ' + t('Answered before: {n}', { n: number(s.others.length) }) + ` (${s.others.map((o) => states[o.status].toLowerCase()).join(', ')})`}</small>
      <dl className="said">{visible(s.fields, s.answers).map((f) => f.type === 'step' ? <h3 key={f.id}>{f.label}</h3> : <div key={f.id}><dt>{f.label}</dt><dd>{f.type === 'link' && s.answers[f.id] ? <a href={String(s.answers[f.id])} target="_blank" rel="noopener noreferrer nofollow">{String(s.answers[f.id])}</a> : said(f, s.answers[f.id]) || <span className="muted">{t('No answer')}</span>}{!!f.correct?.length && !!f.points && <small>{t('Right: {name}', { name: f.correct.join(', ') })}</small>}</dd></div>)}</dl>
      {s.own ? <p className="muted">{t('Someone else has to review your own answers.')}</p> : <>
        <section><h2 className="small-title">{t('What the team thinks')}</h2><div className="row"><button type="button" className="vote" aria-pressed={s.myVote === 1} aria-label={t('In favor')} onClick={() => vote(1)}><ThumbsUp size={16} />{s.up}</button><button type="button" className="vote" aria-pressed={s.myVote === -1} aria-label={t('Against')} onClick={() => vote(-1)}><ThumbsDown size={16} />{s.down}</button></div>
          {s.notes.length > 0 && <ul className="log">{s.notes.map((n) => <li key={n.id}><div>{n.body}<small>{t('{who}, {when}', { who: n.person.displayName, when: ago(n.at) })}</small></div></li>)}</ul>}
          <form className="row" onSubmit={(e) => e.preventDefault()}><input aria-label={t('Note for the team')} placeholder={t('Note for the team')} value={note} onChange={(e) => setNote(e.target.value)} /><Button type="submit" disabled={!note.trim()} onClick={async () => { await send(path + '/notes', 'POST', { body: note }); setNote(''); refreshAll() }}>{t('Add')}</Button></form></section>
        {s.status === 'pending' ? <section className="sign">{s.person && <Long label={t('Message for {name}', { name: s.person.displayName })} hint={t('They will see it on the page of the form.')} rows={2} value={reply} onChange={setReply} />}{s.acceptRole && s.person && <Toggle label={t('If accepted, give the rank {name}', { name: s.acceptRole })} value={rank} onChange={setRank} />}<div className="row end"><Button kind="danger" onClick={() => decide('denied')}>{t('Decline')}</Button><Button kind="main" onClick={() => decide('accepted')}>{t('Accept')}</Button></div></section>
          : <section className="sign"><p>{s.reviewer ? t('{who}, {when}', { who: s.reviewer, when: s.decidedAt ? ago(s.decidedAt) : '' }) : t('Decided on its own by points.')}</p>{s.reply && <p>{s.reply}</p>}<Button small onClick={() => decide('pending')}>{t('Review again')}</Button></section>}</>}
      {can('forms.manage') && <Button kind="danger" small onClick={async () => { if (!(await ask(t('Delete these answers? This cannot be undone.')))) return; await send(path, 'DELETE'); refreshAll(); onClose() }}><Trash2 size={15} />{t('Delete answers')}</Button>}</>
  }}</Load></Dialog>
}

// ---------- The page people open ----------
export function PublicForm({ wid, slug, boot, reboot }: { wid: string; slug: string; boot: Boot; reboot: () => Promise<void> }) {
  const [data, set] = useState<FormData_ | null>(null), [error, setError] = useState('')
  const load = async () => { try { const d = await call<FormData_>(`/forms/${wid}/${slug}`); await loadLang(d.company.language); setLang(d.company.language); loadFonts(d.company.fonts); applyTheme(d.company.theme); document.title = d.form?.name ?? d.company.name; set(d) } catch (e) { setError((e as Error).message) } }
  useEffect(() => { load() }, [wid, slug])
  // Blocks expect a company around them. Outside, it only has the public parts.
  const ctx = useMemo<WsContext | null>(() => data && { ws: { ...data.company, pages: [], roles: [], teams: [], collections: [], sessionTypes: [], me: { ...(data.user ?? { id: 0, username: '', displayName: '', avatar: '' }), roles: [], tokens: [], perms: [], rank: 0, maxRank: 0, roleName: '', isOwner: false } } as unknown as WsData, reload: load, can: () => false, send: async () => { throw new Error('') } }, [data])
  if (error) return <Empty>{error}</Empty>
  if (!data || !ctx) return <Loading />
  const signIn = <SignInForm boot={{ ...boot, needsOwner: false }} next={`/f/${wid}/${slug}`} onDone={async () => { await reboot(); await load() }} />
  const blocks = data.form?.blocks ?? [], hasForm = blocks.some((b) => b.type === 'form')
  return <WsCtx.Provider value={ctx}><FormCtx.Provider value={{ name: data.form?.name ?? '', data, reload: load, signIn }}>
    <main className="content public" style={data.form ? lookStyle(data.form.look) : undefined}>
      {data.form && blocks.length > 0 && <Canvas blocks={blocks} width={data.form.look.width ?? 940} />}
      {!data.form ? <div className="signin-box"><h1>{data.company.name}</h1>{signIn}</div> : !hasForm && <div className="signin-box"><FormView data={data} reload={load} signIn={signIn} /></div>}
      <footer className="muted">{data.company.name}{data.user && <> <button type="button" onClick={async () => { await call('/auth/logout', 'POST'); await reboot(); await load() }}>{t('Sign out')}</button></>}</footer>
    </main></FormCtx.Provider></WsCtx.Provider>
}
