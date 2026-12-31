// Types and catalogs used by both the server and the web app.
import type { Discipline } from './discipline.ts'
import type { Promotion } from './promotion.ts'
import type { MiniForm, MiniId } from './mini.ts'
import type { ProfileField } from './profile.ts'

export const COLS = 24
/** The smallest a block can be, in squares of the canvas. */
export const MIN_SIZE = 0.25

export const BLOCK_TYPES = [
  'text', 'image', 'shape', 'button', 'wall', 'sessions', 'quotas', 'activity',
  'leaderboard', 'notices', 'staff', 'docs', 'collection', 'stat', 'icon', 'video', 'form', 'forms', 'online',
  'rich', 'callout', 'countdown', 'clock', 'links', 'poll', 'pinned', 'heatmap', 'goal', 'hours', 'groups', 'quota-done', 'next-session', 'hosts', 'calendar',
  'birthdays', 'newcomers', 'org', 'ranks', 'spotlight', 'times', 'career', 'to-sign', 'signatures', 'answers', 'list-chart', 'top-entries', 'proposals', 'sanctions', 'ready', 'tasks', 'courses', 'departments', 'report', 'cases', 'today', 'plays',
] as const
export type BlockType = (typeof BLOCK_TYPES)[number]
/** Blocks that show one of the company's lists. */
export const LIST_BLOCKS: BlockType[] = ['collection', 'list-chart', 'top-entries']

export type Block = {
  id: string
  /** Name shown in the list of layers. */
  name?: string
  locked?: boolean
  hidden?: boolean
  /** How it behaves on phones, where blocks are stacked. */
  phone?: { order?: number; hide?: boolean }
  type: BlockType
  /** In squares of the canvas ("studs"): 24 across, and as many as needed down. They can have decimals. */
  x: number; y: number; w: number; h: number
  /** Content settings, different for each block type. */
  props: Record<string, any>
  /** Look of the frame around the content. */
  style: {
    fill?: 'card' | 'none' | 'accent' | 'ink' | 'custom' | 'gradient' | 'image'
    color?: string
    /** Second color and direction of a gradient. */
    color2?: string
    angle?: number
    image?: string
    fit?: 'cover' | 'contain' | 'tile'
    /** Darkens a background image so text on top can be read. */
    dim?: number
    padding?: number
    shadow?: 'none' | 'soft' | 'strong'
    borderWidth?: number
    borderColor?: string
    rotate?: number
    /** Main color and title of this block only. */
    accent?: string
    titleSize?: number
    font?: string
    text?: string
    radius?: number
    opacity?: number
  }
}

export type Page = {
  id: string
  slug: string
  name: string
  icon: string
  template: string
  roles: string[]
  hidden: boolean
  position: number
  blocks: Block[]
  look: PageLook
  /** People who can edit this canvas without the general permission. */
  editors: Audience
  /** Grows with every save, to notice when two people edit at once. */
  rev: number
  canEdit?: boolean
}

/** Background and width of one section. Empty values follow the general look. */
export type PageLook = { color?: string; image?: string; fit?: 'cover' | 'tile'; dim?: number; width?: number; /** Keeps the exact heights of the canvas, even if blocks have room to spare. */ exact?: boolean }

export type Theme = {
  accent: string
  mode: 'light' | 'dark' | 'auto'
  sidebar: 'plain' | 'ink' | 'accent'
  radius: number
  /** A key of FONTS, or "custom:<id>" for an uploaded one. */
  headingFont: string
  bodyFont: string
  headingWeight: number
  fontSize: number
  logo: string
  /** Exact colors for each brightness. Missing ones are worked out. */
  light: Palette
  dark: Palette
  bgImage: string
  bgFit: 'cover' | 'tile'
  bgDim: number
  gap: number
  width: number
  shadow: 'none' | 'soft' | 'strong'
  cardBorder: boolean
  buttonRadius: number
  css: string
}
export const PALETTE = ['bg', 'surface', 'text', 'muted', 'line', 'button', 'buttonText'] as const
export type Palette = Partial<Record<(typeof PALETTE)[number], string>>

export const DEFAULT_THEME: Theme = {
  accent: '#0D69AC', mode: 'light', sidebar: 'plain', radius: 14,
  headingFont: 'bricolage', bodyFont: 'onest', headingWeight: 700, fontSize: 15.5, logo: '',
  light: {}, dark: {}, bgImage: '', bgFit: 'cover', bgDim: 0, gap: 10, width: 1240, shadow: 'none', cardBorder: true, buttonRadius: 14, css: '',
}

export const FONTS: Record<string, { label: string; css: string }> = {
  bricolage: { label: 'Bricolage Grotesque', css: "'Bricolage Grotesque Variable', sans-serif" },
  onest: { label: 'Onest', css: "'Onest Variable', sans-serif" },
  figtree: { label: 'Figtree', css: "'Figtree Variable', sans-serif" },
  nunito: { label: 'Nunito', css: "'Nunito Variable', sans-serif" },
  grotesk: { label: 'Space Grotesk', css: "'Space Grotesk Variable', sans-serif" },
  system: { label: 'System', css: 'system-ui, sans-serif' },
  serif: { label: 'Serif', css: "Georgia, 'Times New Roman', serif" },
}

export type Font = { id: string; name: string; url: string }

export const NAV_KINDS = ['page', 'link', 'heading', 'text', 'image', 'divider', 'space'] as const
export type NavItem = {
  id: string; kind: (typeof NAV_KINDS)[number]
  pageId?: string; label?: string; icon?: string; href?: string; src?: string; size?: number; color?: string
}
export type NavStyle = {
  position: 'left' | 'right' | 'top'
  width: number; floating: boolean
  bg: string; image: string; dim: number; text: string
  activeBg: string; activeText: string; active: 'fill' | 'line' | 'text'
  font: string; fontSize: number; itemHeight: number; gap: number; radius: number
  icons: boolean; iconSize: number
  brand: 'row' | 'stack' | 'logo' | 'name'; logoSize: number
  profile: 'full' | 'avatar'; collapse: boolean
}
export type Nav = { items: NavItem[]; style: NavStyle }
export const DEFAULT_NAV_STYLE: NavStyle = {
  position: 'left', width: 256, floating: false, bg: '', image: '', dim: 0, text: '', activeBg: '', activeText: '', active: 'fill',
  font: '', fontSize: 15.5, itemHeight: 42, gap: 2, radius: 12, icons: true, iconSize: 19, brand: 'row', logoSize: 36, profile: 'full', collapse: true,
}

/** What people see before signing in, if a company decides to show itself there. */
export type SignInLook = { on: boolean; title: string; text: string; image: string }

export type FieldType = 'text' | 'long' | 'number' | 'date' | 'select' | 'check' | 'link' | 'member'
export type CollectionField = { id: string; name: string; type: FieldType; options?: string[]; required?: boolean }
export type Collection = {
  id: string; name: string; fields: CollectionField[]
  voting: boolean; viewRoles: Audience; addRoles: Audience; manageRoles: Audience
}

export type SlotDef = { name: string; count: number }
export type SessionType = { id: string; name: string; color: string; slots: SlotDef[]; /** The game it happens in. Empty: any of them. */ place?: string }

export const PERMS = [
  { key: 'access', group: 'Entry', label: 'Can sign in' },
  { key: 'wall.view', group: 'Wall', label: 'Read posts' },
  { key: 'wall.post', group: 'Wall', label: 'Write posts' },
  { key: 'wall.pin', group: 'Wall', label: 'Pin posts' },
  { key: 'wall.delete', group: 'Wall', label: 'Delete any post' },
  { key: 'sessions.view', group: 'Sessions', label: 'See sessions' },
  { key: 'sessions.claim', group: 'Sessions', label: 'Claim spots' },
  { key: 'sessions.host', group: 'Sessions', label: 'Schedule own sessions' },
  { key: 'sessions.manage', group: 'Sessions', label: 'Edit and delete any session' },
  { key: 'sessions.types', group: 'Sessions', label: 'Edit session types' },
  { key: 'activity.all', group: 'Activity', label: "See everyone's activity and quota progress" },
  { key: 'activity.manage', group: 'Activity', label: 'Add and remove minutes' },
  { key: 'quotas.manage', group: 'Activity', label: 'Create quotas and mark the ones done by hand' },
  { key: 'notices.request', group: 'Notices', label: 'Request time off' },
  { key: 'notices.manage', group: 'Notices', label: 'Approve or deny requests' },
  { key: 'staff.view', group: 'Staff', label: 'See the staff list' },
  { key: 'staff.notes', group: 'Staff', label: 'Read notes and warnings' },
  { key: 'staff.write', group: 'Staff', label: 'Write notes and warnings' },
  { key: 'staff.delete', group: 'Staff', label: 'Delete notes and warnings' },
  { key: 'staff.sanction', group: 'Staff', label: 'Give and take back sanctions' },
  { key: 'staff.propose', group: 'Staff', label: 'Propose promotions and demotions' },
  { key: 'staff.info', group: 'Staff', label: 'Edit the details of people below them' },
  { key: 'staff.rank', group: 'Staff', label: 'Change ranks in the Roblox group' },
  { key: 'forms.review', group: 'Forms', label: 'Review the answers of every form' },
  { key: 'forms.manage', group: 'Forms', label: 'Create and edit forms' },
  { key: 'cases.manage', group: 'Cases', label: 'Attend to the questions, complaints and reports people send' },
  { key: 'tasks.manage', group: 'Tasks and training', label: 'Give tasks to anyone and see them all' },
  { key: 'courses.manage', group: 'Tasks and training', label: 'Write courses, follow everyone and sign them off' },
  { key: 'docs.view', group: 'Docs and policies', label: 'Read and sign documents' },
  { key: 'docs.manage', group: 'Docs and policies', label: 'Write documents' },
  { key: 'docs.signatures', group: 'Docs and policies', label: 'See who signed' },
  { key: 'records.manage', group: 'Custom lists', label: 'Edit and delete any entry' },
  { key: 'lists', group: 'Custom lists', label: 'Create lists and change their fields' },
  { key: 'design', group: 'Design', label: 'Edit sections and menu' },
  { key: 'look', group: 'Design', label: 'Edit colors, fonts and texts' },
  { key: 'company', group: 'Workspace', label: 'Edit name, language and time zone' },
  { key: 'permissions', group: 'Workspace', label: 'Give the permissions they already have to people below them' },
  { key: 'automations', group: 'Workspace', label: 'Create automations. They act with the permissions of whoever writes them' },
  { key: 'integrations', group: 'Workspace', label: 'Change keys and webhooks' },
  { key: 'audit', group: 'Workspace', label: 'Read the log' },
  { key: 'admin', group: 'Workspace', label: 'Full control: every permission above' },
] as const

export type Perm = (typeof PERMS)[number]['key']
export const PERM_KEYS = PERMS.map((p) => p.key) as Perm[]

const STAFF: Perm[] = ['access', 'wall.view', 'sessions.view', 'sessions.claim', 'notices.request', 'staff.view', 'docs.view']
export const PERM_PRESETS: Record<'none' | 'staff' | 'manager' | 'admin', Perm[]> = {
  none: [], staff: STAFF,
  manager: [...STAFF, 'wall.post', 'wall.pin', 'wall.delete', 'sessions.host', 'sessions.manage', 'sessions.types', 'activity.all', 'activity.manage', 'quotas.manage', 'notices.manage',
    'staff.notes', 'staff.write', 'staff.delete', 'staff.sanction', 'staff.propose', 'staff.info', 'forms.review', 'docs.manage', 'docs.signatures', 'tasks.manage', 'courses.manage', 'records.manage'],
  admin: ['access', 'admin'],
}

/**
 * Who something is for. Each entry is a rank id, "g:<team id>" or "u:<user id>". An empty list means everyone.
 */
export type Audience = string[]
/** Highest rank someone may give, when their permission to change ranks has a ceiling. */
export type Limits = { rank?: string }
export type Team = { id: string; name: string; color: string; perms: Perm[]; limits: Limits; roles: string[]; people: { id: number; until?: string; /** Runs the department. */ head?: boolean }[] }
/** Exceptions of one person. Denied permissions always win. */
export type PersonRule = { userId: number; allow: Perm[]; deny: Perm[] }

export type Role = { id: string; name: string; rank: number; memberCount: number; perms: Perm[]; limits: Limits }
export type Person = { id: number; username: string; displayName: string; avatar: string }

export type Quota = {
  id: string; name: string
  /** manual: the line manager says how much was done. With a target of 1 it is yes or no. */
  metric: 'minutes' | 'hosted' | 'attended' | 'manual'
  unit: string
  target: number
  period: 'week' | 'month'
  roles: string[]
}

export type Workspace = {
  id: string; name: string; groupId: string; language: 'en' | 'es'; timezone: string
  theme: Theme
  nav: Nav
  fonts: Font[]
  /** Interface sentences rewritten by the company, keyed by the English one. */
  words: Record<string, string>
  signIn: SignInLook
  discipline: Discipline
  promotion: Promotion
  /** Changes to the small forms, by form. */
  dialogs: Partial<Record<MiniId, MiniForm>>
  /** Details shown on the page of each person. */
  profile: ProfileField[]
  /** Wizard step still pending, or null when the workspace is ready. */
  setupStep: string | null
  ownerId: number
}
