// Go anywhere and do anything from the keyboard: ⌘K or Ctrl K.
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { useLocation } from 'wouter'
import { ChartColumn, Zap, ClipboardPen, CornerDownLeft, FileText, MessageSquareText, Palette as Paint, PanelLeft, Pencil, Search, Settings as Cog, Shield } from 'lucide-react'
import type { Person } from '../../shared/types.ts'
import { useWs } from './api.ts'
import { t } from './i18n.ts'
import { Icon } from './icons.tsx'
import type { New, useNew } from './PageBar.tsx'
import { Avatar } from './ui.tsx'
import type { FormRow } from './blocks/forms.tsx'

type Hit = { id: string; group: string; title: string; sub?: string; icon: ReactNode; go: () => void }
type Found = { people: (Person & { role: string })[]; docs: { id: string; kind: string; title: string; url: string }[]; posts: { id: string; text: string; who: string }[] }
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()

export function CommandPalette({ onClose, onPerson, onDoc, onNew, news }: { onNew: (kind: New) => void; news: ReturnType<typeof useNew>; onClose: () => void; onPerson: (id: number) => void; onDoc: (id: string) => void }) {
  const { ws, can, send } = useWs(), [, nav] = useLocation(), [q, setQ] = useState(''), [at, setAt] = useState(0), [found, setFound] = useState<Found>({ people: [], docs: [], posts: [] }), [forms, setForms] = useState<FormRow[]>([])
  const ref = useRef<HTMLDialogElement>(null), list = useRef<HTMLDivElement>(null), base = `/c/${ws.id}`
  useEffect(() => { ref.current?.showModal(); send<FormRow[]>('/forms').then(setForms, () => {}) }, [])
  useEffect(() => {
    if (q.trim().length < 2) { setFound({ people: [], docs: [], posts: [] }); return }
    let live = true
    const wait = setTimeout(() => send<Found>(`/search?q=${encodeURIComponent(q)}`).then((x) => live && setFound(x), () => {}), 130)
    return () => { live = false; clearTimeout(wait) }
  }, [q])
  const go = (path: string) => () => nav(path)
  const fixed = useMemo<Hit[]>(() => {
    const here = ws.pages.find((p) => location.pathname === `${base}/${p.slug}`) ?? ws.pages[0]
    return [
      ...ws.pages.filter((p) => !p.hidden).map((p) => ({ id: p.id, group: t('Sections'), title: p.name, icon: <Icon name={p.icon} size={18} />, go: go(`${base}/${p.slug}`) })),
      ...(here?.canEdit ? [{ id: 'edit', group: t('Actions'), title: t('Edit the canvas of {name}', { name: here.name }), icon: <Pencil size={18} />, go: go(`${base}/edit/${here.id}`) }] : []),
      ...(can('design') ? [{ id: 'menu', group: t('Actions'), title: t('Edit menu'), icon: <PanelLeft size={18} />, go: go(`${base}/menu-editor`) }] : []),
      ...(can('look') ? [{ id: 'look', group: t('Actions'), title: t('Change colors and fonts'), icon: <Paint size={18} />, go: go(`${base}/settings/look`) }] : []),
      ...news.map(([kind, name, icon]) => ({ id: 'new-' + kind, group: t('Create'), title: name, icon, go: () => onNew(kind) })),
      ...(can('permissions') ? [{ id: 'perm', group: t('Actions'), title: t('Permissions'), icon: <Shield size={18} />, go: go(`${base}/settings/permissions`) }] : []),
      ...(can('activity.all') ? [{ id: 'report', group: t('Actions'), title: t('Weekly report'), icon: <ChartColumn size={18} />, go: go(`${base}/report`) }] : []),
      ...(can('automations') ? [{ id: 'automations', group: t('Actions'), title: t('Automations'), icon: <Zap size={18} />, go: go(`${base}/settings/automations`) }] : []),
      ...(can('forms.manage') ? [{ id: 'forms', group: t('Actions'), title: t('Manage forms'), icon: <ClipboardPen size={18} />, go: go(`${base}/forms`) }] : []),
      ...(can('company') ? [{ id: 'general', group: t('Actions'), title: t('Settings'), icon: <Cog size={18} />, go: go(`${base}/settings`) }] : []),
      ...forms.map((f) => ({ id: f.id, group: t('Forms'), title: f.name, sub: f.pending ? t('{n} pending', { n: f.pending }) : undefined, icon: <ClipboardPen size={18} />, go: f.canReview ? go(`${base}/forms/${f.id}/answers`) : () => void open(`/f/${ws.id}/${f.slug}`) })),
    ]
  }, [ws, forms])
  const words = plain(q).split(/\s+/).filter(Boolean)
  const hits: Hit[] = [...fixed.filter((h) => words.every((w) => plain(h.title).includes(w))),
    ...found.people.map((p) => ({ id: 'u' + p.id, group: t('People'), title: p.displayName, sub: `@${p.username}, ${p.role}`, icon: <Avatar p={p} size={26} />, go: () => onPerson(p.id) })),
    ...found.docs.map((d) => ({ id: d.id, group: t('Docs and policies'), title: d.title, icon: <FileText size={18} />, go: () => (d.url && d.kind === 'doc' ? window.open(d.url, '_blank', 'noopener') : onDoc(d.id)) })),
    ...found.posts.map((p) => ({ id: p.id, group: t('Wall'), title: p.text, sub: p.who, icon: <MessageSquareText size={18} />, go: go(`${base}/${(ws.pages.find((x) => x.template === 'wall') ?? ws.pages[0]).slug}`) }))].slice(0, 40)
  useEffect(() => setAt(0), [q])
  useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }) }, [at])
  const pick = (h?: Hit) => { if (h) { onClose(); h.go() } }
  const now = Math.min(at, hits.length - 1)
  return <dialog ref={ref} className="dialog palette-dialog" aria-label={t('Search')} onCancel={(e) => { e.preventDefault(); onClose() }} onMouseDown={(e) => { if (e.target === ref.current) onClose() }}>
    <label className="palette-top"><Search size={19} aria-hidden /><input autoFocus role="combobox" aria-expanded aria-controls="hits" aria-activedescendant={hits[now] ? 'hit-' + hits[now].id : undefined} value={q} placeholder={t('Search sections, people, documents…')} onChange={(e) => setQ(e.target.value)}
      onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setAt((now + 1) % Math.max(1, hits.length)) } else if (e.key === 'ArrowUp') { e.preventDefault(); setAt((now - 1 + hits.length) % Math.max(1, hits.length)) } else if (e.key === 'Enter') { e.preventDefault(); pick(hits[now]) } }} /></label>
    <div id="hits" role="listbox" aria-label={t('Results')} ref={list} className="hits">{hits.map((h, i) => <div key={h.group + h.id}>{h.group !== hits[i - 1]?.group && <h3 aria-hidden>{h.group}</h3>}<button type="button" tabIndex={-1} role="option" id={'hit-' + h.id} aria-selected={i === now} onPointerMove={() => setAt(i)} onClick={() => pick(h)}>{h.icon}<span className="clip">{h.title}</span>{h.sub && <small className="clip">{h.sub}</small>}{i === now && <CornerDownLeft size={15} aria-hidden />}</button></div>)}{!hits.length && <p className="muted no-hits">{t('Nothing matches "{q}".', { q })}</p>}</div>
  </dialog>
}
