import { useState } from 'react'
import type { Audience, Page } from '../../shared/types.ts'
import { useWs } from './api.ts'
import { t } from './i18n.ts'
import { Button, Dialog, RolePicker, Toggle, toast } from './ui.tsx'

type Who = Pick<Page, 'roles' | 'editors' | 'hidden'>
/** Who sees something, in a few words. */
export function useAudience() {
  const { ws } = useWs()
  return (a: Audience) => {
    if (!a.length) return t('Everyone')
    const names = a.flatMap((x) => (x.startsWith('g:') ? ws.teams.find((g) => 'g:' + g.id === x)?.name : x.startsWith('u:') ? [] : ws.roles.find((r) => r.id === x)?.name) ?? []), people = a.filter((x) => x.startsWith('u:')).length
    const all = [...names, ...(people ? [people === 1 ? t('1 person') : t('{n} people', { n: people })] : [])]
    return all.length > 2 ? t('{list} and {n} more', { list: all.slice(0, 2).join(', '), n: all.length - 2 }) : all.join(', ')
  }
}
export function AudienceFields({ v, set }: { v: Who; set: (x: Partial<Who>) => void }) {
  const { ws } = useWs()
  return <>
    <Toggle label={t('Show it in the menu')} value={!v.hidden} onChange={(on) => set({ hidden: !on })} />
    {v.hidden ? <p className="muted">{t('While it is hidden only those who can edit it see it.')}</p>
      : <RolePicker label={t('Who sees this section')} hint={t('Choose ranks, departments or people. Whoever can edit every section always sees it.')} roles={ws.roles} value={v.roles} onChange={(roles) => set({ roles })} />}
    <RolePicker label={t('Who else can edit its canvas')} none={t('Nobody else')} hint={t('Besides whoever can edit every section.')} roles={ws.roles} value={v.editors} onChange={(editors) => set({ editors })} />
    <p className="muted">{t('This hides the section. What each rank can read or do is decided in Permissions.')}</p>
  </>
}
/** The same, from the section itself. */
export function PageAudience({ page, onClose }: { page: Page; onClose: () => void }) {
  const { send, reload } = useWs(), [v, set] = useState<Who>({ roles: page.roles, editors: page.editors, hidden: page.hidden })
  return <Dialog title={t('Who sees {name}', { name: page.name })} onClose={onClose}><AudienceFields v={v} set={(x) => set({ ...v, ...x })} />
    <div className="row end"><Button kind="main" onClick={async () => { await send(`/pages/${page.id}/audience`, 'PUT', v); await reload(); toast(t('Saved')); onClose() }}>{t('Save changes')}</Button></div></Dialog>
}
