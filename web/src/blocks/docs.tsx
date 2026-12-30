import { useEffect, useState, type ReactNode } from 'react'
import { Link, useLocation } from 'wouter'
import { ArrowUpRight, ChevronRight, FilePlus2, FileText, Folder, FolderPlus, LayoutGrid, List, Pencil, PenLine, Printer, FileDown, History, Trash2 } from 'lucide-react'
import type { Person } from '../../../shared/types.ts'
import { refreshAll, useData, useWs, viewAs } from '../api.ts'
import { ago, t } from '../i18n.ts'
import { onColor } from '../theme.ts'
import { samples } from '../sample.ts'
import { ask, Button, ColorField, Dialog, Empty, IconButton, ImageField, Long, RolePicker, Segments, Select, Skeleton, Text, toast } from '../ui.tsx'
import { Load, Panel, Who, type BlockProps } from './kit.tsx'
import { Md } from './team.tsx'
import { HistoryDialog } from '../History.tsx'

type Doc = { id: string; kind: string; title: string; url: string; excerpt?: string; folderId: string; roles: string[]; version: number; at: number; author: Person; signed: boolean }
type FullDoc = Doc & { body: string; signatures: { done: { person: Person; at: number }[]; missing: Person[] } | null }
type Banner = { kind: 'color' | 'image'; image: string; text: string }
type DocFolder = { banner?: Banner | null;  id: string; kind: string; name: string; color: string; roles: string[]; parentId: string }

const site = (url: string) => { try { return new URL(url).hostname.replace(/^www\./, '') } catch { return url } }
/** From the top folder to this one. */
const trail = (list: DocFolder[], id: string) => { const out: DocFolder[] = []; for (let f = list.find((x) => x.id === id); f && !out.includes(f); f = list.find((x) => x.id === f!.parentId)) out.unshift(f); return out }
const paths = (list: DocFolder[]) => list.map((f): [string, string] => [f.id, trail(list, f.id).map((x) => x.name).join(' / ')]).sort((a, b) => a[1].localeCompare(b[1]))
const useFolders = (kind: string) => { const { can } = useWs(); return useData<DocFolder[]>(can('docs.view') ? `/doc-folders?kind=${kind}` : null, samples.folders(kind)) }

export function FolderSelect({ label, none, kind, value, onChange }: { label: string; none: string; kind: string; value: string; onChange: (v: string) => void }) {
  const list = useFolders(kind).data ?? []
  return <Select label={label} value={list.some((f) => f.id === value) ? value : ''} onChange={onChange} options={[['', none], ...paths(list)]} />
}

function FolderBanner({ name, color, banner, tool }: { name: string; color: string; banner: Banner; tool?: ReactNode }) {
  const image = banner.kind === 'image' && banner.image
  return <div className={`folder-banner ${image ? 'has-image' : ''}`} style={image ? { backgroundImage: `linear-gradient(to top, rgb(0 0 0 / .72), rgb(0 0 0 / .12) 78%), url(${JSON.stringify(image)})`, color: '#FFFFFF' } : { backgroundColor: color, color: onColor(color) }}>{tool}<h3>{name}</h3>{banner.text && <p>{banner.text}</p>}</div>
}

export function DocsBlock({ block }: BlockProps) {
  const { ws, can } = useWs(), kind: string = block.props.kind ?? 'doc', policy = kind === 'policy', root: string = block.props.folder ?? ''
  const data = useData<Doc[]>(can('docs.view') ? `/docs?kind=${kind}` : null, samples.docs(kind)), dirs = useFolders(kind)
  const [at, setAt] = useState(root), [q, setQ] = useState(''), [open, setOpen] = useState(''), [write, setWrite] = useState(''), [folder, setFolder] = useState<DocFolder | 'new' | null>(null)
  // Each person can choose, and it stays that way for them. Until then it is how the section was designed.
  const [chosen, choose] = useState(() => { try { return localStorage.getItem(`docs-${kind}`) ?? '' } catch { return '' } }), grid = (chosen || block.props.view) === 'grid'
  const look = (v: string) => { choose(v); try { localStorage.setItem(`docs-${kind}`, v) } catch { /* private mode */ } }
  const name = policy ? t('Policies') : t('Docs'), mayEdit = can('docs.manage') && !ws.me.viewing
  if (!can('docs.view')) return <Panel block={block} title={t('Docs')}><Empty>{t("Your rank can't read documents.")}</Empty></Panel>
  const list = dirs.data ?? [], way = trail(list, at), here = way.at(-1)?.id ?? '', from = way.findIndex((f) => f.id === root), shown = way.slice(from + 1)
  const under = (id: string): number => (data.data ?? []).filter((d) => d.folderId === id).length + list.filter((f) => f.parentId === id).reduce((n, f) => n + under(f.id), 0)
  // The folder this block shows may be one this person can't open.
  if (root && dirs.data && !list.some((f) => f.id === root)) return <Panel block={block} title={name}><Empty>{t('Nothing here yet.')}</Empty></Panel>
  const inside = (d: Doc) => trail(list, d.folderId).some((f) => f.id === here)
  const row = (d: Doc) => { const text = d.url ? site(d.url) : t('{who}, {when}', { who: d.author.displayName, when: ago(d.at) })
    // A plain doc with a link goes straight there. A policy opens first, because it has to be signed.
    const edit = mayEdit && d.url && !policy && <IconButton label={t('Edit “{name}”', { name: d.title })} onClick={() => setOpen(d.id)}><Pencil size={16} /></IconButton>, state = policy && <span className={d.signed ? 'tag approved' : 'tag pending'}>{d.signed ? t('Signed') : t('To sign')}</span>
    const body = grid ? <><span className={`doc-paper ${d.url ? 'goes' : ''}`} aria-hidden>{d.url ? <ArrowUpRight size={30} /> : <i>{d.excerpt || <FileText size={30} />}</i>}</span><span><b>{d.title}</b><small>{text}</small></span></> : <><span className="doc-icon">{d.url ? <ArrowUpRight size={19} /> : <FileText size={19} />}</span><span><b>{d.title}</b><small>{q && d.folderId ? `${trail(list, d.folderId).map((f) => f.name).join(' / ')}, ${text}` : text}</small></span></>
    return <li key={d.id}>{d.url && !policy ? <a href={d.url} target="_blank" rel="noopener noreferrer">{body}</a> : <DocLink id={d.id}>{body}</DocLink>}
      {state}{edit}</li> }
  return <Panel block={block} title={name} action={<>{mayEdit && <><Button small kind="quiet" onClick={() => setFolder('new')}><FolderPlus size={16} />{t('New folder')}</Button><Button small kind="quiet" onClick={() => setWrite('new')}><FilePlus2 size={16} />{policy ? t('New policy') : t('New doc')}</Button></>}<span className="view-switch" role="group" aria-label={t('View')}><IconButton label={t('List')} aria-pressed={!grid} onClick={() => look('list')}><List size={18} /></IconButton><IconButton label={t('Grid')} aria-pressed={grid} onClick={() => look('grid')}><LayoutGrid size={17} /></IconButton></span></>}>
    <Load from={data}>{(d) => { const s = q.trim().toLowerCase(), docs = s ? d.filter((x) => (!root || inside(x)) && x.title.toLowerCase().includes(s)) : d.filter((x) => (list.some((f) => f.id === x.folderId) ? x.folderId : '') === here), sub = s ? [] : list.filter((f) => f.parentId === here)
      return <>{d.length > 8 && <input type="search" className="doc-search" aria-label={t('Search')} placeholder={t('Search')} value={q} onChange={(e) => setQ(e.target.value)} />}
        {!s && shown.length > 0 && <div className="crumb-row"><nav className="doc-way" aria-label={t('Folder')}><button type="button" onClick={() => setAt(root)}>{way[from]?.name ?? name}</button>{shown.map((f, i) => <span key={f.id}><ChevronRight size={15} aria-hidden />{i === shown.length - 1 ? <b aria-current="true">{f.name}</b> : <button type="button" onClick={() => setAt(f.id)}>{f.name}</button>}</span>)}</nav>{mayEdit && !way.at(-1)!.banner && <IconButton label={t('Edit “{name}”', { name: shown.at(-1)!.name })} onClick={() => setFolder(shown.at(-1)!)}><Pencil size={16} /></IconButton>}</div>}
        {!s && way.at(-1)?.banner && <FolderBanner {...way.at(-1)!} banner={way.at(-1)!.banner!} tool={mayEdit && <IconButton label={t('Edit “{name}”', { name: way.at(-1)!.name })} onClick={() => setFolder(way.at(-1)!)}><Pencil size={16} /></IconButton>} />}
        {sub.length + docs.length > 0 ? <ul className={grid ? 'doc-grid' : 'docs doc-list'}>{sub.map((f) => { const n = under(f.id); return <li key={f.id}><button type="button" onClick={() => setAt(f.id)}><span className={grid ? `doc-paper folder ${f.banner?.kind === 'image' ? 'has-image' : ''}` : 'doc-icon'} style={{ color: f.color, ...(grid && f.banner?.kind === 'image' && { backgroundImage: `url(${JSON.stringify(f.banner.image)})` }) }}><Folder size={grid ? 62 : 21} strokeWidth={grid ? 1.4 : 2} fill="currentColor" fillOpacity={.22} /></span><span><b>{f.name}</b><small>{n === 1 ? t('1 document') : t('{n} documents', { n })}</small></span>{!grid && <ChevronRight size={17} aria-hidden className="muted" />}</button></li> })}{docs.map(row)}</ul>
          : <Empty>{s ? t('Nothing with that name.') : here ? t('This folder is empty.') : mayEdit ? t('Nothing here yet. Write the first one.') : t('Nothing here yet.')}</Empty>}</> }}</Load>
    {open && <DocDialog id={open} onClose={() => setOpen('')} />}{write && <DocForm kind={kind} folder={here} onClose={() => setWrite('')} />}
    {folder && <FolderForm kind={kind} parent={here} start={folder === 'new' ? undefined : folder} list={list} onClose={(gone) => { if (gone) setAt(way.at(-2)?.id ?? root); setFolder(null) }} />}
  </Panel>
}

function FolderForm({ kind, parent, start, list, onClose }: { kind: string; parent: string; start?: DocFolder; list: DocFolder[]; onClose: (gone?: boolean) => void }) {
  const { ws, send } = useWs(), [v, set] = useState({ kind, name: start?.name ?? '', color: start?.color ?? '#0D69AC', roles: start?.roles ?? [], parentId: start?.parentId ?? parent }), [kindOf, setKind] = useState<'' | Banner['kind']>(start?.banner?.kind ?? ''), [image, setImage] = useState(start?.banner?.image ?? ''), [text, setText] = useState(start?.banner?.text ?? '')
  const banner: Banner | null = kindOf ? { kind: kindOf, image, text } : null
  const others = start ? list.filter((f) => !trail(list, f.id).some((x) => x.id === start.id)) : list
  return <Dialog title={start ? t('Edit folder') : t('New folder')} onClose={() => onClose()}>
    <Text label={t('Name')} value={v.name} maxLength={60} onChange={(name) => set({ ...v, name })} />
    <ColorField label={t('Color')} value={v.color} onChange={(color) => set({ ...v, color })} />
    <Segments label={t('Banner')} value={kindOf} onChange={(x) => setKind(x as '')} options={[['', t('No banner')], ['color', t('Color')], ['image', t('Image')]]} />
    {banner && <><FolderBanner name={v.name || t('Name')} color={v.color} banner={banner} />{kindOf === 'image' && <ImageField label={t('Banner image')} hint={t('A wide image looks best, like 1200 × 300.')} value={image} onChange={setImage} />}<Text label={`${t('Description')} (${t('optional')})`} value={text} maxLength={200} onChange={setText} /></>}
    {others.length > 0 && <Select label={t('Inside')} value={v.parentId} onChange={(parentId) => set({ ...v, parentId })} options={[['', t('No folder')], ...paths(list).filter(([id]) => others.some((f) => f.id === id))]} />}
    <RolePicker label={t('Who can open it')} hint={t('It also applies to everything inside.')} roles={ws.roles} value={v.roles} onChange={(roles) => set({ ...v, roles })} />
    <div className="row between">{start ? <Button kind="danger" onClick={async () => { if (!(await ask(t('Delete this folder?')))) return; await send(`/doc-folders/${start.id}`, 'DELETE'); refreshAll(); onClose(true) }}>{t('Delete')}</Button> : <span />}
      <Button kind="main" disabled={!v.name.trim() || (kindOf === 'image' && !image)} onClick={async () => { await send(start ? `/doc-folders/${start.id}` : '/doc-folders', start ? 'PUT' : 'POST', { ...v, banner }); refreshAll(); toast(t('Saved')); onClose() }}>{t('Save')}</Button></div>
  </Dialog>
}

/** Documents open in a tab of their own. It stays connected to this one so "seeing the dashboard as someone" carries over. */
export const docHref = (wid: string, id: string) => `/c/${wid}/doc/${id}`
export const openDoc = (wid: string, id: string) => void window.open(docHref(wid, id), '_blank')
export function DocLink({ id, children, className }: { id: string; children: ReactNode; className?: string }) {
  const { ws } = useWs()
  return <a className={className} href={docHref(ws.id, id)} target="_blank" rel="opener">{children}</a>
}

function DocBody({ d }: { d: FullDoc }) {
  const { ws, send } = useWs()
  return <>
    {d.body && <Md>{d.body}</Md>}
    {d.url && <div><a className="btn main" href={d.url} target="_blank" rel="noopener noreferrer"><ArrowUpRight size={17} />{t('Open in {site}', { site: site(d.url) })}</a></div>}
    {d.kind === 'policy' && <div className="sign">{d.signed ? <p>{t('You signed this policy.')}</p> : <Button kind={d.url ? 'soft' : 'main'} disabled={!!ws.me.viewing} onClick={async () => { await send(`/docs/${d.id}/sign`, 'POST', { version: d.version }); refreshAll(); toast(t('Signed')) }}><PenLine size={16} />{t('I have read it and I agree')}</Button>}</div>}
    {d.signatures && <section><h3>{t('Signatures')}</h3><p>{t('{a} signed, {b} missing', { a: d.signatures.done.length, b: d.signatures.missing.length })}</p><div className="faces">{d.signatures.missing.map((p) => <Who key={p.id} p={p} size={28} sub={t('Missing')} />)}</div></section>}</>
}
export async function saveFile(wid: string, path: string, name: string) {
  const r = await fetch(`/api/w/${wid}${path}`, viewAs ? { headers: { 'x-view-as': viewAs } } : undefined)
  if (!r.ok) throw new Error(t((await r.json().catch(() => ({}))).error ?? 'The PDF could not be made. Try again.'))
  const a = document.createElement('a'), url = URL.createObjectURL(await r.blob())
  a.href = url; a.download = `${name.replace(/[\\/:*?"<>|]/g, ' ').trim() || 'document'}.pdf`; a.click(); setTimeout(() => URL.revokeObjectURL(url), 30_000)
}
const useRemove = (id: string, done: () => void) => { const { send } = useWs(); return async () => { if (!(await ask(t('Delete this document? This cannot be undone.')))) return; await send(`/docs/${id}`, 'DELETE'); refreshAll(); done() } }

/** Only for managing links, which have no page of their own. */
function DocDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const { can } = useWs(), data = useData<FullDoc>(`/docs/${id}`), [edit, set] = useState(false), [past, setPast] = useState(false), remove = useRemove(id, onClose)
  if (past && data.data) return <HistoryDialog id={id} policy={data.data.kind === 'policy'} onClose={() => setPast(false)} />
  if (edit && data.data) return <DocForm kind={data.data.kind} start={data.data} onClose={onClose} />
  return <Dialog wide title={data.data?.title ?? ''} onClose={onClose}><Load from={data}>{(d) => <><DocBody d={d} />
    {can('docs.manage') && <div className="row between"><Button kind="danger" onClick={remove}>{t('Delete')}</Button><span className="row"><Button kind="quiet" onClick={() => setPast(true)}><History size={16} />{t('History')}</Button><Button onClick={() => set(true)}><Pencil size={16} />{t('Edit')}</Button></span></div>}</>}</Load></Dialog>
}

/** A document on its own, to read it comfortably. */
export function DocPage({ id }: { id: string }) {
  const { ws, can } = useWs(), [, go] = useLocation(), data = useData<FullDoc>(`/docs/${id}`), d = data.data, [edit, set] = useState(false), [past, setPast] = useState(false), section = ws.pages.find((p) => p.template === (d?.kind === 'policy' ? 'policies' : 'docs')), back = `/c/${ws.id}/${section?.slug ?? ''}`
  const dirs = useFolders(d?.kind ?? 'doc').data ?? [], way = d ? trail(dirs, d.folderId) : [], banner = way.findLast((f) => f.banner), remove = useRemove(id, () => go(back))
  useEffect(() => { if (d) document.title = `${d.title} – ${ws.name}` }, [d?.title, ws])
  return <div className="doc-page"><header className="doc-bar"><Link href={back} className="company">{ws.theme.logo ? <img className="logo" src={ws.theme.logo} alt="" /> : <span className="logo">{ws.name[0]?.toUpperCase()}</span>}<b>{ws.name}</b></Link>
    {d && <span className="row doc-tools">{d.body && <><Button small kind="quiet" onClick={() => print()}><Printer size={17} /><span>{t('Print')}</span></Button><Button small kind="quiet" onClick={() => saveFile(ws.id, `/docs/${d.id}/pdf`, d.title)}><FileDown size={17} /><span>{t('Export PDF')}</span></Button></>}{can('docs.manage') && <Button small kind="quiet" onClick={() => setPast(true)}><History size={17} /><span>{t('History')}</span></Button>}{can('docs.manage') && !ws.me.viewing && <><IconButton label={t('Delete')} onClick={remove}><Trash2 size={18} /></IconButton><Button small onClick={() => set(true)}><Pencil size={16} />{t('Edit')}</Button></>}</span>}</header>
    <main>{data.error && !d ? <Empty action={<Link className="btn soft" href={back}>{t('Go back')}</Link>}>{data.error}</Empty> : !d ? <Skeleton /> : <article>
      {banner && <div className={`doc-cover ${banner.banner!.kind === 'image' ? 'has-image' : ''}`} style={banner.banner!.kind === 'image' ? { backgroundImage: `url(${JSON.stringify(banner.banner!.image)})` } : { backgroundColor: banner.color }} aria-hidden />}
      {way.length > 0 && <p className="doc-in">{way.map((f) => f.name).join(' / ')}</p>}<h1>{d.title}</h1><p className="muted doc-by">{t('{who}, {when}', { who: d.author.displayName, when: ago(d.at) })}</p><DocBody d={d} /></article>}</main>
    {past && d && <HistoryDialog id={d.id} policy={d.kind === 'policy'} onClose={() => setPast(false)} />}
    {edit && d && <DocForm kind={d.kind} start={d} onClose={() => set(false)} />}</div>
}

function DocForm({ kind, start, folder = '', onClose }: { kind: string; start?: FullDoc; folder?: string; onClose: () => void }) {
  const { ws, send } = useWs(), policy = kind === 'policy', [look, setLook] = useState(false), [link, setLink] = useState(!!start?.url)
  const [v, set] = useState({ kind, title: start?.title ?? '', body: start?.body ?? '', url: start?.url ?? '', roles: start?.roles ?? [], folderId: start?.folderId ?? folder })
  return <Dialog wide title={start ? t('Edit') : policy ? t('New policy') : t('New doc')} onClose={onClose}>
    <Segments label={t('What is it?')} value={link ? 'link' : 'text'} onChange={(x) => { setLink(x === 'link'); setLook(false) }} options={[['text', t('A text written here')], ['link', t('A link to another page')]]} />
    <Text label={t('Title')} value={v.title} onChange={(title) => set({ ...v, title })} />
    {link ? <><Text label={t('Link')} type="url" hint={policy ? t('People open it from here and then sign.') : t('Opening the document takes people straight there.')} placeholder="https://docs.google.com/…" value={v.url} onChange={(url) => set({ ...v, url })} />
      {policy && <Long label={`${t('Description')} (${t('optional')})`} rows={3} value={v.body} onChange={(body) => set({ ...v, body })} />}</>
      : look ? <div className="preview"><Md>{v.body}</Md></div> : <Long label={t('Text')} hint={t('You can use Markdown: # titles, **bold**, - lists and [links](https://…).')} rows={14} value={v.body} onChange={(body) => set({ ...v, body })} />}
    <FolderSelect label={t('Folder')} none={t('No folder')} kind={kind} value={v.folderId} onChange={(folderId) => set({ ...v, folderId })} />
    <RolePicker label={t('Who can read it')} roles={ws.roles} value={v.roles} onChange={(roles) => set({ ...v, roles })} />
    {start && policy && <p className="muted">{link ? t('If you change the link or the description, everyone has to sign again.') : t('If you change the text, everyone has to sign again.')}</p>}
    <div className="row between">{link ? <span /> : <Button kind="quiet" onClick={() => setLook(!look)}>{look ? t('Keep writing') : t('Preview')}</Button>}<Button kind="main" disabled={!v.title.trim() || !(link ? v.url : v.body).trim()} onClick={async () => { await send(start ? `/docs/${start.id}` : '/docs', start ? 'PUT' : 'POST', { ...v, url: link ? v.url : '', body: link && !policy ? '' : v.body }); refreshAll(); toast(t('Saved')); onClose() }}>{t('Save')}</Button></div>
  </Dialog>
}
