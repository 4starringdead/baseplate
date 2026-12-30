import { useEffect, useState } from 'react'
import { Check, CircleAlert, Download, Gamepad2 } from 'lucide-react'
import { useWs } from './api.ts'
import { ago, duration, t } from './i18n.ts'
import { ask, Button, Copyable, Select, toast } from './ui.tsx'

type Status = { address: string; domain: string; key: boolean; afk: number; refused: number | null; reachable: boolean; games: { id: string; name: string; seenAt: number | null; testedAt: number | null; minutes: number }[] }
const LIVE = 7 * 60_000

/** Connects the company's game: three steps, and whether it works. */
export function TrackerSettings() {
  const { ws, send } = useWs(), [s, set] = useState<Status | null>(null), [fresh, setFresh] = useState('')
  const load = () => send<Status>('/tracker').then(set)
  useEffect(() => { load().catch((e) => toast(e.message, true)); const again = setInterval(() => load().catch(() => {}), 10_000); return () => clearInterval(again) }, [])
  if (!s) return null
  const newKey = async () => { if (s.key && !(await ask(t('The current key stops working. You will have to change it in your game too.'), t('Replace key')))) return; setFresh((await send('/ingest-key', 'POST')).key); await load() }
  const on = s.games.filter((g) => g.seenAt && Date.now() - g.seenAt < LIVE)
  return <>
    <p>{t('A script in your game tells the dashboard who from the staff is playing. That time counts for activity, quotas and rankings.')}</p>
    <section className="box"><p role="status" className={`db-state ${s.refused ? 'bad' : ''}`}>{s.refused ? <><CircleAlert size={17} aria-hidden />{t('Your game is using a key that is not valid')}</> : on.length ? <><Check size={17} aria-hidden />{t('Your game is connected')}</> : <><Gamepad2 size={17} aria-hidden />{s.games.some((g) => g.seenAt) ? t('No messages now. It is normal when nobody is playing.') : t('Your game has not called yet')}</>}</p>
      {s.refused && <p>{t('It called {when}. Create a new key and save it again in the secret BaseplateKey.', { when: ago(s.refused) })}</p>}
      {s.games.length > 0 && <ul className="log">{s.games.map((g) => <li key={g.id}><div><b>{g.name}</b><small>{g.seenAt ? t('Last message: {when}', { when: ago(g.seenAt) }) : t('Tested in Studio: {when}', { when: ago(g.testedAt!) })}</small></div><span className="muted">{t('{time} this week', { time: duration(g.minutes) })}</span></li>)}</ul>}</section>
    {!s.reachable && <section className="box warn-box"><h2 className="small-title">{t('Roblox can’t reach this address')}</h2><p>{t('{address} only opens on this computer or this network. To count activity, the dashboard has to be on the internet with https, and PUBLIC_URL has to have that address.', { address: s.address.split('/api/')[0] })}</p></section>}
    <ol className="steps">
      <li><h2 className="small-title">{t('Create a key')}</h2>{fresh ? <><Copyable label={t('Key')} value={fresh} /><p className="muted">{t('Copy it now. It will not be shown again.')}</p></> : <div><Button onClick={newKey}>{s.key ? t('Replace key') : t('Create key')}</Button></div>}</li>
      <li><h2 className="small-title">{t('Save it in Roblox as a secret')}</h2><p>{t('In the Creator Dashboard, open your game, then Secrets, and create one with these values. This way nobody who edits the game can read it.')}</p><Copyable label={t('Name')} value="BaseplateKey" /><Copyable label={t('Domain')} value={s.domain} /></li>
      <li><h2 className="small-title">{t('Put the script in your game')}</h2><p>{t('Download it and drop it in Studio. It already has your address and your group. Then turn on Allow HTTP Requests in File, Experience Settings, Security, and publish.')}</p>
        <div><a className="btn main" href={`/api/w/${ws.id}/tracker/baseplate.rbxmx`} download="Baseplate.rbxmx"><Download size={17} />{t('Download the script')}</a></div>
        <small className="muted">{t('To test it before publishing, add the same secret in Local Secrets, on that same Security screen, and press Play. It will appear above as tested, and no minutes are counted.')}</small></li>
    </ol>
    <section className="box"><Select label={t('Stop counting someone who does nothing for')} hint={t('Keyboard, mouse, gamepad, touch and chat all count as being there. The time they were away is taken off.')} value={String(s.afk)} onChange={(afk) => { set({ ...s, afk: Number(afk) }); send('/tracker', 'PUT', { afk: Number(afk) }).then(() => toast(t('Saved')), (e) => { toast(e.message, true); load() }) }} options={[...new Set([2, 3, 5, 10, 15, s.afk || 5])].sort((a, b) => a - b).map((n): [string, string] => [String(n), t('{n} minutes', { n })]).concat([['0', t('Always count them')]])} /></section>
  </>
}
