import { useState } from 'react'
import { Check, ChevronLeft, ChevronRight, ClipboardCheck, Pencil, Plus, Trash2, X } from 'lucide-react'
import type { Person, Quota } from '../../../shared/types.ts'
import { refreshAll, useData, useWs } from '../api.ts'
import { clock, duration, isoDate, longDate, number, shortDate, t } from '../i18n.ts'
import { samples } from '../sample.ts'
import { ask, Avatar, Button, Dialog, Empty, IconButton, Long, RolePicker, Select, Text, toast } from '../ui.tsx'
import type { Extra } from '../../../shared/mini.ts'
import { MarkControl, MarkNote, MarkTeam, type QuotaPerson } from '../Marks.tsx'
import { Extras, Mini, MiniText, type MiniProps } from '../Mini.tsx'
import { Load, Panel, Who, type BlockProps } from './kit.tsx'

// ---------- Quotas ----------
type QuotaRow = Quota & { endsAt: number; people: QuotaPerson[] }
export function QuotasBlock({ block }: BlockProps) {
  const { ws, can } = useWs()
  const everyone = block.props.scope === 'all' && can('activity.all')
  const data = useData<QuotaRow[]>(`/quotas?scope=${everyone ? 'all' : 'mine'}`, samples.quotas())
  const [edit, set] = useState<Partial<Quota> | null>(null), [mark, setMark] = useState(false), team = useData<QuotaRow[]>('/quotas?scope=team', []), left = (team.data ?? []).reduce((n, q) => n + q.people.filter((x) => !x.mark && !x.away).length, 0)
  const show = (q: Quota, n: number) => (q.metric === 'minutes' ? duration(n) : `${number(n)}${q.unit ? ' ' + q.unit : ''}`)
  const bar = (q: QuotaRow, x: QuotaRow['people'][0]) => <span className="meter" role="progressbar" aria-valuenow={x.value} aria-valuemax={q.target} aria-label={q.name}><i className={x.value >= q.target ? 'done' : ''} style={{ width: `${Math.min(100, (x.value / q.target) * 100)}%` }} /></span>
  const note = (q: QuotaRow, x: QuotaRow['people'][0]) => q.metric === 'manual' && !x.mark && !x.away ? t('Not marked yet') : q.metric === 'manual' && q.target === 1 && x.mark && !x.away ? (x.value ? t('Done') : t('Not done')) : x.away ? t('Away, not required') : x.value >= q.target ? t('Done') : t('{a} of {b}', { a: show(q, x.value), b: show(q, q.target) })
  return (
    <Panel block={block} title={everyone ? t('Quotas') : t('My quotas')} action={<span className="row tight">{!!team.data?.length && !ws.me.viewing && <Button small kind={left ? 'soft' : 'quiet'} onClick={() => setMark(true)}><ClipboardCheck size={16} />{left ? t('Mark quotas ({n})', { n: left }) : t('Mark quotas')}</Button>}{can('quotas.manage') && everyone && <Button small kind="quiet" onClick={() => set({})}><Plus size={16} />{t('New quota')}</Button>}</span>}>
      <Load from={data}>{(d) => d.length ? <div className="quotas">{d.map((q) => (
        <section key={q.id}><div className="row between"><div><h3>{q.name}</h3><small>{t('Until {date}', { date: shortDate(q.endsAt - 1) })}</small></div>{can('quotas.manage') && everyone && <IconButton label={t('Edit quota')} onClick={() => set(q)}><Pencil size={16} /></IconButton>}</div>
          {everyone ? <ul className="ranking">{q.people.map((x) => <li key={x.person.id} className={x.canMark ? 'markable' : ''}><Who p={x.person} size={30} />{x.canMark && !ws.me.viewing ? <MarkControl q={q} x={x} /> : <>{bar(q, x)}<b>{note(q, x)}</b></>}</li>)}{!q.people.length && <li className="muted">{t('Nobody has this quota.')}</li>}</ul>
            : (() => { const x = q.people.find((p) => p.person.id === ws.me.id) ?? q.people[0]; return x && <>{bar(q, x)}<p className="quota-note">{note(q, x)}</p>{x.mark && <MarkNote x={x} />}</> })()}
        </section>))}</div> : <Empty>{everyone && can('quotas.manage') ? t('No quotas yet. Create one to set a goal for each rank.') : t('You have no quotas right now.')}</Empty>}</Load>
      {mark && <MarkTeam onClose={() => setMark(false)} />}
      {edit && <QuotaForm start={edit} onClose={() => set(null)} />}
    </Panel>
  )
}
function QuotaForm({ start, onClose }: { start: Partial<Quota>; onClose: () => void }) {
  const { ws, send } = useWs()
  const [v, set] = useState({ name: '', metric: 'minutes', target: 60, period: 'week', unit: '', roles: [] as string[], ...start })
  return <Dialog title={start.id ? t('Edit quota') : t('New quota')} onClose={onClose}>
    <Text label={t('Name')} value={v.name} onChange={(name) => set({ ...v, name })} placeholder={t('Weekly activity')} autoFocus />
    <div className="two"><Select label={t('Goal')} value={v.metric} onChange={(metric) => set({ ...v, metric, target: metric === 'manual' ? 1 : v.metric === 'manual' ? (metric === 'minutes' ? 60 : 1) : v.target })} options={[['minutes', t('Minutes in game')], ['hosted', t('Sessions hosted')], ['attended', t('Sessions attended')], ['manual', t('Marked by hand')]]} />{v.metric === 'manual' ? <Select label={t('How it is marked')} value={v.target === 1 ? 'yes' : 'n'} onChange={(x) => set({ ...v, target: x === 'yes' ? 1 : 5 })} options={[['yes', t('Done or not done')], ['n', t('With a number')]]} /> : <Text label={t('Target')} type="number" min={1} value={v.target} onChange={(x) => set({ ...v, target: +x })} />}</div>
    {v.metric === 'manual' && <>{v.target !== 1 && <div className="two"><Text label={t('Target')} type="number" min={2} value={v.target} onChange={(x) => set({ ...v, target: +x })} /><Text label={t('What is counted')} value={v.unit} maxLength={30} placeholder={t('flights')} onChange={(unit) => set({ ...v, unit })} /></div>}<p className="muted small-text">{t('Each line manager marks their own people. It is chosen in the page of each person, in Reports to. Whoever manages quotas can mark anyone below them.')}</p></>}
    <Select label={t('Repeats')} value={v.period} onChange={(period) => set({ ...v, period })} options={[['week', t('Every week')], ['month', t('Every month')]]} />
    <RolePicker label={t('Who has to reach it')} roles={ws.roles} value={v.roles} onChange={(roles) => set({ ...v, roles })} />
    <div className="row between">{start.id ? <Button kind="danger" onClick={async () => { if (!(await ask(t('Delete this quota?')))) return; await send(`/quotas/${start.id}`, 'DELETE'); refreshAll(); onClose() }}>{t('Delete')}</Button> : <span />}
      <Button kind="main" onClick={async () => { await send(start.id ? `/quotas/${start.id}` : '/quotas', start.id ? 'PUT' : 'POST', v); refreshAll(); toast(t('Quota saved')); onClose() }}>{t('Save quota')}</Button></div>
  </Dialog>
}

// ---------- Time off ----------
type Notice = { note?: string; id: string; person: Person; start: string; end: string; status: string; reason: string; extra?: Extra[] }
export function NoticesBlock({ block }: BlockProps) {
  const { ws, can, send } = useWs()
  const view: string = block.props.view ?? 'mine'
  const blocked = view === 'review' && !can('notices.manage') && !ws.me.leads
  const data = useData<Notice[]>(blocked ? null : `/notices?view=${view}`, samples.notices().filter((n) => view !== 'away' || n.status === 'approved'))
  const [open, set] = useState(false)
  if (blocked) return <Panel block={block} title={t('Requests')}><Empty>{t('Only reviewers see the requests of the team.')}</Empty></Panel>
  const act = async (id: string, status: string) => { await send(`/notices/${id}`, 'PATCH', { status }); refreshAll(); toast(status === 'approved' ? t('Approved') : t('Denied')) }
  const label: Record<string, string> = { pending: t('Pending'), approved: t('Approved'), denied: t('Denied'), revoked: t('Revoked') }, today = new Date().toLocaleDateString('sv')
  const [back, setBack] = useState<Notice | null>(null)
  return (
    <Panel block={block} title={{ mine: t('My time off'), review: t('Requests'), away: t('Who is away') }[view]!} action={view === 'mine' && can('notices.request') && <Button small kind="quiet" onClick={() => set(true)}><Plus size={16} />{t('Request time off')}</Button>}>
      <Load from={data}>{(d) => d.length ? <ul className="log">{d.map((n) => <li key={n.id}><Avatar p={n.person} />
        <div><b>{view === 'mine' ? `${isoDate(n.start)} – ${isoDate(n.end)}` : n.person.displayName}</b><small>{view !== 'mine' && `${isoDate(n.start)} – ${isoDate(n.end)}`}</small>{n.reason && <span>{n.reason}</span>}<RevokeNote n={n} /><Extras x={n.extra} /></div>
        {view === 'review' && n.status === 'pending' ? <div className="row"><Button small onClick={() => act(n.id, 'approved')}><Check size={16} />{t('Approve')}</Button><IconButton label={t('Deny')} onClick={() => act(n.id, 'denied').catch((e) => toast(e.message, true))}><X size={16} /></IconButton></div> : view !== 'away' && <span className={`tag ${n.status}`}>{label[n.status]}</span>}
        {view === 'review' && canRevoke(n, today) && (n.person.id !== ws.me.id || ws.me.isOwner) && !ws.me.viewing && <Button small kind="quiet" onClick={() => setBack(n)}>{t('Revoke')}</Button>}
        {view === 'mine' && <IconButton label={t('Delete request')} onClick={async () => { await send(`/notices/${n.id}`, 'DELETE'); refreshAll() }}><Trash2 size={16} /></IconButton>}</li>)}</ul>
        : <Empty>{{ mine: t("You haven't asked for time off."), review: t('Nothing to review.'), away: t('Everyone is here.') }[view]}</Empty>}</Load>
      {open && <NoticeForm onClose={() => set(false)} />}{back && <RevokeNotice n={back} onClose={() => setBack(null)} />}
    </Panel>
  )
}
/** Approved, and with some of it still ahead. */
export const canRevoke = (n: Pick<Notice, 'status' | 'end'>, today: string) => n.status === 'approved' && n.end >= today
export const RevokeNote = ({ n }: { n: Pick<Notice, 'note'> }) => (n.note ? <span className="muted">{t('Revoked: {why}', { why: n.note })}</span> : null)
export function RevokeNotice({ n, onClose }: { n: Notice; onClose: () => void }) {
  const { send } = useWs(), [note, set] = useState(''), begun = n.start < new Date().toLocaleDateString('sv')
  return <Dialog title={t('Revoke time off')} onClose={onClose}><p>{t('{name} was going to be away {days}.', { name: n.person.displayName, days: `${isoDate(n.start)} – ${isoDate(n.end)}` })} {begun ? t('It stops counting from today. The days already taken stay approved.') : t('It stops counting, and their quotas are required again.')}</p>
    <Long label={`${t('Reason')} (${t('optional')})`} hint={t('They will be told, with this reason.')} rows={3} value={note} onChange={set} />
    <div className="row end"><Button onClick={onClose}>{t('Cancel')}</Button><Button kind="danger" onClick={async () => { await send(`/notices/${n.id}`, 'PATCH', { status: 'revoked', note }); refreshAll(); toast(t('Revoked')); onClose() }}>{t('Revoke')}</Button></div></Dialog>
}
export function NoticeForm({ onClose, preview }: MiniProps & { onClose: () => void }) {
  const { send } = useWs(), today = new Date().toLocaleDateString('sv')
  const [v, set] = useState({ start: today, end: today, reason: '' })
  return <Mini id="notice" preview={preview} onClose={onClose} texts={{ reason: v.reason }} onSend={(extra) => send('/notices', 'POST', { ...v, extra })} fields={{
    start: (f) => <Text label={f.label} type="date" value={v.start} onChange={(start) => set({ ...v, start, end: v.end < start ? start : v.end })} />, end: (f) => <Text label={f.label} type="date" value={v.end} onChange={(end) => set({ ...v, end })} />,
    reason: (f) => <MiniText long f={f} value={v.reason} onChange={(reason) => set({ ...v, reason })} /> }} />
}

// ---------- Sessions ----------
type Session = { id: string; typeId: string; title: string; start: number; minutes: number; extra?: Extra[]; host: Person; claims: { slot: string; person: Person }[] }
const monday = (shift: number) => { const d = new Date(); d.setHours(0, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7) + shift * 7); return d }
const plus = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
export function SessionsBlock({ block }: BlockProps) {
  const { ws, can } = useWs()
  const week = block.props.view === 'week'
  const [shift, setShift] = useState(0), [open, setOpen] = useState<Session | null>(null), [edit, setEdit] = useState<Partial<Session> | null>(null)
  const from = monday(shift), to = plus(from, 7)
  const data = useData<Session[]>(can('sessions.view') ? `/sessions${week ? `?from=${+from}&to=${+to}` : ''}` : null, samples.sessions(ws.sessionTypes[0]?.id ?? ''))
  if (!can('sessions.view')) return <Panel block={block} title={t('Sessions')}><Empty>{t("Your rank can't see sessions.")}</Empty></Panel>
  const type = (s: Session) => ws.sessionTypes.find((x) => x.id === s.typeId)
  const host = can('sessions.host') || can('sessions.manage')
  const card = (s: Session, withDay: boolean) => { const y = type(s), total = y?.slots.reduce((a, x) => a + x.count, 0) ?? 0, mine = s.claims.some((k) => k.person.id === ws.me.id)
    return <button type="button" key={s.id} className="session" style={{ '--c': y?.color } as React.CSSProperties} onClick={() => setOpen(s)}><b>{s.title || y?.name}</b><span>{withDay && shortDate(s.start) + ', '}{clock(s.start)}</span><small>{mine ? t('You are in') : t('{a} of {b} spots taken', { a: s.claims.length, b: total })}</small></button> }
  return (
    <Panel block={block} title={week ? `${shortDate(from)} – ${shortDate(+to - 1)}` : t('Next sessions')} action={<>
      {week && <><IconButton label={t('Previous week')} onClick={() => setShift(shift - 1)}><ChevronLeft size={18} /></IconButton>{shift !== 0 && <Button small kind="quiet" onClick={() => setShift(0)}>{t('Today')}</Button>}<IconButton label={t('Next week')} onClick={() => setShift(shift + 1)}><ChevronRight size={18} /></IconButton></>}
      {host && <Button small kind={week ? 'main' : 'quiet'} onClick={() => setEdit({})}><Plus size={16} />{t('Schedule')}</Button>}</>}>
      <Load from={data}>{(d) => week
        ? <div className="week">{Array.from({ length: 7 }, (_, i) => plus(from, i)).map((day) => { const s = d.filter((x) => x.start >= +day && x.start < +plus(day, 1)); return <div key={+day} className={day.toDateString() === new Date().toDateString() ? 'day today' : 'day'}><h3>{new Intl.DateTimeFormat(document.documentElement.lang || 'en', { weekday: 'short' }).format(day)} <span>{day.getDate()}</span></h3>{s.map((x) => card(x, false))}</div> })}</div>
        : d.length ? <div className="session-list">{d.slice(0, block.props.limit ?? 5).map((s) => card(s, true))}</div> : <Empty>{host ? t('Nothing scheduled. Plan the next one.') : t('Nothing scheduled.')}</Empty>}</Load>
      {open && <SessionDialog s={data.data?.find((x) => x.id === open.id) ?? open} onClose={() => setOpen(null)} onEdit={() => { setEdit(open); setOpen(null) }} />}
      {edit && <SessionForm start={edit} onClose={() => setEdit(null)} />}
    </Panel>
  )
}
function SessionDialog({ s, onClose, onEdit }: { s: Session; onClose: () => void; onEdit: () => void }) {
  const { ws, can, send } = useWs()
  const y = ws.sessionTypes.find((x) => x.id === s.typeId), over = s.start + s.minutes * 60000 < Date.now()
  const claim = async (slot: string | null) => { try { await send(`/sessions/${s.id}/claim`, 'POST', { slot }) } finally { refreshAll() } }
  const mayEdit = can('sessions.manage') || (s.host.id === ws.me.id && can('sessions.host'))
  return <Dialog title={s.title || y?.name || t('Session')} onClose={onClose}>
    <p>{longDate(s.start)}, {clock(s.start)}. {duration(s.minutes)}.</p><Who p={s.host} sub={t('Host')} /><Extras x={s.extra} />
    {y?.slots.map((slot) => { const taken = s.claims.filter((k) => k.slot === slot.name), mine = taken.some((k) => k.person.id === ws.me.id); return <section key={slot.name} className="slot"><div className="row between"><h3>{slot.name} <small>{taken.length}/{slot.count}</small></h3>{!over && can('sessions.claim') && (mine ? <Button small onClick={() => claim(null)}>{t('Leave')}</Button> : <Button small kind="main" disabled={taken.length >= slot.count} onClick={() => claim(slot.name)}>{taken.length >= slot.count ? t('Full') : t('Claim')}</Button>)}</div><div className="faces">{taken.map((k) => <Who key={k.person.id} p={k.person} size={28} />)}</div></section> })}
    {mayEdit && <div className="row between"><Button kind="danger" onClick={async () => { if (!(await ask(t('Delete this session?')))) return; await send(`/sessions/${s.id}`, 'DELETE'); refreshAll(); onClose() }}>{t('Delete')}</Button><Button onClick={onEdit}><Pencil size={16} />{t('Edit')}</Button></div>}
  </Dialog>
}
export function SessionForm({ start, onClose, preview }: MiniProps & { start: Partial<Session>; onClose: () => void }) {
  const { ws, send } = useWs()
  const at = new Date(start.start ?? Math.ceil(Date.now() / 3600_000) * 3600_000)
  const [v, set] = useState({ typeId: start.typeId ?? ws.sessionTypes[0]?.id ?? '', title: start.title ?? '', date: at.toLocaleDateString('sv'), time: at.toLocaleTimeString('sv').slice(0, 5), minutes: String(start.minutes ?? 60) })
  if (!ws.sessionTypes.length && !preview) return <Dialog title={t('Schedule')} onClose={onClose}><p>{t('Create a session type first, in Settings.')}</p></Dialog>
  return <Mini id="session" preview={preview} onClose={onClose} title={start.id ? t('Edit session') : undefined} start={start.extra} texts={{ title: v.title }}
    onSend={(extra) => send(start.id ? `/sessions/${start.id}` : '/sessions', start.id ? 'PUT' : 'POST', { typeId: v.typeId, title: v.title, start: +new Date(`${v.date}T${v.time}`), minutes: v.minutes, extra })} fields={{
      type: (f) => <Select label={f.label} value={v.typeId} onChange={(typeId) => set({ ...v, typeId })} options={ws.sessionTypes.map((x) => [x.id, x.name])} />, title: (f) => <MiniText f={f} value={v.title} max={100} onChange={(title) => set({ ...v, title })} />,
      date: (f) => <Text label={f.label} type="date" value={v.date} onChange={(date) => set({ ...v, date })} />, time: (f) => <Text label={f.label} type="time" value={v.time} onChange={(time) => set({ ...v, time })} />,
      length: (f) => <Text label={f.label} type="number" min={5} max={1440} value={v.minutes} onChange={(minutes) => set({ ...v, minutes })} /> }} />
}
