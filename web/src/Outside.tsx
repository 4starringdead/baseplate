import { useState } from 'react'
import { X } from 'lucide-react'
import type { Person } from '../../shared/types.ts'
import { useData, useWs } from './api.ts'
import { Who, WhoLink } from './blocks/kit.tsx'
import { t } from './i18n.ts'
import { PEOPLE } from './sample.ts'
import { Button, IconButton } from './ui.tsx'

/** Someone on the team, or anyone from Roblox we have looked up. */
export type Found = Person & { inTeam: boolean; inGroup: boolean; role: string; roleId: string; rank: number; canPropose: boolean }

/** What to say about someone who is not on the team. */
export const outsideText = (p: Pick<Found, 'inGroup' | 'role'>) => (p.inGroup ? t('{role}, not on the team', { role: p.role }) : t('Not in the group'))
/** Their page if they are on the team, or their Roblox profile if they are not. */
export function AnyWho({ p, size, sub }: { p: Person & { inTeam?: boolean }; size?: number; sub?: string }) {
  return p.inTeam === false ? <a className="who-out" href={`https://www.roblox.com/users/${p.id}/profile`} target="_blank" rel="noopener noreferrer" title={t('Open in Roblox')}><Who p={p} size={size} sub={sub} /></a> : <WhoLink p={p} size={size} sub={sub} />
}

/** Write a username. The team shows up as you type, and anyone else is looked up on Roblox. */
export function PersonPick({ label, value, onChange }: { label: string; value: Found | null; onChange: (p: Found | null) => void }) {
  const { send } = useWs(), people = useData<Person[]>('/people', PEOPLE), [q, set] = useState(''), [busy, wait] = useState(false), [error, fail] = useState('')
  const s = q.trim().toLowerCase().replace(/^@/, ''), near = s ? (people.data ?? []).filter((p) => `${p.username} ${p.displayName}`.toLowerCase().includes(s)).slice(0, 5) : []
  const pick = async (username: string) => {
    if (busy || !username) return
    wait(true); fail('')
    try { onChange(await send<Found>('/outsiders', 'POST', { username })); set('') } catch (e) { fail((e as Error).message) } finally { wait(false) }
  }
  if (value) return <fieldset className="field"><legend>{label}</legend><div className="picked"><Who p={value} size={34} sub={value.inTeam ? value.role || `@${value.username}` : outsideText(value)} /><IconButton label={t('Choose someone else')} onClick={() => onChange(null)}><X size={17} /></IconButton></div></fieldset>
  return <form className="field pick-any" onSubmit={(e) => { e.preventDefault(); e.stopPropagation(); void pick(s) }}><label>{label}
    <span className="row"><input type="search" autoComplete="off" spellCheck={false} placeholder={t('Roblox username')} aria-invalid={!!error} value={q} onChange={(e) => { set(e.target.value); fail('') }} /><Button type="submit" disabled={!s || busy}>{busy ? t('Looking…') : t('Look up')}</Button></span></label>
    {error ? <small className="error" role="alert">{error}</small> : <small>{t('It can be anyone on Roblox, on the team or not.')}</small>}
    {near.length > 0 && <ul className="docs">{near.map((p) => <li key={p.id}><button type="button" onClick={() => pick(p.username)}><Who p={p} size={30} sub={`@${p.username}`} /></button></li>)}</ul>}</form>
}
