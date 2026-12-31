import { useEffect, useState } from 'react'
import { ChevronDown, Copy, Eye, EyeOff, ImagePlus, Trash2 } from 'lucide-react'
import { QUESTION_TYPES, type Question } from '../../shared/forms.ts'
import { EMPTY_FRAME, EMPTY_MINI, MINI, MINI_IDS, ready, type MiniField, type MiniForm, type MiniFrame, type MiniId, type MiniPic } from '../../shared/mini.ts'
import { SampleCtx, useWs } from './api.ts'
import { NoticeForm } from './blocks/work.tsx'
import { SessionForm } from './Sessions.tsx'
import { PostForm } from './blocks/team.tsx'
import { blankQuestion, QuestionForm, typeNames } from './Forms.tsx'
import { t } from './i18n.ts'
import { ProposalForm, SanctionForm } from './Discipline.tsx'
import { PicsCtx } from './Mini.tsx'
import { AddMinutes } from './Minutes.tsx'
import { WriteEntry } from './Person.tsx'
import { uid } from './sections.ts'
import { ask, Button, Fold, FontField, IconButton, ImageField, Library, Long, MaybeColor, Reorder, Segments, Slider, Text, Toggle, toast } from './ui.tsx'

const none = () => {}
function Look({ id, form }: { id: MiniId; form: MiniForm }) {
  const { ws } = useWs()
  return <SampleCtx.Provider value>{{ minutes: <AddMinutes preview={form} onClose={none} />, notice: <NoticeForm preview={form} onClose={none} />, session: <SessionForm preview={form} start={{}} onClose={none} />, post: <PostForm preview={form} onClose={none} />, history: <WriteEntry preview={form} p={ws.me} onClose={none} />, promotion: <ProposalForm preview={form} p={ws.me} onClose={none} />, sanction: <SanctionForm preview={form} p={ws.me} onClose={none} /> }[id]}</SampleCtx.Provider>
}

export function MiniSettings() {
  const [id, set] = useState<MiniId>(() => MINI_IDS.find((x) => x === location.hash.slice(1)) ?? 'minutes'), { ws } = useWs(), [dirty, setDirty] = useState(false)
  const pick = async (x: MiniId) => { if (x === id || (dirty && !(await ask(t('Your changes to this form are not saved.'), t('Leave without saving'))))) return; setDirty(false); set(x); history.replaceState(history.state, '', '#' + x) }
  return <><p>{t('The small windows people fill in every day. Change their texts, colors and order, hide what you don’t need and add your own questions.')}</p>
    <div className="chips" role="group" aria-label={t('Forms')}>{MINI_IDS.map((x) => <button type="button" key={x} aria-pressed={x === id} onClick={() => pick(x)}>{t(MINI[x].name)}{ws.dialogs[x] && <i className="dot" title={t('Customized')} />}</button>)}</div>
    <Edit key={id} id={id} onDirty={setDirty} /></>
}

function Edit({ id, onDirty }: { id: MiniId; onDirty: (d: boolean) => void }) {
  const { ws, send, reload } = useWs(), saved = ws.dialogs[id] ?? EMPTY_MINI, [v, setV] = useState(saved), [open, setOpen] = useState<string | null>(null), [pic, setPic] = useState(''), [hold, setHold] = useState<[number, number] | null>(null), [library, setLibrary] = useState<'' | 'new' | 'swap'>('')
  const set = (x: MiniForm) => { setV(x); onDirty(JSON.stringify(x) !== JSON.stringify(saved)) }, dirty = JSON.stringify(v) !== JSON.stringify(saved), names = typeNames(), base = MINI[id], m = ready(id, v, t)
  useEffect(() => { setV(saved); onDirty(false) }, [JSON.stringify(saved)])
  // Once something is touched the whole list is kept, so the order is the one on screen.
  const fields = m.fields.map((f): MiniField => v.fields.find((x) => x.id === f.id) ?? { id: f.id })
  const put = (next: MiniField[]) => set({ ...v, fields: next }), change = (fid: string, x: Partial<MiniField>) => put(fields.map((f) => (f.id === fid ? { ...f, ...x } : f)))
  const ask1 = (fid: string, x: Partial<Question>) => put(fields.map((f) => (f.id === fid ? { ...f, q: { ...f.q!, ...x } } : f)))
  const pics = v.pics ?? [], frame = v.frame ?? EMPTY_FRAME, now = pics.find((p) => p.id === pic), paint = (x: Partial<MiniFrame>) => set({ ...v, frame: { ...frame, ...x } })
  const move = (pid: string, x: Partial<MiniPic>) => set({ ...v, pics: pics.map((p) => (p.id === pid ? { ...p, ...x } : p)) })
  const choose = async (url: string) => {
    const img = new Image(); img.src = url
    await img.decode().catch(() => {})
    const ratio = img.naturalWidth ? img.naturalHeight / img.naturalWidth : 1
    if (library === 'swap' && now) move(now.id, { url, ratio })
    else { const id = uid(), w = ratio > 1 ? 30 : 80; setPic(id); set({ ...v, pics: [...pics, { id, url, side: 'top', x: 50, y: 10, w, ratio, turn: 0 }], frame: pics.length ? frame : { ...frame, space: Math.max(frame.space, 8) } }) }
    setLibrary('')
  }
  const everywhere = async () => {
    if (!(await ask(t('The colors, the frame and the images of this form are put on all the others too. Their texts and fields do not change.'), t('Use it in all'), true))) return
    for (const x of MINI_IDS) await send(`/dialogs/${x}`, 'PUT', { form: { ...(x === id ? v : ws.dialogs[x] ?? EMPTY_MINI), color: v.color, frame: v.frame, pics: v.pics } })
    await reload(); toast(t('Saved'))
  }
  const save = async () => { await send(`/dialogs/${id}`, 'PUT', { form: v }); await reload(); onDirty(false); toast(t('Saved')) }
  return <div className="mini-edit"><div className="mini-controls">
    <section className="box"><Text label={t('Title')} value={v.title} maxLength={120} placeholder={t(base.title)} hint={base.title.includes('{name}') ? t('{name} becomes the name of the person.', { name: '{name}' }) : undefined} onChange={(title) => set({ ...v, title })} />
      <Long label={t('Text above the fields')} rows={2} value={v.text} placeholder={t('Optional. You can use Markdown.')} onChange={(text) => set({ ...v, text })} />
      <div className="two"><Text label={t('Button')} value={v.button} maxLength={40} placeholder={t(base.button)} onChange={(button) => set({ ...v, button })} /><Text label={t('Message when it is done')} value={v.done} maxLength={120} placeholder={t(base.done)} onChange={(done) => set({ ...v, done })} /></div>
      <MaybeColor label={t('Color')} value={v.color || undefined} fallback={ws.theme.accent} onChange={(color) => set({ ...v, color })} /><ImageField label={t('Cover image')} value={v.image} onChange={(image) => set({ ...v, image })} /></section>
    <section className="box"><h2 className="small-title">{t('Images around the form')}</h2><p>{t('They can stick out of the form, like a crown or some leaves on top. Drag them on the preview. PNG or WebP with a transparent background work best.')}</p>
      <div className="pic-list">{pics.map((p, i) => <button type="button" key={p.id} aria-pressed={p.id === pic} aria-label={t('Image {n}', { n: i + 1 })} onClick={() => setPic(p.id === pic ? '' : p.id)}><img src={p.url} alt="" /></button>)}{pics.length < 12 && <button type="button" className="add" onClick={() => setLibrary('new')}><ImagePlus size={20} />{t('Add image')}</button>}</div>
      {now && <><Segments label={t('Moves with')} value={now.side} onChange={(side) => move(now.id, { side: side as 'top' })} options={[['top', t('The top')], ['bottom', t('The bottom')]]} />
        <Slider label={t('Size')} min={3} max={160} unit="%" value={Math.round(now.w)} onChange={(w) => move(now.id, { w })} /><div className="two"><Slider label={t('Left and right')} min={-20} max={120} value={Math.round(now.x)} onChange={(x) => move(now.id, { x })} /><Slider label={t('How far it goes in')} min={-30} max={100} value={Math.round(now.y)} onChange={(y) => move(now.id, { y })} /></div>
        <Slider label={t('Rotation')} min={-180} max={180} unit="°" value={Math.round(now.turn)} onChange={(turn) => move(now.id, { turn })} />
        <div className="two"><Toggle label={t('Behind the form')} value={!!now.behind} onChange={(behind) => move(now.id, { behind })} /><Toggle label={t('Mirrored')} value={!!now.flip} onChange={(flip) => move(now.id, { flip })} /></div>
        <div className="row wrap"><Button small onClick={() => setLibrary('swap')}>{t('Change image')}</Button><Button small disabled={pics.length >= 12} onClick={() => { const n = { ...now, id: uid(), x: Math.min(140, now.x + 8) }; set({ ...v, pics: [...pics, n] }); setPic(n.id) }}><Copy size={15} />{t('Duplicate')}</Button><Button small kind="danger" onClick={() => { set({ ...v, pics: pics.filter((p) => p !== now) }); setPic('') }}><Trash2 size={15} />{t('Delete')}</Button></div></>}
      {library && <Library onClose={() => setLibrary('')} onPick={(url) => { choose(url) }} />}</section>
    <section className="box"><h2 className="small-title">{t('Frame')}</h2>
      <div className="maybe-grid"><MaybeColor label={t('Background')} value={frame.bg} fallback="#FFF9EE" onChange={(bg) => paint({ bg })} /><MaybeColor label={t('Text')} value={frame.ink} fallback="#2A130C" onChange={(ink) => paint({ ink })} /><MaybeColor label={t('Boxes')} value={frame.box} fallback="#FFFFFF" onChange={(box) => paint({ box })} />
        <MaybeColor label={t('Border')} value={frame.border} fallback="#F5911E" onChange={(border) => paint({ border, borderW: border && !frame.borderW ? 5 : frame.borderW })} /><MaybeColor label={t('Outer line')} value={frame.outline} fallback="#1B0F0A" onChange={(outline) => paint({ outline, outlineW: outline && !frame.outlineW ? 4 : frame.outlineW })} /></div>
      <div className="two"><Slider label={t('Border width')} min={0} max={16} unit=" px" value={frame.borderW} onChange={(borderW) => paint({ borderW })} /><Slider label={t('Outer line width')} min={0} max={16} unit=" px" value={frame.outlineW} onChange={(outlineW) => paint({ outlineW })} /></div>
      <div className="two"><Slider label={t('Corners')} min={0} max={60} unit=" px" value={frame.radius < 0 ? 18 : frame.radius} onChange={(radius) => paint({ radius })} /><Slider label={t('Space above the title')} min={0} max={60} value={frame.space} onChange={(space) => paint({ space })} /></div>
      <FontField label={t('Font')} inherit value={frame.font} onChange={(font) => paint({ font })} />
      <div><Button small onClick={everywhere}>{t('Use this look in all the small forms')}</Button></div></section>
    <h2 className="small-title">{t('Fields')}</h2>
    <Reorder items={m.fields.map((f) => ({ key: f.id, f }))} onChange={(x) => put(x.map(({ key }) => fields.find((f) => f.id === key)!))}>{({ f }, i) => { const raw = fields.find((x) => x.id === f.id)!, o = f.own
      return <div className={`question ${f.hidden ? 'gone' : ''}`}><div className="row"><button type="button" className="question-top" aria-expanded={open === f.id} onClick={() => setOpen(open === f.id ? null : f.id)}><span><b>{f.label || t('Untitled question')}</b><small>{[f.q ? names[f.q.type] : '', f.q ? t('Yours') : '', f.hidden ? t('Hidden') : (f.q || o?.text) && f.required ? t('Required') : ''].filter(Boolean).join(', ')}</small></span><ChevronDown size={18} /></button>
        {o?.hide && <IconButton label={f.hidden ? t('Show') : t('Hide')} onClick={() => change(f.id, { hidden: !f.hidden || undefined })}>{f.hidden ? <EyeOff size={17} /> : <Eye size={17} />}</IconButton>}</div>
        {open === f.id && (f.q ? <><QuestionForm simple f={f.q} before={m.fields.slice(0, i).flatMap((x) => (x.q && ['one', 'many', 'list', 'scale', 'agree'].includes(x.q.type) ? [x.q] : []))} names={names} change={(x) => ask1(f.id, x)} copy={() => { const q = { ...f.q!, id: blankQuestion('short', names).id }, at = fields.findIndex((x) => x.id === f.id); put(fields.toSpliced(at + 1, 0, { ...raw, id: q.id, q })); setOpen(q.id) }}
            remove={() => put(fields.filter((x) => x.id !== f.id).map((x) => (x.q?.showIf?.id === f.id ? { ...x, q: { ...x.q, showIf: undefined } } : x)))} /><Toggle label={t('Half the width')} value={f.half} onChange={(half) => change(f.id, { half })} /></>
          : <div className="question-form"><Text label={t('Name')} value={raw.label ?? ''} maxLength={120} placeholder={t(o!.label)} onChange={(label) => change(f.id, { label: label || undefined })} />
            {(o!.text || o!.help) && <Text label={t('Help')} value={f.help} maxLength={400} onChange={(help) => change(f.id, { help })} />}
            {o!.text && !f.options.length && <Text label={t('Example inside the box')} value={f.placeholder} maxLength={200} onChange={(placeholder) => change(f.id, { placeholder })} />}
            {o!.text && id !== 'post' && <Choices label={t('Options to choose from')} hint={t('One per line. Leave it empty so people write freely.')} value={f.options} onChange={(options) => change(f.id, { options })} />}
            {o!.options && <Choices label={t('Minutes')} hint={t('One per line.')} value={f.options} onChange={(options) => change(f.id, { options: options.map((x) => String(Math.round(+x))).filter((x) => +x >= 1 && +x <= 1440).slice(0, 12) })} />}
            {o!.text && !o!.fixed && <Toggle label={t('Required')} value={f.required} onChange={(required) => change(f.id, { required })} />}
            <Toggle label={t('Half the width')} value={f.half} onChange={(half) => change(f.id, { half })} /></div>)}</div> }}</Reorder>
    <section className="box"><h2 className="small-title">{t('Add a question')}</h2><div className="chips">{QUESTION_TYPES.filter((k) => k !== 'step').map((k) => <button type="button" key={k} onClick={() => { const q = { ...blankQuestion(k, names), required: false }; put([...fields, { id: q.id, q }]); setOpen(q.id) }}>{names[k]}</button>)}</div><small className="muted">{t('Answers are saved with each {thing} and shown next to it.', { thing: t(THING[id]) })}</small></section>
    {ws.dialogs[id] && <Fold title={t('Start again')}><p>{t('The form goes back to how it came. What people already answered is kept.')}</p><div><Button kind="danger" onClick={async () => { if (!(await ask(t('Go back to the original form?'), t('Go back')))) return; await send(`/dialogs/${id}`, 'PUT', { form: null }); await reload(); setV(EMPTY_MINI); onDirty(false) }}>{t('Go back to the original')}</Button></div></Fold>}
    {dirty && <div className="save-bar"><span>{t('You have unsaved changes')}</span><Button kind="quiet" onClick={() => { set(saved); setOpen(null) }}>{t('Discard')}</Button><Button kind="main" onClick={save}>{t('Save changes')}</Button></div>}
  </div><aside className="mini-look" aria-label={t('How it looks')}><PicsCtx.Provider value={{ on: pic, pick: setPic, move, hold, setHold }}><Look id={id} form={v} /></PicsCtx.Provider></aside></div>
}
const THING: Record<MiniId, string> = { minutes: 'visit', notice: 'request', session: 'session', post: 'post', history: 'note', promotion: 'proposal', sanction: 'sanction' }

function Choices({ label, hint, value, onChange }: { label: string; hint: string; value: string[]; onChange: (v: string[]) => void }) {
  const [text, set] = useState(value.join('\n'))
  return <Long label={label} hint={hint} rows={3} value={text} onChange={(x) => { set(x); onChange([...new Set(x.split('\n').map((s) => s.trim().slice(0, 200)).filter(Boolean))].slice(0, 40)) }} />
}
