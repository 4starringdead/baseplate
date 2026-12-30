// Departments with their people. Whoever runs one can bring people in and take them out from here.
import { useState } from 'react'
import { Crown, UserPlus, X } from 'lucide-react'
import type { Person } from '../../shared/types.ts'
import { refreshAll, useData, useWs } from './api.ts'
import { Load, Panel, WhoLink, type BlockProps } from './blocks/kit.tsx'
import { isoDate, t } from './i18n.ts'
import { samples } from './sample.ts'
import { ask, Button, Dialog, Empty, IconButton, Select, Text, toast } from './ui.tsx'

export type Department = { id: string; name: string; color: string; mine: boolean; canManage: boolean; people: (Person & { role: string; head: boolean; until: string; byRank: boolean; canRemove: boolean })[] }
export function DepartmentsBlock({ block }: BlockProps) {
  const { ws, send, reload } = useWs(), data = useData<Department[]>('/departments', samples.departments()), only = block.props.scope === 'mine', [add, set] = useState<Department | null>(null)
  const out = async (g: Department, p: Person) => { if (!(await ask(t('Take {name} out of {department}?', { name: p.displayName, department: g.name }), t('Take out')))) return; try { await send(`/departments/${g.id}/people/${p.id}`, 'DELETE'); await reload(); refreshAll(); toast(t('Saved')) } catch (e) { toast((e as Error).message, true) } }
  return <Panel block={block} title={only ? t('My departments') : t('Departments')}><Load from={data}>{(d) => { const list = only ? d.filter((g) => g.mine) : d
    return list.length ? <div className="depart-grid">{list.map((g) => <section key={g.id} style={{ borderTopColor: g.color }}><header><h3>{g.name}</h3>{g.canManage && !ws.me.viewing && <Button small kind="quiet" onClick={() => set(g)}><UserPlus size={16} />{t('Add')}</Button>}</header>
      {g.people.length ? <ul>{g.people.map((p) => <li key={p.id}><WhoLink p={p} size={32} sub={[p.role, p.until && t('until {date}', { date: isoDate(p.until) })].filter(Boolean).join(', ')} />{p.head && <span className="tag"><Crown size={13} aria-hidden /> {t('Head')}</span>}{g.canManage && p.canRemove && !ws.me.viewing && <IconButton label={t('Take out {name}', { name: p.displayName })} onClick={() => out(g, p)}><X size={16} /></IconButton>}</li>)}</ul> : <p className="muted">{t('Nobody yet')}</p>}</section>)}</div>
      : <Empty>{only ? t('You are not in any department.') : t('No departments yet.')}</Empty> }}</Load>{add && <AddPerson g={add} onClose={() => set(null)} />}</Panel>
}
function AddPerson({ g, onClose }: { g: Department; onClose: () => void }) {
  const { send, reload } = useWs(), people = useData<Person[]>('/people'), [id, set] = useState(''), [until, setUntil] = useState('')
  return <Dialog title={t('Add someone to {name}', { name: g.name })} onClose={onClose}>
    <Select label={t('Person')} hint={t('They get the permissions of the department. It has to be someone below you.')} value={id} onChange={set} options={[['', t('Choose a person')], ...(people.data ?? []).filter((p) => !g.people.some((x) => x.id === p.id)).map((p): [string, string] => [String(p.id), `${p.displayName} (@${p.username})`])]} />
    <Text label={`${t('Until')} (${t('optional')})`} type="date" value={until} onChange={setUntil} />
    <div className="row end"><Button onClick={onClose}>{t('Cancel')}</Button><Button kind="main" disabled={!id} onClick={async () => { await send(`/departments/${g.id}/people`, 'POST', { id: +id, until }); await reload(); refreshAll(); toast(t('Saved')); onClose() }}>{t('Add')}</Button></div></Dialog>
}
