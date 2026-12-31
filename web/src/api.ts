import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import type { ReactNode } from 'react'
import type { Question } from '../../shared/forms.ts'
import type { Block, PageLook, Collection, Page, Perm, Person, Role, SessionType, Team, Workspace } from '../../shared/types.ts'
import { tServer } from './i18n.ts'

/** While someone looks at the dashboard as another person, every request says so. */
export let viewAs = (() => { try { return sessionStorage.viewAs ?? '' } catch { return '' } })()
export function setViewAs(x: string) { viewAs = x; try { if (x) sessionStorage.viewAs = x; else delete sessionStorage.viewAs } catch { /* private mode */ } }

/** This browser's stream, so the server doesn't echo our own changes back. */
let clientId = ''
export type Here = { id: number; at: string; displayName: string; avatar: string }
/** Listens for what other people change. Reconnects on its own and sleeps while the tab is hidden. */
export function connect(wid: string, on: { change: (topic: string) => void; online: (x: Here[]) => void; notify: () => void }) {
  let source: EventSource | null = null, sleep = 0, missed = false
  const open = () => {
    if (source || viewAs) return
    source = new EventSource(`/api/w/${wid}/events`)
    source.addEventListener('hello', (e) => { clientId = JSON.parse(e.data).id; if (missed) { missed = false; on.change('*') } })
    source.addEventListener('change', (e) => on.change(JSON.parse(e.data).topic))
    source.addEventListener('online', (e) => on.online(JSON.parse(e.data)))
    source.addEventListener('notify', () => on.notify())
    source.onerror = () => { missed = true; if (source?.readyState === EventSource.CLOSED) { source = null; setTimeout(open, 5000) } }
  }
  const close = () => { source?.close(); source = null; clientId = '' }
  const seen = () => { clearTimeout(sleep); if (document.hidden) sleep = window.setTimeout(() => { missed = true; close() }, 60_000); else open() }
  document.addEventListener('visibilitychange', seen)
  open()
  return () => { document.removeEventListener('visibilitychange', seen); clearTimeout(sleep); close() }
}
export const hasStream = () => clientId
export const sayWhere = (wid: string, at: string) => { if (clientId) call(`/w/${wid}/here`, 'POST', { id: clientId, at }).catch(() => {}) }

export async function call<T = any>(path: string, method = 'GET', body?: unknown): Promise<T> {
  let res: Response
  try {
    const headers: Record<string, string> = viewAs && /^\/(w|forms)\//.test(path) ? { 'x-view-as': viewAs } : {}
    if (clientId) headers['x-client'] = clientId
    if (body !== undefined && !(body instanceof FormData)) headers['content-type'] = 'application/json'
    res = await fetch('/api' + path, { method, headers, body: body instanceof FormData ? body : body !== undefined ? JSON.stringify(body) : undefined })
  } catch { throw new Error(tServer('The server does not answer. Check your connection.')) }
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw Object.assign(new Error(tServer(data.error ?? 'Something failed on the server. The details are in its log.')), { status: res.status })
  return data
}

export type Boot = {
  brand: Pick<Workspace, 'name' | 'theme' | 'fonts' | 'signIn' | 'language'> | null
  demo: boolean; /** Creating the company that the demo will show. */ newDemo: boolean; needsOwner: boolean; oauth: boolean; phrase: boolean
  user: (Person & { instanceOwner: boolean }) | null
  workspaces: { id: string; name: string; logo: string; accent: string }[]
}
export type WsData = Workspace & {
  storage: { kind: 'supabase' | 'mongodb' | null; required: boolean; failing: boolean }
  pages: Page[]; roles: Role[]; collections: Collection[]; teams: Pick<Team, 'id' | 'name' | 'color'>[]; sessionTypes: SessionType[]
  me: Person & { roles: string[]; tokens: string[]; rank: number; maxRank: number; roleName: string; perms: Perm[]; isOwner: boolean; heads: string[]; leads: boolean; viewing?: string }
}
export type WsContext = { ws: WsData; reload: () => Promise<void>; can: (p: Perm) => boolean; send: <T = any>(path: string, method?: string, body?: unknown) => Promise<T> }

export const WsCtx = createContext<WsContext>(null as unknown as WsContext)
export const useWs = () => useContext(WsCtx)

/** True inside the wizard, where there is no real data yet and blocks show examples. */
export const SampleCtx = createContext(false)

/** The form a public page belongs to. */
export type FormData_ = {
  company: Pick<Workspace, 'id' | 'name' | 'theme' | 'fonts' | 'language'>
  form: { id: string; slug: string; name: string; fields: Question[]; blocks: Block[]; look: PageLook; button: string; thanks: string; anonymous: boolean } | null
  why: string; user: Person | null; mine: { id: string; status: string; reply: string; at: number }[]
}
export type FormContext = { name: string; data?: FormData_; reload: () => Promise<void>; signIn?: ReactNode }
export const FormCtx = createContext<FormContext | null>(null)

/** Everyone connected right now. */
/** Opens something from anywhere: a session, a task, a document… */
export const OpenCtx = createContext<(kind: string, id: string) => void>(() => {})
export const OnlineCtx = createContext<Here[]>([])

// Lists on screen listen to the topics that can change them.
type Listener = { topics: string[]; load: () => void }
const listeners = new Set<Listener>()
const LINKS: Record<string, string[]> = {
  activity: ['ready', 'tracker', 'widget', 'activity', 'quotas', 'leaderboard', 'stat', 'staff'], sessions: ['ready', 'widget', 'sessions', 'session-setup', 'report', 'quotas', 'stat', 'staff'], quotas: ['ready', 'widget', 'quotas', 'staff'], notices: ['ready', 'widget', 'notices', 'quotas', 'stat', 'staff'], proposals: ['ready', 'proposals', 'staff', 'people', 'widget'], sanctions: ['ready', 'sanctions', 'staff', 'widget'], staff: ['departments', 'tasks', 'ready', 'proposals', 'sanctions', 'widget', 'staff', 'people', 'leaderboard', 'stat'], log: ['widget', 'staff'],
  roles: ['departments', 'tasks', 'ready', 'widget', 'staff', 'people', 'stat', 'forms'], teams: ['departments', 'tasks', 'widget', 'staff', 'people', 'permissions', 'forms'], access: ['departments', 'tasks', 'widget', 'staff', 'people', 'permissions'], 'profile-fields': ['widget', 'staff'], promotion: ['ready', 'staff', 'proposals'], tasks: ['tasks'], cases: ['cases'], 'session-setup': ['session-setup'], automations: ['automations'], courses: ['courses', 'ready', 'staff'], departments: ['departments', 'widget', 'staff', 'people', 'tasks', 'permissions'], sync: ['departments', 'tasks', 'ready', 'widget', 'staff', 'people', 'stat'],
  docs: ['docs', 'widget'], 'doc-folders': ['docs', 'doc-folders', 'widget'], forms: ['forms', 'widget'], submissions: ['submissions', 'forms', 'widget'], answers: ['answers', 'forms', 'widget'],
}
/** What the whole company depends on: menu, look, ranks... */
export const STRUCTURE = ['', 'workspace', 'pages', 'nav', 'roles', 'teams', 'access', 'departments', 'session-types', 'collections', 'media', 'design', 'profile-fields', 'storage', 'dialogs', 'discipline', 'promotion', '*']
const pathTopic = (path: string) => path.split(/[/?]/)[1]
export const refreshTopic = (topic: string) => { const hit = LINKS[topic] ?? [topic]; for (const l of listeners) if (topic === '*' || l.topics.some((x) => hit.includes(x) || (x === 'today' && !['activity', 'notifications', 'online', 'log'].includes(topic)))) l.load() }
export const refreshAll = () => refreshTopic('*')

// The last answer of each list, so going back to a section shows it at once while it is checked again.
const cache = new Map<string, unknown>()
export const forget = () => cache.clear()
export function useData<T>(path: string | null, sample?: T) {
  const { ws, send } = useWs(), isSample = useContext(SampleCtx), key = `${ws.id}|${viewAs}|${path}`
  const [state, set] = useState<{ key: string; data?: T; error?: string }>({ key, data: cache.get(key) as T | undefined })
  const load = useCallback(() => {
    if (!path || isSample) return
    let live = true
    send<T>(path).then((data) => { cache.set(key, data); if (cache.size > 200) cache.delete(cache.keys().next().value!); if (live) set({ key, data }) }, (e) => live && set((s) => ({ ...s, key, error: e.message, data: e.status === 403 || e.status === 404 ? undefined : s.data })))
    return () => { live = false }
  }, [key, isSample])
  useEffect(() => {
    let stop = load()
    const me: Listener = { topics: [path ? pathTopic(path) : ''], load: () => { stop?.(); stop = load() } }
    listeners.add(me)
    return () => { stop?.(); listeners.delete(me) }
  }, [load])
  if (isSample) return { data: sample, error: undefined }
  return state.key === key ? state : { data: cache.get(key) as T | undefined, error: undefined }
}
