import { useEffect, useState } from 'react'
import { Check, CircleAlert, Database, Eye, EyeOff, LoaderCircle, Lock } from 'lucide-react'
import { call, useData, useWs } from './api.ts'
import { Load } from './blocks/kit.tsx'
import { ago, number, t, tServer } from './i18n.ts'
import { Button, Dialog, Field, IconButton, Segments, toast } from './ui.tsx'

const NAMES = { supabase: 'Supabase', mongodb: 'MongoDB' } as const
type Kind = keyof typeof NAMES

/** Where to find the address in each service, and the box to paste it. */
export function ConnectForm({ button, onUrl }: { button: string; onUrl: (url: string) => Promise<void> }) {
  const [kind, setKind] = useState<Kind>('supabase'), [url, setUrl] = useState(''), [show, setShow] = useState(false), [error, setError] = useState('')
  const paste = (v: string) => { setUrl(v); setError(''); if (/^\s*mongodb/.test(v)) setKind('mongodb'); else if (/^\s*postgres/.test(v)) setKind('supabase') }
  const steps = kind === 'supabase'
    ? [t('Create a free project at supabase.com and keep its database password.'), t('Press Connect, at the top of the project, and choose Session pooler.'), t('Copy the address and put your password in place of [YOUR-PASSWORD].')]
    : [t('Create a free cluster at mongodb.com, with a user that can read and write.'), t('In Network Access, allow the IP address of this server.'), t('Press Connect, choose Drivers, copy the address and put your password in it.')]
  return <div className="connect-db">
    <Segments label={t('Where do you want to save everything?')} value={kind} onChange={(k) => setKind(k as Kind)} options={Object.entries(NAMES)} />
    <ol>{steps.map((s) => <li key={s}>{s}</li>)}</ol>
    <Field label={t('Connection string')}>{(id) => <div className="row"><input id={id} type={show ? 'text' : 'password'} autoComplete="off" spellCheck={false} value={url} aria-invalid={!!error} aria-describedby={id + 'e'} placeholder={kind === 'supabase' ? 'postgresql://postgres.abcd:…@…pooler.supabase.com:5432/postgres' : 'mongodb+srv://…:…@cluster0.abcd.mongodb.net/'} onChange={(e) => paste(e.target.value)} />
      <IconButton label={show ? t('Hide') : t('Show')} onClick={() => setShow(!show)}>{show ? <EyeOff size={18} /> : <Eye size={18} />}</IconButton></div>}</Field>
    <div aria-live="polite">{error && <p className="error">{error}</p>}</div>
    <p className="muted small-text lock-note"><Lock size={15} aria-hidden />{t('It is encrypted before it is stored and is never shown again, not even to you.')}</p>
    <div className="row end"><Button kind="main" disabled={!url.trim()} onClick={async () => { try { await onUrl(url) } catch (e) { setError((e as Error).message) } }}>{button}</Button></div>
  </div>
}

/** Before anything else, and for companies that were created before this was needed. */
export function ConnectCompany({ onDone }: { onDone: () => Promise<void> }) {
  const { send } = useWs()
  return <ConnectForm button={t('Connect and continue')} onUrl={async (url) => { await send('/storage', 'PUT', { url }); toast(t('Database connected')); await onDone() }} />
}
export function DatabaseGate() {
  const { ws, reload } = useWs()
  if (!ws.me.isOwner) return <main className="wizard"><h1>{t('{name} is almost ready', { name: ws.name })}</h1><p className="lead">{t('The owner has to connect a database. As soon as they do, this page opens by itself.')}</p></main>
  return <main className="wizard"><h1>{t('Connect the database of {name}', { name: ws.name })}</h1><p className="lead">{t('From now on each company keeps its data in a database of its own. What you already have is copied to it, and nothing is lost.')}</p><div className="wizard-body"><ConnectCompany onDone={reload} /></div></main>
}

type Status = { kind: Kind; host: string; savedAt: number | null; since: number; error: string | null; pending: number } | null
export function DatabaseSettings() {
  const { ws, send, reload } = useWs(), data = useData<Status>('/storage'), [open, setOpen] = useState(false), [now, setNow] = useState<Status | undefined>(undefined)
  const s = now === undefined ? data.data : now
  useEffect(() => { const again = setInterval(() => send<Status>('/storage').then(setNow, () => {}), 2500); return () => clearInterval(again) }, [])
  const form = <ConnectForm button={t('Connect')} onUrl={async (url) => { await send('/storage', 'PUT', { url }); setNow(await send('/storage')); await reload(); setOpen(false); toast(t('Database connected')) }} />
  if (s === undefined) return <Load from={data}>{() => null}</Load>
  if (!s) return <><p>{t('Everything {name} does is saved in a database of its own, so it is yours even if this server disappears.', { name: ws.name })}</p>{form}</>
  return <>
    <section className="box db-now"><Database size={26} aria-hidden /><div><b>{NAMES[s.kind]}</b><small>{s.host}</small></div>
      <p role="status" className={s.error ? 'db-state bad' : 'db-state'}>{s.error ? <><CircleAlert size={17} aria-hidden />{t('Not saving')}</> : s.pending ? <><LoaderCircle size={17} className="spin" aria-hidden />{t('Saving {n} changes', { n: number(s.pending) })}</> : <><Check size={17} aria-hidden />{t('Everything is saved')}</>}</p></section>
    {s.error && <section className="box"><p className="error">{tServer(s.error)}</p><p>{s.pending === 1 ? t('One change is waiting here and will be sent as soon as the database answers.') : t('{n} changes are waiting here and will be sent as soon as the database answers.', { n: number(s.pending) })}</p></section>}
    {s.savedAt && <p className="muted">{t('Last saved: {when}', { when: ago(s.savedAt) })}</p>}
    <p>{t('It keeps a full copy: people, posts, activity, forms, designs, pictures. Keys and webhooks stay only on this server. Changes made by hand in the database are not read back.')}</p>
    <div><Button onClick={() => setOpen(true)}>{t('Change database')}</Button></div>
    {open && <Dialog title={t('Change database')} onClose={() => setOpen(false)}><p>{t('Everything is copied to the new one. The old one is left as it is.')}</p>{form}</Dialog>}
  </>
}

/** A company that already lives in a database, brought to this server. */
export function Recover({ onClose, onDone }: { onClose: () => void; onDone: (id: string) => Promise<void> }) {
  const [url, setUrl] = useState(''), [found, set] = useState<{ id: string; name: string; at: number; here: boolean }[] | null>(null)
  return <Dialog title={t('Recover a company')} onClose={onClose}>
    {!found ? <ConnectForm button={t('Look for companies')} onUrl={async (u) => { set(await call('/restore/look', 'POST', { url: u })); setUrl(u) }} />
      : !found.length ? <><p>{t('There are no companies in that database.')}</p><div className="row end"><Button onClick={() => set(null)}>{t('Try another')}</Button></div></>
        : <><p>{t('It comes back with its people, posts and designs. You will have to paste the Roblox key and the Discord webhook again.')}</p><ul className="found">{found.map((w) => <li key={w.id} className="row between"><span><b>{w.name}</b><small>{t('Last change: {when}', { when: ago(w.at) })}</small></span><Button kind="main" small disabled={w.here} onClick={async () => { await call('/restore', 'POST', { url, id: w.id }); await onDone(w.id) }}>{w.here ? t('Already here') : t('Recover')}</Button></li>)}</ul></>}
  </Dialog>
}
