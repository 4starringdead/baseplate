// The made-up team of the demo, while it is being made.
import { useState } from 'react'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import type { Person } from '../../shared/types.ts'
import { refreshAll, useData, useWs } from './api.ts'
import { Load, Who } from './blocks/kit.tsx'
import { t } from './i18n.ts'
import { ask, Button, Dialog, IconButton, ImageField, Select, Text, Toggle, toast } from './ui.tsx'

type Row = Person & { role: string; roleId: string }
export function DemoPeople({ onClose }: { onClose: () => void }) {
  const { ws, send, reload } = useWs(), data = useData<Row[]>('/staff'), [edit, set] = useState<Row | 'new' | null>(null), done = async () => { await reload(); refreshAll() }
  if (edit) return <Form start={edit === 'new' ? undefined : edit} onClose={() => set(null)} onDone={done} />
  return <Dialog title={t('People in the demo')} onClose={onClose}><p className="muted">{t('They are made up. Whoever tries the demo sees them as the team.')}</p>
    <div><Button kind="main" onClick={() => set('new')}><Plus size={17} />{t('Add a person')}</Button></div>
    <Load from={data}>{(list) => <ul className="demo-people">{list.map((p) => <li key={p.id}><Who p={p} size={36} sub={p.role} /><IconButton label={t('Edit “{name}”', { name: p.displayName })} onClick={() => set(p)}><Pencil size={17} /></IconButton>
      <IconButton label={t('Take out {name}', { name: p.displayName })} disabled={p.id === ws.me.id} onClick={async () => { if (!(await ask(t('Take {name} out of the demo?', { name: p.displayName }), t('Take out')))) return; try { await send(`/demo-people/${p.id}`, 'DELETE'); await done(); toast(t('Saved')) } catch (e) { toast((e as Error).message, true) } }}><Trash2 size={17} /></IconButton></li>)}</ul>}</Load></Dialog>
}
function Form({ start, onClose, onDone }: { start?: Row; onClose: () => void; onDone: () => Promise<void> }) {
  const { ws, send } = useWs(), ranks = ws.roles.filter((r) => r.rank < 255 && r.perms.some((p) => p === 'access' || p === 'admin')).sort((a, b) => b.rank - a.rank), owner = start?.id === ws.me.id
  const [v, set] = useState({ name: start?.displayName ?? '', username: start?.username ?? '', avatar: start?.avatar ?? '', roleId: start?.roleId ?? ranks.at(-1)?.id ?? '', plays: true })
  return <Dialog title={start ? t('Edit person') : t('Add a person')} onClose={onClose}>
    <div className="two"><Text label={t('Name')} value={v.name} maxLength={40} onChange={(name) => set({ ...v, name })} /><Text label={`${t('Username')} (${t('optional')})`} value={v.username} maxLength={20} onChange={(username) => set({ ...v, username })} /></div>
    {!owner && <Select label={t('Rank')} value={v.roleId} onChange={(roleId) => set({ ...v, roleId })} options={ranks.map((r) => [r.id, r.name])} />}
    <ImageField label={t('Picture')} hint={t('Without one, it shows the first letter of the name.')} value={v.avatar} onChange={(avatar) => set({ ...v, avatar })} />
    {!start && <Toggle label={t('Give them hours played these weeks')} value={v.plays} onChange={(plays) => set({ ...v, plays })} />}
    <div className="row end"><Button onClick={onClose}>{t('Cancel')}</Button><Button kind="main" disabled={!v.name.trim()} onClick={async () => { await send(start ? `/demo-people/${start.id}` : '/demo-people', start ? 'PUT' : 'POST', v); await onDone(); toast(t('Saved')); onClose() }}>{t('Save')}</Button></div></Dialog>
}
