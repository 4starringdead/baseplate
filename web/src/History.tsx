// Every version of a document: who changed what, and the way back.
import { useMemo, useState } from 'react'
import { RotateCcw } from 'lucide-react'
import { compare } from '../../shared/diff.ts'
import type { Person } from '../../shared/types.ts'
import { refreshAll, useData, useWs } from './api.ts'
import { Load } from './blocks/kit.tsx'
import { Md } from './blocks/team.tsx'
import { ago, clock, longDate, t } from './i18n.ts'
import { ask, Avatar, Button, Dialog, Segments, toast } from './ui.tsx'

type Version = { id: string; title: string; body: string; url: string; at: number; person: Person }
const day = (at: number) => { const s = longDate(at); return s[0].toUpperCase() + s.slice(1) }

function Changes({ from, to }: { from?: Version; to: Version }) {
  const lines = useMemo(() => compare(from?.body ?? '', to.body), [from, to])
  if (!from) return <><p className="muted">{t('This is how it was written the first time.')}</p>{to.body ? <Md>{to.body}</Md> : <p>{to.url}</p>}</>
  const swap = (label: string, a: string, b: string) => a !== b && <div className="diff-swap"><small>{label}</small>{a && <p><del>{a}</del></p>}{b && <p><ins>{b}</ins></p>}</div>
  return <>{swap(t('Title'), from.title, to.title)}{swap(t('Link'), from.url, to.url)}
    {from.body !== to.body && <div className="diff">{lines.map((l, i) => l.kind === 'gap' ? <p key={i} className="gap">{t('{n} lines without changes', { n: l.n })}</p> : <p key={i} className={l.kind}>{l.parts.map(([k, x], j) => (k === 'in' ? <ins key={j}>{x}</ins> : k === 'out' ? <del key={j}>{x}</del> : <span key={j}>{x}</span>))}{!l.parts.some((x) => x[1]) && '\u00A0'}</p>)}</div>}</>
}
export function HistoryDialog({ id, policy, onClose }: { id: string; policy: boolean; onClose: () => void }) {
  const { ws, send } = useWs(), data = useData<Version[]>(`/docs/${id}/versions`), [at, set] = useState(0), [view, setView] = useState('changes')
  const back = async (v: Version) => {
    if (!(await ask(policy ? t('Go back to this version? The one you have now stays in the history, and everyone has to sign again.') : t('Go back to this version? The one you have now stays in the history.'), t('Go back to it'), true))) return
    try { await send(`/docs/${id}/versions/${v.id}`, 'POST'); set(0); refreshAll(); toast(t('It is back to how it was')) } catch (e) { toast((e as Error).message, true) }
  }
  return <Dialog wide title={t('History')} onClose={onClose}><Load from={data}>{(list) => { const v = list[at] ?? list[0], from = list[list.indexOf(v) + 1]
    return <div className="history"><ol aria-label={t('Versions')}>{list.map((x, i) => <li key={x.id || 'now'}><button type="button" aria-pressed={x === v} onClick={() => set(i)}><Avatar p={x.person} size={30} /><span><b>{x.person.displayName}</b><small>{ago(x.at)}</small></span>{!i && <span className="tag">{t('Now')}</span>}</button></li>)}</ol>
      <section><div className="row between wrap"><div><h3>{v.title}</h3><small className="muted">{day(v.at)}, {clock(v.at)}</small></div>{v.id && !ws.me.viewing && <Button small onClick={() => back(v)}><RotateCcw size={16} />{t('Go back to it')}</Button>}</div>
        {from && <Segments label={t('Show')} value={view} onChange={setView} options={[['changes', t('What changed')], ['whole', t('The whole document')]]} />}
        <div className="history-text">{view === 'changes' || !from ? <Changes from={from} to={v} /> : <>{v.body && <Md>{v.body}</Md>}{v.url && <p>{v.url}</p>}</>}</div></section></div> }}</Load></Dialog>
}
