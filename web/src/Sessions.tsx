// Sessions: the list and the week, one of them with its spots and who came, and the form to schedule them.
import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight, Pencil, Plus, Repeat as Again, Trash2 } from 'lucide-react'
import type { Attendance, Came, Claim, Repeat, Session, SessionTemplate } from '../../shared/sessions.ts'
import type { Person } from '../../shared/types.ts'
import { refreshAll, useData, useWs } from './api.ts'
import { Load, Panel, Who, WhoLink, type BlockProps } from './blocks/kit.tsx'
import { clock, duration, isoDate, longDate, shortDate, t } from './i18n.ts'
import { Extras, Mini, MiniText, type MiniProps } from './Mini.tsx'
import { samples } from './sample.ts'
import { ask, Button, Dialog, Empty, IconButton, Select, Text, toast } from './ui.tsx'

export type SessionSetup = { attendance: Attendance; games: { id: string; name: string }[]; templates: SessionTemplate[] }
const monday = (shift: number) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + shift * 7); return d }
const plus = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
/** 0 is Monday. */
const dayName = (i: number, weekday: 'long' | 'short' = 'long') => new Intl.DateTimeFormat(document.documentElement.lang || 'en', { weekday, timeZone: 'UTC' }).format(Date.UTC(2024, 0, 1 + i))
const join = (list: string[]) => new Intl.ListFormat(document.documentElement.lang || 'en').format(list)
const said = (r: Repeat) => { const days = join(r.days.map((d) => dayName(d))), text = r.every === 1 ? t('Every {days}', { days }) : t('Every {n} weeks, on {days}', { n: r.every, days }); return r.until ? `${text}, ${t('until {date}', { date: isoDate(r.until) })}` : text }
export const CAME_SAYS = (): Record<Came, string> => ({ '': t('Not known'), came: t('Came'), late: t('Came late'), absent: t('Didn’t come'), excused: t('Excused') })
export const CAME_TAG: Record<Came, string> = { '': '', came: 'approved', late: 'pending', absent: 'denied', excused: '' }
const over = (s: Session) => s.start + s.minutes * 60_000 < Date.now()

export function SessionsBlock({ block }: BlockProps) {
  const { ws, can } = useWs(), week = block.props.view === 'week'
  const [shift, setShift] = useState(0), [open, setOpen] = useState(''), [form, setForm] = useState(false)
  const from = monday(shift), to = plus(from, 7), data = useData<Session[]>(can('sessions.view') ? `/sessions${week ? `?from=${+from}&to=${+to}` : ''}` : null, samples.sessions(ws.sessionTypes[0]?.id ?? ''))
  if (!can('sessions.view')) return <Panel block={block} title={t('Sessions')}><Empty>{t("Your rank can't see sessions.")}</Empty></Panel>
  const host = can('sessions.host') || can('sessions.manage')
  const card = (s: Session, withDay: boolean) => {
    const y = ws.sessionTypes.find((x) => x.id === s.typeId), total = y?.slots.reduce((a, x) => a + x.count, 0) ?? 0, mine = s.claims.find((k) => k.person.id === ws.me.id), known = s.claims.filter((k) => k.state), came = known.filter((k) => k.state === 'came' || k.state === 'late').length
    const text = over(s) && known.length ? t('{a} of {b} came', { a: came, b: s.claims.length }) : mine ? t('You are in') : s.waiting.some((q) => q.person.id === ws.me.id) ? t('You are waiting for a spot') : t('{a} of {b} spots taken', { a: s.claims.length, b: total })
    return <button type="button" key={s.id} className="session" style={{ '--c': y?.color } as React.CSSProperties} onClick={() => setOpen(s.id)}><b>{s.title || y?.name}</b><span>{withDay && shortDate(s.start) + ', '}{clock(s.start)}{s.repeat && <Again size={13} aria-label={t('It repeats')} />}</span><small>{text}</small></button>
  }
  return (
    <Panel block={block} title={week ? `${shortDate(from)} – ${shortDate(+to - 1)}` : t('Next sessions')} action={<>
      {week && <><IconButton label={t('Previous week')} onClick={() => setShift(shift - 1)}><ChevronLeft size={18} /></IconButton>{shift !== 0 && <Button small kind="quiet" onClick={() => setShift(0)}>{t('Today')}</Button>}<IconButton label={t('Next week')} onClick={() => setShift(shift + 1)}><ChevronRight size={18} /></IconButton></>}
      {host && <Button small kind={week ? 'main' : 'quiet'} onClick={() => setForm(true)}><Plus size={16} />{t('Schedule')}</Button>}</>}>
      <Load from={data}>{(d) => week
        ? <div className="week">{Array.from({ length: 7 }, (_, i) => plus(from, i)).map((day) => { const s = d.filter((x) => x.start >= +day && x.start < +plus(day, 1)); return <div key={+day} className={day.toDateString() === new Date().toDateString() ? 'day today' : 'day'}><h3>{new Intl.DateTimeFormat(document.documentElement.lang || 'en', { weekday: 'short' }).format(day)} <span>{day.getDate()}</span></h3>{s.map((x) => card(x, false))}</div> })}</div>
        : d.length ? <div className="session-list">{d.slice(0, block.props.limit ?? 5).map((s) => card(s, true))}</div> : <Empty>{host ? t('Nothing scheduled. Plan the next one.') : t('Nothing scheduled.')}</Empty>}</Load>
      {open && <SessionDialog id={open} first={data.data?.find((x) => x.id === open)} onClose={() => setOpen('')} />}
      {form && <SessionForm start={{}} onClose={() => setForm(false)} />}
    </Panel>
  )
}

/** For one that repeats: only this one, or all from here on. */
function Which({ title, action, onPick, onClose, danger }: { title: string; action: [string, string]; onPick: (next: boolean) => void; onClose: () => void; danger?: boolean }) {
  return <Dialog title={title} onClose={onClose}><p>{t('This session repeats.')}</p><div className="which"><Button onClick={() => onPick(false)}>{action[0]}</Button><Button kind={danger ? 'danger' : 'main'} onClick={() => onPick(true)}>{action[1]}</Button></div></Dialog>
}

export function SessionDialog({ id, first, onClose }: { id: string; first?: Session; onClose: () => void }) {
  const { ws, can, send } = useWs(), data = useData<Session>(`/sessions/${id}`), s = data.data ?? first, [step, set] = useState<'' | 'edit' | 'next' | 'which' | 'delete' | 'add'>('')
  if (!s) return <Dialog title={t('Session')} onClose={onClose}>{data.error ? <Empty>{data.error}</Empty> : <Load from={data}>{() => null}</Load>}</Dialog>
  const y = ws.sessionTypes.find((x) => x.id === s.typeId), past = over(s), begun = s.start < Date.now(), mayEdit = !ws.me.viewing && (can('sessions.manage') || (s.host.id === ws.me.id && can('sessions.host'))), known = s.claims.some((k) => k.state)
  const act = async (p: Promise<unknown>) => { try { await p } catch (e) { toast((e as Error).message, true) } finally { refreshAll() } }
  const claim = (slot: string | null, wait = false) => act(send(`/sessions/${s.id}/claim`, 'POST', { slot, wait })), mark = (user: number, state: Came, slot = '') => act(send(`/sessions/${s.id}/attendance`, 'PUT', { userId: user, state, slot }))
  const remove = async (next: boolean) => { await act(send(`/sessions/${s.id}${next ? '?scope=next' : ''}`, 'DELETE')); onClose() }
  if (step === 'edit' || step === 'next') return <SessionForm start={s} next={step === 'next'} onClose={onClose} />
  if (step === 'which') return <Which title={t('Edit session')} action={[t('Change only this one'), t('Change this one and the next ones')]} onPick={(next) => set(next ? 'next' : 'edit')} onClose={() => set('')} />
  if (step === 'delete') return <Which danger title={t('Delete session')} action={[t('Delete only this one'), t('Delete this one and the next ones')]} onPick={remove} onClose={() => set('')} />
  const row = (k: Claim) => <li key={k.person.id}><WhoLink p={k.person} size={30} sub={k.minutes !== null ? t('{time} in the game', { time: duration(k.minutes) }) : undefined} />
    {begun && mayEdit && (k.person.id !== ws.me.id || ws.me.isOwner) ? <select aria-label={t('How it went for {name}', { name: k.person.displayName })} className={`came ${CAME_TAG[k.state]}`} value={k.state} onChange={(e) => mark(k.person.id, e.target.value as Came)}>{!k.state && <option value="">{t('Mark')}</option>}{(['came', 'late', 'absent', 'excused'] as const).map((x) => <option key={x} value={x}>{CAME_SAYS()[x]}</option>)}</select> : k.state && <span className={`tag ${CAME_TAG[k.state]}`}>{CAME_SAYS()[k.state]}</span>}{k.by && <small className="muted">{t('Marked by {name}', { name: k.by })}</small>}</li>
  return <Dialog title={s.title || y?.name || t('Session')} onClose={onClose}>
    <p>{longDate(s.start)}, {clock(s.start)}. {duration(s.minutes)}.</p>{s.repeat && <p className="repeats"><Again size={16} aria-hidden />{said(s.repeat)}</p>}<Who p={s.host} sub={t('Host')} /><Extras x={s.extra} />
    {past && s.claims.length > 0 && !known && <p className="muted">{s.checked ? t('The game was not sending activity, so nobody was marked.') : t('Who came shows up here a few minutes after it ends.')}{mayEdit && ` ${t('You can mark it by hand.')}`}</p>}
    {(y?.slots ?? []).map((slot) => {
      const taken = s.claims.filter((k) => k.slot === slot.name), mine = taken.some((k) => k.person.id === ws.me.id), queue = s.waiting.filter((q) => q.slot === slot.name), turn = queue.findIndex((q) => q.person.id === ws.me.id), full = taken.length >= slot.count
      return <section key={slot.name} className="slot"><div className="row between"><h3>{slot.name} <small>{taken.length}/{slot.count}</small></h3>
        {!past && !ws.me.viewing && can('sessions.claim') && s.host.id !== ws.me.id && (mine ? <Button small onClick={() => claim(null)}>{t('Leave')}</Button> : turn >= 0 ? <Button small onClick={() => claim(null)}>{t('Stop waiting')}</Button> : full ? <Button small onClick={() => claim(slot.name, true)}>{t('Join the waiting list')}</Button> : <Button small kind="main" onClick={() => claim(slot.name)}>{t('Claim')}</Button>)}</div>
        {turn >= 0 && <p className="muted">{turn === 0 ? t('You are next. If someone leaves, the spot is yours.') : t('You are number {n} on the waiting list.', { n: turn + 1 })}</p>}
        {begun ? taken.length > 0 && <ul className="came-list">{taken.map(row)}</ul> : <div className="faces">{taken.map((k) => <Who key={k.person.id} p={k.person} size={28} />)}</div>}
        {!past && queue.length > 0 && turn < 0 && <small className="muted">{queue.length === 1 ? t('1 person is waiting') : t('{n} people are waiting', { n: queue.length })}</small>}</section>
    })}
    {/* Spots that were renamed or removed from the type. */}
    {s.claims.some((k) => !y?.slots.some((x) => x.name === k.slot)) && <ul className="came-list">{s.claims.filter((k) => !y?.slots.some((x) => x.name === k.slot)).map(row)}</ul>}
    {begun && mayEdit && (step === 'add' ? <Walk s={s} onPick={(p, slot) => { set(''); void mark(p, 'came', slot) }} /> : <div><Button small kind="quiet" onClick={() => set('add')}><Plus size={16} />{t('Someone else came')}</Button></div>)}
    {mayEdit && <div className="row between"><Button kind="danger" onClick={async () => { if (s.repeat) set('delete'); else if (await ask(t('Delete this session?'))) await remove(false) }}><Trash2 size={16} />{t('Delete')}</Button><Button onClick={() => set(s.repeat && !begun ? 'which' : 'edit')}><Pencil size={16} />{t('Edit')}</Button></div>}
  </Dialog>
}
function Walk({ s, onPick }: { s: Session; onPick: (id: number, slot: string) => void }) {
  const { ws } = useWs(), people = useData<Person[]>('/people').data ?? [], slots = ws.sessionTypes.find((x) => x.id === s.typeId)?.slots ?? [], [slot, set] = useState(slots.at(-1)?.name ?? '')
  return <div className="two"><Select label={t('Who came')} value="" onChange={(id) => id && onPick(+id, slot)} options={[['', t('Choose')], ...people.filter((p) => p.id !== s.host.id && !s.claims.some((k) => k.person.id === p.id)).map((p): [string, string] => [String(p.id), p.displayName])]} />{slots.length > 1 && <Select label={t('Spot')} value={slot} onChange={set} options={slots.map((x) => [x.name, x.name])} />}</div>
}

export function SessionForm({ start, next, onClose, preview }: MiniProps & { start: Partial<Session>; next?: boolean; onClose: () => void }) {
  const { ws, send, can } = useWs(), setup = useData<SessionSetup>(preview ? null : '/session-setup').data
  const at = new Date(start.start ?? Math.ceil(Date.now() / 3600_000) * 3600_000), [when, setWhen] = useState<Repeat | null>(next ? start.repeat ?? null : null), [keep, setKeep] = useState<string | null>(null)
  const [v, set] = useState({ typeId: start.typeId ?? ws.sessionTypes[0]?.id ?? '', title: start.title ?? '', date: at.toLocaleDateString('sv'), time: at.toLocaleTimeString('sv').slice(0, 5), minutes: String(start.minutes ?? 60) })
  if (!ws.sessionTypes.length && !preview) return <Dialog title={t('Schedule')} onClose={onClose}><p>{t('Create a session type first, in Settings.')}</p></Dialog>
  const own = (new Date(v.date + 'T12:00').getDay() + 6) % 7, zone = Intl.DateTimeFormat().resolvedOptions().timeZone !== ws.timezone
  return <Mini id="session" preview={preview} onClose={onClose} title={next ? t('Edit this one and the next ones') : start.id ? t('Edit session') : undefined} start={start.extra} texts={{ title: v.title }} ok={!when || when.days.length > 0}
    onSend={(extra) => send(start.id ? `/sessions/${start.id}${next ? '?scope=next' : ''}` : '/sessions', start.id ? 'PUT' : 'POST', { typeId: v.typeId, title: v.title, start: +new Date(`${v.date}T${v.time}`), minutes: v.minutes, extra, repeat: when, template: keep?.trim() || undefined })} fields={{
      template: (f) => !start.id && !!setup?.templates.length && <Select label={f.label} value="" onChange={(id) => { const x = setup.templates.find((y) => y.id === id); if (x) set({ ...v, typeId: x.typeId, title: x.title, minutes: String(x.minutes) }) }} options={[['', t('None')], ...setup.templates.map((x): [string, string] => [x.id, x.name])]} />,
      type: (f) => <Select label={f.label} value={v.typeId} onChange={(typeId) => set({ ...v, typeId })} options={ws.sessionTypes.map((x) => [x.id, x.name])} />, title: (f) => <MiniText f={f} value={v.title} max={100} onChange={(title) => set({ ...v, title })} />,
      date: (f) => next ? null : <Text label={f.label} type="date" value={v.date} onChange={(date) => set({ ...v, date })} />, time: (f) => <Text label={f.label} type="time" value={v.time} onChange={(time) => set({ ...v, time })} />,
      length: (f) => <Text label={f.label} type="number" min={5} max={1440} value={v.minutes} onChange={(minutes) => set({ ...v, minutes })} />,
      repeat: (f) => start.id && !next ? null : <div className="repeat"><Select label={f.label} value={when ? String(when.every) : ''} onChange={(n) => setWhen(n ? { days: when?.days ?? [own], every: +n, until: when?.until ?? '' } : null)} options={[...(next ? [] : [['', t('It doesn’t repeat')] as [string, string]]), ['1', t('Every week')], ['2', t('Every 2 weeks')], ['4', t('Every 4 weeks')]]} />
        {when && <><fieldset className="field"><legend>{t('On these days')}</legend><div className="chips">{Array.from({ length: 7 }, (_, i) => <button type="button" key={i} aria-pressed={when.days.includes(i)} aria-label={dayName(i)} onClick={() => setWhen({ ...when, days: when.days.includes(i) ? when.days.filter((d) => d !== i) : [...when.days, i].sort() })}>{dayName(i, 'short')}</button>)}</div></fieldset>
          <Text label={`${t('Until')} (${t('optional')})`} type="date" min={v.date as never} value={when.until} onChange={(until) => setWhen({ ...when, until })} /><small className="muted">{t('They are created four weeks ahead, always at the same time.')}{zone && ` ${t('Days follow the time zone of the company: {zone}.', { zone: ws.timezone.replaceAll('_', ' ') })}`}</small></>}
        {!start.id && !preview && (keep === null ? <Button small kind="quiet" onClick={() => setKeep(v.title || ws.sessionTypes.find((x) => x.id === v.typeId)?.name || '')}>{t('Save it as a template too')}</Button> : <Text label={t('Name of the template')} value={keep} maxLength={60} onChange={setKeep} />)}
        {!start.id && (can('sessions.manage') || can('sessions.types')) && !!setup?.templates.length && <details className="templates"><summary>{t('Delete templates')}</summary><ul>{setup.templates.map((x) => <li key={x.id}>{x.name}<IconButton label={t('Delete “{name}”', { name: x.name })} onClick={async () => { await send(`/session-setup/templates/${x.id}`, 'DELETE'); refreshAll() }}><Trash2 size={15} /></IconButton></li>)}</ul></details>}</div> }} />
}
