import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
import { flushSync } from 'react-dom'
import { Link, Redirect, Route, Router, Switch, useLocation, type AroundNavHandler } from 'wouter'
import { Menu, Search } from 'lucide-react'
import { DEFAULT_THEME } from '../../shared/types.ts'
import { call, connect, forget, OnlineCtx, OpenCtx, refreshAll, refreshTopic, setViewAs, STRUCTURE, useWs, viewAs, WsCtx, type Boot, type Here, type WsContext, type WsData } from './api.ts'
import { Canvas, lookStyle } from './Canvas.tsx'
import { loadLang, setLang, setWords, t } from './i18n.ts'
import { Icon } from './icons.tsx'
import { CreateMenu, NewDialog, PageBar, useNew, type New } from './PageBar.tsx'
import { PageAudience } from './Audience.tsx'
import { Bell } from './Bell.tsx'
import { DocPage, openDoc } from './blocks/docs.tsx'
import { Sidebar } from './Sidebar.tsx'
import { SignIn } from './SignIn.tsx'
import { applyTheme, darkQuery, loadFonts } from './theme.ts'
import { ask, Asker, Button, Empty, IconButton, Loading, Toasts, toast } from './ui.tsx'

// Everything that only some people open is downloaded when it is needed.
const Editor = lazy(() => import('./Editor.tsx').then((m) => ({ default: m.Editor })))
const MenuEditor = lazy(() => import('./MenuEditor.tsx').then((m) => ({ default: m.MenuEditor })))
const Settings = lazy(() => import('./Settings.tsx').then((m) => ({ default: m.Settings })))
const PersonPage = lazy(() => import('./Person.tsx').then((m) => ({ default: m.PersonPage })))
const NewCompany = lazy(() => import('./Wizard.tsx').then((m) => ({ default: m.NewCompany })))
const DemoPeople = lazy(() => import('./DemoPeople.tsx').then((m) => ({ default: m.DemoPeople })))
const ReportPage = lazy(() => import('./Report.tsx').then((m) => ({ default: m.ReportPage })))
const CommandPalette = lazy(() => import('./Palette.tsx').then((m) => ({ default: m.CommandPalette })))
const TaskDialog = lazy(() => import('./Tasks.tsx').then((m) => ({ default: m.TaskDialog })))
const CaseDialog = lazy(() => import('./Cases.tsx').then((m) => ({ default: m.CaseDialog })))
const SessionDialog = lazy(() => import('./Sessions.tsx').then((m) => ({ default: m.SessionDialog })))
const CourseDialog = lazy(() => import('./Training.tsx').then((m) => ({ default: m.CourseDialog })))
const ProposalsDialog = lazy(() => import('./Discipline.tsx').then((m) => ({ default: m.ProposalsDialog })))
const Setup = lazy(() => import('./Wizard.tsx').then((m) => ({ default: m.Setup })))
const DatabaseGate = lazy(() => import('./Storage.tsx').then((m) => ({ default: m.DatabaseGate })))
const forms = () => import('./Forms.tsx')
const FormDesign = lazy(() => forms().then((m) => ({ default: m.FormDesign })))
const FormPage = lazy(() => forms().then((m) => ({ default: m.FormPage })))
const FormsPage = lazy(() => forms().then((m) => ({ default: m.FormsPage })))
const PublicForm = lazy(() => forms().then((m) => ({ default: m.PublicForm })))

/** Moving between sections fades the old one into the new one, where the browser can. */
const fade: AroundNavHandler = (go, to, options) => {
  if (!document.startViewTransition || matchMedia('(prefers-reduced-motion: reduce)').matches) return go(to, options)
  document.startViewTransition(() => flushSync(() => go(to, options)))
}

export function App() {
  const [boot, set] = useState<Boot | null>(null), [error, setError] = useState('')
  const load = useCallback(async () => { try { set(await call('/boot')) } catch (e) { setError((e as Error).message) } }, [])
  useEffect(() => { applyTheme(DEFAULT_THEME); load() }, [])
  if (!boot) return error ? <Empty action={<Button onClick={() => location.reload()}>{t('Try again')}</Button>}>{error}</Empty> : <Loading />
  return <Router aroundNav={fade}><Suspense fallback={<Loading />}>
    <Switch><Route path="/f/:wid/:slug">{(p) => <PublicForm wid={p.wid} slug={p.slug} boot={boot} reboot={load} />}</Route><Route>{!boot.user ? <SignIn boot={boot} onDone={load} /> : <Switch>
      <Route path="/new">{boot.user.instanceOwner ? <NewCompany boot={boot} onDone={load} /> : <Redirect to="/" />}</Route>
      <Route path="/c/:wid/*?">{(p) => <Company key={p.wid} wid={p.wid} boot={boot} reboot={load} />}</Route>
      <Route>{boot.workspaces[0] ? <Redirect to={`/c/${boot.workspaces[0].id}`} replace /> : boot.user.instanceOwner ? <Redirect to="/new" replace /> : <Empty action={<Button onClick={async () => { await call('/auth/logout', 'POST'); await load() }}>{t('Sign out')}</Button>}>{t("Your rank doesn't have access yet. Ask someone from the team, then sign in again.")}</Empty>}</Route>
    </Switch>}</Route></Switch></Suspense>
    <Toasts /><Asker />
  </Router>
}

function Company({ wid, boot, reboot }: { wid: string; boot: Boot; reboot: () => Promise<void> }) {
  const [ws, set] = useState<WsData | null>(null), [error, setError] = useState('')
  const reload = useCallback(async () => { const d = await call<WsData>(`/w/${wid}`); await loadLang(d.language); setLang(d.language); setWords(d.words); loadFonts(d.fonts); applyTheme(d.theme); set(d) }, [wid])
  useEffect(() => { reload().catch((e) => { if (viewAs) { setViewAs(''); location.reload() } else setError(e.message) }) }, [reload])
  useEffect(() => { if (!ws) return; document.title = ws.name; document.querySelector('link[rel=icon]')?.setAttribute('href', ws.theme.logo || '/icon.svg'); const f = () => applyTheme(ws.theme); darkQuery.addEventListener('change', f); return () => darkQuery.removeEventListener('change', f) }, [ws])
  const [here, setHere] = useState<Here[]>([]), again = useRef(reload); again.current = reload
  useEffect(() => { forget(); return connect(wid, {
    change: (topic) => { if (STRUCTURE.includes(topic)) again.current().catch(() => {}); refreshTopic(topic) },
    online: setHere, notify: () => refreshTopic('notifications'),
  }) }, [wid])
  const ctx = useMemo<WsContext | null>(() => ws && { ws, reload: async () => { await reload(); await reboot() }, can: (p) => ws.me.perms.includes(p), send: (path, method, body) => call(`/w/${wid}${path === '/' ? '' : path}`, method, body) }, [ws, reload])
  if (error) return <Empty action={<Link className="btn soft" href="/">{t('Go back')}</Link>}>{error}</Empty>
  if (!ctx || !ws) return <Loading />
  return <OnlineCtx.Provider value={here}><WsCtx.Provider value={ctx}><div key={ws.language + JSON.stringify(ws.words)} className="lang-root">{ws.me.viewing && <div className="viewing" role="status"><span>{t('You are seeing the dashboard as {name}', { name: ws.me.viewing })}</span><button type="button" onClick={() => { setViewAs(''); location.assign(`/c/${ws.id}/settings/permissions`) }}>{t('Back to yourself')}</button></div>}{ws.storage.failing && !ws.setupStep && <Link className="viewing db-warn" href={`/c/${ws.id}/settings/database`}>{t('Your database does not answer. Changes wait here until it does.')}</Link>}{ws.setupStep && ctx.can('admin') ? <Setup boot={boot} /> : ws.storage.required && !ws.storage.kind ? <DatabaseGate /> : <Switch>
    <Route path="/c/:wid/doc/:id">{(p) => <DocPage key={p.id} id={p.id} />}</Route>
    <Route path="/c/:wid/report/:week?">{(p) => <ReportPage week={p.week} />}</Route>
    <Route path="/c/:wid/edit/:pid">{(p) => <EditPage id={p.pid} />}</Route>
    <Route path="/c/:wid/forms/:fid/design">{(p) => <FormDesign id={p.fid} />}</Route>
    <Route path="/c/:wid/menu-editor"><MenuPage boot={boot} /></Route>
    <Route>{boot.newDemo && !ws.me.viewing && <DemoBar />}<Shell boot={boot} /></Route></Switch>}</div></WsCtx.Provider></OnlineCtx.Provider>
}

function DemoBar() {
  const [people, set] = useState(false)
  const save = async () => { if (!(await ask(t('Save it as the demo? It takes the place of the one that was there.'), t('Save as the demo'), true))) return; try { await call('/demo/save', 'POST'); toast(t('Saved. Close the demo if you have it open, and open it again to see this one.')) } catch (e) { toast((e as Error).message, true) } }
  const fill = async () => { try { const { n } = await call<{ n: number }>('/demo/fill', 'POST', { id: location.pathname.split('/')[2] }); toast(n ? t('Done. Everything can be changed or deleted.') : t('Nothing was empty.')); refreshAll() } catch (e) { toast((e as Error).message, true) } }
  return <div className="viewing demo-bar" role="status"><span>{t('You are creating the demo')}</span><button type="button" onClick={() => set(true)}>{t('People')}</button><button type="button" title={t('Adds posts, documents, tasks, courses and more wherever there is nothing yet')} onClick={fill}>{t('Fill with examples')}</button><button type="button" onClick={save}>{t('Save as the demo')}</button>{people && <Suspense><DemoPeople onClose={() => set(false)} /></Suspense>}</div>
}

function EditPage({ id }: { id: string }) {
  const { ws, send, reload } = useWs(), [, go] = useLocation(), [dirty, setDirty] = useState(false), page = ws.pages.find((p) => p.id === id), rev = useRef(page?.rev ?? 1), [round, setRound] = useState(0)
  if (!page?.canEdit) return <Redirect to={`/c/${ws.id}`} />
  const leave = async () => { if (!dirty || (await ask(t('Your changes to this canvas are not saved.'), t('Leave without saving')))) go(`/c/${ws.id}/${page.slug}`) }
  const save = async (doc: object, saved: () => void, force = false): Promise<void> => {
    try { rev.current = (await send(`/pages/${page.id}/blocks`, 'PUT', { ...doc, rev: rev.current, force })).rev; saved(); await reload(); toast(t('Saved')) }
    catch (e) {
      if ((e as { status?: number }).status !== 409) throw e
      if (await ask(t('Someone saved this section while you were editing. If you save yours, theirs stays in Earlier versions.'), t('Save mine'), true)) return save(doc, saved, true)
    }
  }
  // Without changes of our own, the canvas follows what others save.
  if (!dirty && page.rev > rev.current) { rev.current = page.rev; setRound(round + 1) }
  return <Editor key={round} page={page} onDirty={setDirty} header={(doc, d, saved) => <><Button kind="quiet" onClick={leave}>{t('Exit')}</Button><h1 className="editor-title"><Icon name={page.icon} size={18} />{page.name}</h1><Button kind="main" disabled={!d} onClick={() => save(doc, saved)}>{d ? t('Save changes') : t('Saved')}</Button></>} />
}

function MenuPage({ boot }: { boot: Boot }) {
  const { ws, send, reload, can } = useWs(), [, go] = useLocation(), [dirty, setDirty] = useState(false)
  if (!can('design')) return <Redirect to={`/c/${ws.id}`} />
  return <MenuEditor boot={boot} onDirty={setDirty} header={(nav, d, saved) => <><Button kind="quiet" onClick={async () => { if (!dirty || (await ask(t('Your changes to the menu are not saved.'), t('Leave without saving')))) go(`/c/${ws.id}`) }}>{t('Exit')}</Button><h1 className="editor-title">{t('Menu')}</h1>
    <Button kind="main" disabled={!d} onClick={async () => { await send('/nav', 'PUT', nav); saved(); await reload(); toast(t('Saved')) }}>{d ? t('Save changes') : t('Saved')}</Button></>} />
}

function Shell({ boot }: { boot: Boot }) {
  const { ws, can } = useWs(), [path, go] = useLocation(), [slim, setSlim] = useState(() => { try { return localStorage.slim === '1' } catch { return false } })
  const [drawer, setDrawer] = useState(false), [task, setTask] = useState(''), [course, setCourse] = useState(''), [kase, setCase] = useState(''), [session, setSession] = useState(''), [search, setSearch] = useState(false), [proposals, setProposals] = useState(false), [audience, setAudience] = useState(false), [make, setMake] = useState<New | null>(null)
  const news = useNew()
  useEffect(() => { const k = (e: KeyboardEvent) => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setSearch((x) => !x) }
    // A slash searches, as in most places, unless they are writing.
    else if (e.key === '/' && !e.metaKey && !e.ctrlKey && !(e.target as HTMLElement).closest('input, textarea, select, [contenteditable], dialog')) { e.preventDefault(); setSearch(true) }
  }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [])
  const bell = <Bell onDoc={(id) => openDoc(ws.id, id)} onTask={setTask} onCourse={setCourse} onCase={setCase} onSession={setSession} onProposals={() => setProposals(true)} />
  const place = path.split('/').slice(0, 5).join('/')
  useEffect(() => { setDrawer(false); scrollTo(0, 0) }, [place])
  const [, , , slug, tab, sub] = path.split('/'), inSettings = slug === 'settings' || slug === 'forms', style = ws.nav.style, who = slug === 'people' && /^\d+$/.test(tab ?? '') ? Number(tab) : 0
  const page = ws.pages.find((p) => p.slug === slug) ?? ws.pages.find((p) => p.id === ws.nav.items.find((i) => i.kind === 'page' && ws.pages.some((x) => x.id === i.pageId))?.pageId)
  const small = slim && style.collapse && style.position !== 'top'
  const open = useCallback((kind: string, id: string) => { if (kind === 'sign') openDoc(ws.id, id); else if (kind === 'proposals') setProposals(true); else ({ session: setSession, task: setTask, course: setCourse, case: setCase } as Record<string, (id: string) => void>)[kind]?.(id) }, [ws.id])
  return <OpenCtx.Provider value={open}><div className={`shell pos-${style.position} ${small ? 'slim' : ''} ${drawer ? 'open' : ''}`} style={{ '--side': small ? '76px' : `${style.width}px` } as CSSProperties}>
    <header className="topbar"><IconButton label={t('Open menu')} onClick={() => setDrawer(true)}><Menu size={22} /></IconButton><b>{slug === 'forms' ? t('Forms') : inSettings ? t('Settings') : who ? t('Profile') : page?.name}</b><CreateMenu small onPick={setMake} /><IconButton label={t('Search')} onClick={() => setSearch(true)}><Search size={20} /></IconButton>{bell}</header>
    {drawer && <div className="scrim" onClick={() => setDrawer(false)} />}
    <Sidebar boot={boot} nav={ws.nav} slim={small} onSlim={() => { setSlim(!slim); try { localStorage.slim = slim ? '0' : '1' } catch { /* private mode */ } }} onProfile={() => go(`/c/${ws.id}/people/${ws.me.id}`)} onSearch={() => setSearch(true)} bell={bell} />
    <main className="content" style={!inSettings && !who && page ? lookStyle(page.look) : undefined}>{slug === 'forms' ? tab ? <FormPage key={tab} id={tab} tab={sub ?? 'answers'} /> : <FormsPage /> : inSettings ? <Settings tab={tab} /> : who ? <PersonPage key={who} id={who} tab={sub ?? ''} /> : page ? <>
      <PageBar page={page} onAudience={() => setAudience(true)} onPick={setMake} />
      <Canvas key={page.id} blocks={page.blocks} width={page.look.width} exact={page.look.exact} /></> : <Empty>{t('There are no sections for your rank yet.')}</Empty>}</main>
    <Suspense>
    {make && <NewDialog kind={make} onClose={() => setMake(null)} onCase={setCase} />}
    {audience && page && <PageAudience key={page.id} page={page} onClose={() => setAudience(false)} />}
    {proposals && <ProposalsDialog onClose={() => setProposals(false)} />}
    {task && <TaskDialog id={task} onClose={() => setTask('')} />}{kase && <CaseDialog id={kase} onClose={() => setCase('')} />}{session && <SessionDialog id={session} onClose={() => setSession('')} />}{course && <CourseDialog id={course} onClose={() => setCourse('')} />}
    {search && <CommandPalette onClose={() => setSearch(false)} onPerson={(id) => go(`/c/${ws.id}/people/${id}`)} onDoc={(id) => openDoc(ws.id, id)} onNew={setMake} news={news} />}
    </Suspense>
  </div></OpenCtx.Provider>
}
