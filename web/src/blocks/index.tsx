// The catalog of blocks. To add one: write its component, describe it here and add its name to BLOCK_TYPES in shared/types.ts.
import { Gamepad2, Sun, Inbox, ClipboardCheck, AlarmClock, BadgeCheck, Building2, GraduationCap, ListChecks, Cake, CalendarRange, ChartNoAxesColumn, ChartPie, CircleCheckBig, Clock, FileClock, Flame, Gavel, Goal, Globe, Hourglass, Link2, ListOrdered, Medal, Megaphone, Network, NotebookText, PenLine, Pin, Signature, TrendingUp, UserPlus, UsersRound, Vote, ClipboardList, ClipboardPen, ChartColumn, CalendarDays, CalendarOff, FileText, Hash, Image, LayoutList, MessageSquareText, MousePointerClick, Play, Radio, Shapes, Star, Target, Trophy, Type, Users, type LucideIcon } from 'lucide-react'
import { lazy, type ComponentType } from 'react'
import type { Block, BlockType } from '../../../shared/types.ts'
import { ActivityBlock, LeaderboardBlock, OnlineBlock, StaffBlock, StatBlock, WallBlock } from './team.tsx'
import { ButtonBlock, IconBlock, ImageBlock, ShapeBlock, TextBlock, VideoBlock } from './design.tsx'
import { DocsBlock } from './docs.tsx'
import { CollectionBlock } from './library.tsx'
import { FormBlock, FormsBlock } from './forms.tsx'
import type { BlockProps } from './kit.tsx'
import { AnswersBlock, BirthdaysBlock, CalendarBlock, CalloutBlock, CareerBlock, ClockBlock, CountdownBlock, GoalBlock, GroupsBlock, HeatmapBlock, HostsBlock, HoursBlock, LinksBlock, ListChartBlock, NewcomersBlock, NextSessionBlock, OrgBlock, PinnedBlock, PollBlock, QuotaDoneBlock, RanksBlock, RichBlock, SignaturesBlock, SpotlightBlock, TimesBlock, TopEntriesBlock, ToSignBlock } from './widgets.tsx'
import { DepartmentsBlock } from '../Departments.tsx'
import { ReadyBlock } from '../Promotion.tsx'
import { ProposalsBlock, SanctionsBlock } from '../Discipline.tsx'
import { NoticesBlock, QuotasBlock } from './work.tsx'

/** Controls shown in the inspector. Labels are English source text and get translated when shown. */
export type Control =
  | { key: string; label: string; kind: 'long' | 'text' | 'image' | 'link' | 'toggle' | 'collection' | 'font' | 'icon' | 'form' | 'links' | 'zone' | 'person' | 'when' | 'folder' }
  | { key: string; label: string; kind: 'slider'; min: number; max: number; start?: number }
  | { key: string; label: string; kind: 'choice'; options: [string, string][]; number?: boolean }

/** Blocks are grouped by the section they are most useful in. */
export const GROUPS = ['Design', 'For any section', 'Wall', 'Activity', 'Sessions', 'Time off', 'Staff', 'Tasks and training', 'Cases', 'Docs and policies', 'Forms', 'Custom lists'] as const
// The big ones are downloaded when a section has them.
const TasksBlock = lazy(() => import('../Tasks.tsx').then((m) => ({ default: m.TasksBlock })))
const CasesBlock = lazy(() => import('../Cases.tsx').then((m) => ({ default: m.CasesBlock })))
const SessionsBlock = lazy(() => import('../Sessions.tsx').then((m) => ({ default: m.SessionsBlock })))
const ReportBlock = lazy(() => import('../Report.tsx').then((m) => ({ default: m.ReportBlock })))
const PlaysBlock = lazy(() => import('../Stays.tsx').then((m) => ({ default: m.PlaysBlock })))
const TodayBlock = lazy(() => import('../Today.tsx').then((m) => ({ default: m.TodayBlock })))
const CoursesBlock = lazy(() => import('../Training.tsx').then((m) => ({ default: m.CoursesBlock })))
export type Group = (typeof GROUPS)[number]
/** The group that goes first while editing each kind of section. */
export const HOME_GROUP: Record<string, Group> = { wall: 'Wall', activity: 'Activity', quotas: 'Activity', notices: 'Time off', sessions: 'Sessions', applications: 'Forms', staff: 'Staff', discipline: 'Staff', tasks: 'Tasks and training', training: 'Tasks and training', cases: 'Cases', docs: 'Docs and policies', policies: 'Docs and policies', alliances: 'Custom lists', recommendations: 'Custom lists', custom: 'Custom lists' }

export type Spec = { label: string; icon: LucideIcon; group: Group; view: ComponentType<BlockProps>; w: number; h: number; props: Block['props']; style?: Block['style']; controls: Control[] }

const TITLE: Control[] = [{ key: 'title', label: 'Title', kind: 'text' }, { key: 'noTitle', label: 'Hide the title', kind: 'toggle' }]
const LIMIT = (max: number): Control => ({ key: 'limit', label: 'How many to show', kind: 'slider', min: 1, max })
const SCOPE: Control = { key: 'scope', label: 'Whose', kind: 'choice', options: [['mine', 'Mine'], ['all', 'Everyone']] }

export const SPECS: Record<BlockType, Spec> = {
  text: { label: 'Text', icon: Type, group: 'Design', view: TextBlock, w: 10, h: 2, props: { text: 'Write something', size: 24, weight: 600, heading: true }, style: { fill: 'none' }, controls: [
    { key: 'text', label: 'Text', kind: 'long' }, { key: 'font', label: 'Font', kind: 'font' }, { key: 'size', label: 'Size', kind: 'slider', min: 10, max: 160 },
    { key: 'weight', label: 'Weight', kind: 'choice', number: true, options: [['300', 'Thin'], ['400', 'Regular'], ['600', 'Medium'], ['800', 'Bold']] },
    { key: 'align', label: 'Align', kind: 'choice', options: [['left', 'Left'], ['center', 'Center'], ['right', 'Right']] }, { key: 'valign', label: 'Height position', kind: 'choice', options: [['start', 'Top'], ['center', 'Middle'], ['end', 'Bottom']] },
    { key: 'line', label: 'Space between lines', kind: 'slider', min: 80, max: 240, start: 120 }, { key: 'spacing', label: 'Space between letters', kind: 'slider', min: -10, max: 60, start: 0 },
    { key: 'heading', label: 'Use the heading font', kind: 'toggle' }, { key: 'italic', label: 'Italic', kind: 'toggle' }, { key: 'underline', label: 'Underlined', kind: 'toggle' }, { key: 'upper', label: 'Capital letters', kind: 'toggle' }, { key: 'glow', label: 'Shadow behind the text', kind: 'toggle' } ] },
  image: { label: 'Image', icon: Image, group: 'Design', view: ImageBlock, w: 8, h: 8, props: { fit: 'cover' }, style: { fill: 'none' }, controls: [{ key: 'src', label: 'Image', kind: 'image' }, { key: 'fit', label: 'Fit', kind: 'choice', options: [['cover', 'Fill'], ['contain', 'Show whole']] },
    { key: 'px', label: 'Move sideways', kind: 'slider', min: 0, max: 100, start: 50 }, { key: 'py', label: 'Move up and down', kind: 'slider', min: 0, max: 100, start: 50 }, { key: 'zoom', label: 'Zoom', kind: 'slider', min: 100, max: 400, start: 100 },
    { key: 'filter', label: 'Filter', kind: 'choice', options: [['', 'None'], ['gray', 'Gray'], ['soft', 'Soft'], ['dark', 'Dark'], ['blur', 'Blur']] }, { key: 'href', label: 'Goes to', kind: 'link' }, { key: 'alt', label: 'Description for screen readers', kind: 'text' }] },
  shape: { label: 'Shape', icon: Shapes, group: 'Design', view: ShapeBlock, w: 10, h: 6, props: { pattern: 'plain' }, style: { fill: 'accent' }, controls: [{ key: 'pattern', label: 'Pattern', kind: 'choice', options: [['plain', 'Plain'], ['stripes', 'Stripes'], ['grid', 'Grid'], ['dots', 'Dots'], ['fade', 'Fade']] }] },
  button: { label: 'Button', icon: MousePointerClick, group: 'Design', view: ButtonBlock, w: 5, h: 2, props: { text: 'Go', size: 16 }, style: { fill: 'accent' }, controls: [{ key: 'text', label: 'Text', kind: 'text' }, { key: 'href', label: 'Goes to', kind: 'link' }, { key: 'icon', label: 'Icon', kind: 'icon' }, { key: 'font', label: 'Font', kind: 'font' }, { key: 'size', label: 'Size', kind: 'slider', min: 11, max: 48 }] },
  icon: { label: 'Icon', icon: Star, group: 'Design', view: IconBlock, w: 3, h: 4, props: { icon: 'Star', size: 48 }, style: { fill: 'none' }, controls: [{ key: 'icon', label: 'Icon', kind: 'icon' }, { key: 'size', label: 'Size', kind: 'slider', min: 14, max: 260 }, { key: 'href', label: 'Goes to', kind: 'link' }] },
  video: { label: 'Video', icon: Play, group: 'Design', view: VideoBlock, w: 12, h: 13, props: {}, style: { fill: 'none' }, controls: [{ key: 'url', label: 'YouTube link', kind: 'text' }, { key: 'alt', label: 'Description for screen readers', kind: 'text' }] },
  form: { label: 'Form', icon: ClipboardPen, group: 'Forms', view: FormBlock, w: 14, h: 14, props: { grow: true }, controls: [{ key: 'formId', label: 'Form', kind: 'form' }] },
  forms: { label: 'List of forms', icon: ClipboardList, group: 'Forms', view: FormsBlock, w: 10, h: 9, props: { view: 'open' }, controls: [...TITLE, { key: 'view', label: 'Shows', kind: 'choice', options: [['open', 'Open forms'], ['review', 'To review']] }] },
  online: { label: 'Here now', icon: Radio, group: 'Staff', view: OnlineBlock, w: 7, h: 8, props: {}, controls: [...TITLE] },
  wall: { label: 'Wall', icon: MessageSquareText, group: 'Wall', view: WallBlock, w: 12, h: 13, props: { limit: 5 }, controls: [...TITLE, { key: 'composer', label: 'Writing box on top', kind: 'toggle' }, LIMIT(100)] },
  sessions: { label: 'Sessions', icon: CalendarDays, group: 'Sessions', view: SessionsBlock, w: 9, h: 10, props: { view: 'list', limit: 5 }, controls: [...TITLE, { key: 'view', label: 'View', kind: 'choice', options: [['list', 'List'], ['week', 'Week']] }, LIMIT(50)] },
  proposals: { label: 'Rank proposals', icon: TrendingUp, group: 'Staff', view: ProposalsBlock, w: 12, h: 12, props: { view: 'pending' }, controls: [...TITLE, { key: 'view', label: 'Show', kind: 'choice', options: [['pending', 'Pending'], ['all', 'All']] }] },
  ready: { label: 'Ready to go up', icon: BadgeCheck, group: 'Staff', view: ReadyBlock, w: 12, h: 12, props: { close: true }, controls: [...TITLE, { key: 'close', label: 'Also show who is close', kind: 'toggle' }] },
  departments: { label: 'Departments', icon: Building2, group: 'Staff', view: DepartmentsBlock, w: 24, h: 12, props: { scope: 'all' }, controls: [...TITLE, { key: 'scope', label: 'Show', kind: 'choice', options: [['all', 'All'], ['mine', 'Mine']] }] },
  report: { label: 'Weekly report', icon: ClipboardCheck, group: 'Activity', view: ReportBlock, w: 12, h: 11, props: {}, controls: TITLE },
  cases: { label: 'Cases', icon: Inbox, group: 'Cases', view: CasesBlock, w: 12, h: 13, props: { scope: 'all' }, controls: [...TITLE, { key: 'scope', label: 'Shows', kind: 'choice', options: [['all', 'All I can see'], ['mine', 'Mine']] }] },
  today: { label: 'Your day', icon: Sun, group: 'For any section', view: TodayBlock, w: 9, h: 11, props: { limit: 6 }, controls: [...TITLE, LIMIT(20)] },
  plays: { label: 'My time in the game', icon: Gamepad2, group: 'Activity', view: PlaysBlock, w: 12, h: 15, props: { span: 'week' }, controls: [...TITLE, { key: 'span', label: 'From when', kind: 'choice', options: [['week', 'This week'], ['month', 'This month'], ['all', 'Always']] }] },
  tasks: { label: 'Tasks', icon: ListChecks, group: 'Tasks and training', view: TasksBlock, w: 12, h: 13, props: { view: 'list', scope: 'mine' }, controls: [...TITLE, { key: 'view', label: 'View', kind: 'choice', options: [['list', 'List'], ['board', 'Board']] }, { key: 'scope', label: 'Open with', kind: 'choice', options: [['mine', 'Mine'], ['all', 'All I can see']] }] },
  courses: { label: 'Courses', icon: GraduationCap, group: 'Tasks and training', view: CoursesBlock, w: 24, h: 14, props: { show: 'all' }, controls: [...TITLE, { key: 'show', label: 'Show', kind: 'choice', options: [['all', 'All'], ['left', 'Only the ones left to do']] }] },
  sanctions: { label: 'Active sanctions', icon: Gavel, group: 'Staff', view: SanctionsBlock, w: 12, h: 12, props: {}, controls: TITLE },
  quotas: { label: 'Quotas', icon: Target, group: 'Activity', view: QuotasBlock, w: 9, h: 8, props: { scope: 'mine' }, controls: [...TITLE, SCOPE] },
  activity: { label: 'Activity chart', icon: ChartColumn, group: 'Activity', view: ActivityBlock, w: 12, h: 10, props: { scope: 'mine', days: 14 }, controls: [...TITLE, SCOPE, { key: 'days', label: 'Period', kind: 'choice', number: true, options: [['7', '7 days'], ['14', '14 days'], ['30', '30 days']] }] },
  leaderboard: { label: 'Most active', icon: Trophy, group: 'Activity', view: LeaderboardBlock, w: 9, h: 11, props: { limit: 8 }, controls: [...TITLE, LIMIT(100)] },
  stat: { label: 'Number', icon: Hash, group: 'For any section', view: StatBlock, w: 6, h: 4, props: { metric: 'members' }, controls: [TITLE[0], { key: 'metric', label: 'Number', kind: 'choice', options: [['members', 'Team'], ['group', 'Group'], ['minutes', 'Played'], ['sessions', 'Sessions'], ['away', 'Away'], ['pending', 'To review']] }] },
  notices: { label: 'Time off', icon: CalendarOff, group: 'Time off', view: NoticesBlock, w: 9, h: 9, props: { view: 'mine' }, controls: [...TITLE, { key: 'view', label: 'Shows', kind: 'choice', options: [['mine', 'Mine'], ['review', 'Requests'], ['away', 'Who is away']] }] },
  staff: { label: 'Staff', icon: Users, group: 'Staff', view: StaffBlock, w: 14, h: 13, props: { view: 'table' }, controls: [...TITLE, { key: 'view', label: 'View', kind: 'choice', options: [['table', 'Table'], ['cards', 'Cards']] }] },
  docs: { label: 'Docs', icon: FileText, group: 'Docs and policies', view: DocsBlock, w: 10, h: 9, props: { kind: 'doc' }, controls: [...TITLE, { key: 'view', label: 'View', kind: 'choice', options: [['list', 'List'], ['grid', 'Grid']] }, { key: 'kind', label: 'Shows', kind: 'choice', options: [['doc', 'Docs'], ['policy', 'Policies']] }, { key: 'folder', label: 'Folder', kind: 'folder' }] },
  collection: { label: 'Custom list', icon: LayoutList, group: 'Custom lists', view: CollectionBlock, w: 14, h: 11, props: { view: 'table' }, controls: [...TITLE, { key: 'collectionId', label: 'List', kind: 'collection' }, { key: 'view', label: 'View', kind: 'choice', options: [['table', 'Table'], ['cards', 'Cards'], ['board', 'Board']] }] },
  // For any section
  rich: { label: 'Text with format', icon: NotebookText, group: 'For any section', view: RichBlock, w: 12, h: 9, props: { text: '## Title\n\nWrite with **bold**, lists and links.\n\n- First\n- Second' }, controls: [{ key: 'text', label: 'Text', kind: 'long' }] },
  callout: { label: 'Highlighted note', icon: Megaphone, group: 'For any section', view: CalloutBlock, w: 14, h: 4, props: { tone: 'info', icon: 'Megaphone', title: 'Something important', text: 'Explain it in a sentence or two.' }, controls: [TITLE[0], { key: 'text', label: 'Text', kind: 'long' }, { key: 'icon', label: 'Icon', kind: 'icon' }, { key: 'tone', label: 'Tone', kind: 'choice', options: [['info', 'Main color'], ['good', 'Good news'], ['warn', 'Careful'], ['bad', 'Urgent']] }] },
  countdown: { label: 'Countdown', icon: Hourglass, group: 'For any section', view: CountdownBlock, w: 10, h: 6, props: {}, controls: [TITLE[0], { key: 'when', label: 'Until when', kind: 'when' }, { key: 'done', label: 'Text when it ends', kind: 'text' }] },
  clock: { label: 'Clock', icon: Clock, group: 'For any section', view: ClockBlock, w: 6, h: 4, props: {}, controls: [TITLE[0], { key: 'zone', label: 'Time zone', kind: 'zone' }] },
  links: { label: 'Links', icon: Link2, group: 'For any section', view: LinksBlock, w: 8, h: 8, props: { links: '[{"text":"Roblox","href":"https://www.roblox.com"},{"text":"Creator Hub","href":"https://create.roblox.com"}]' }, controls: [...TITLE, { key: 'links', label: 'Links', kind: 'links' }] },
  poll: { label: 'Poll', icon: Vote, group: 'Wall', view: PollBlock, w: 8, h: 9, props: { question: 'Which day suits you best for the next event?', options: 'Friday\nSaturday\nSunday' }, controls: [{ key: 'question', label: 'Question', kind: 'text' }, { key: 'options', label: 'Options, one per line', kind: 'long' }, { key: 'closed', label: 'Close the poll', kind: 'toggle' }] },
  pinned: { label: 'Featured post', icon: Pin, group: 'Wall', view: PinnedBlock, w: 16, h: 9, props: {}, controls: [] },
  // Activity
  heatmap: { label: 'Activity calendar', icon: Flame, group: 'Activity', view: HeatmapBlock, w: 14, h: 11, props: { scope: 'mine', weeks: 26 }, controls: [...TITLE, SCOPE, { key: 'weeks', label: 'Period', kind: 'choice', number: true, options: [['13', '3 months'], ['26', '6 months'], ['52', '1 year']] }] },
  goal: { label: 'Goal', icon: Goal, group: 'Activity', view: GoalBlock, w: 7, h: 9, props: { scope: 'all', period: 'week', target: 40 }, controls: [...TITLE, { ...SCOPE, options: [['all', 'Everyone'], ['mine', 'Mine']] } as Control, { key: 'target', label: 'Hours to reach', kind: 'slider', min: 1, max: 1000 }, { key: 'period', label: 'Period', kind: 'choice', options: [['week', 'Every week'], ['month', 'Every month']] }] },
  hours: { label: 'Busiest hours', icon: ChartNoAxesColumn, group: 'Activity', view: HoursBlock, w: 12, h: 10, props: { scope: 'all' }, controls: [...TITLE, SCOPE] },
  groups: { label: 'Activity by rank or department', icon: UsersRound, group: 'Activity', view: GroupsBlock, w: 9, h: 13, props: { by: 'rank' }, controls: [...TITLE, { key: 'by', label: 'Group by', kind: 'choice', options: [['rank', 'Rank'], ['team', 'Department']] }] },
  'quota-done': { label: 'Quotas met', icon: CircleCheckBig, group: 'Activity', view: QuotaDoneBlock, w: 10, h: 10, props: {}, controls: [...TITLE] },
  // Sessions
  'next-session': { label: 'Next session', icon: AlarmClock, group: 'Sessions', view: NextSessionBlock, w: 9, h: 9, props: { view: 'any' }, controls: [...TITLE, { key: 'view', label: 'Shows', kind: 'choice', options: [['any', 'The next one'], ['mine', 'Mine']] }] },
  hosts: { label: 'Top hosts', icon: Medal, group: 'Sessions', view: HostsBlock, w: 8, h: 10, props: { by: 'hosted', limit: 5 }, controls: [...TITLE, { key: 'by', label: 'Shows', kind: 'choice', options: [['hosted', 'Hosted'], ['attended', 'Attended']] }, LIMIT(50)] },
  calendar: { label: 'Time off calendar', icon: CalendarRange, group: 'Time off', view: CalendarBlock, w: 24, h: 9, props: { days: 21 }, controls: [...TITLE, { key: 'days', label: 'Period', kind: 'choice', number: true, options: [['14', '2 weeks'], ['21', '3 weeks'], ['35', '5 weeks']] }] },
  // Staff
  birthdays: { label: 'Birthdays', icon: Cake, group: 'Staff', view: BirthdaysBlock, w: 8, h: 9, props: { limit: 5 }, controls: [...TITLE, LIMIT(30)] },
  newcomers: { label: 'Newcomers', icon: UserPlus, group: 'Staff', view: NewcomersBlock, w: 8, h: 9, props: { limit: 5 }, controls: [...TITLE, LIMIT(30)] },
  org: { label: 'Organization chart', icon: Network, group: 'Staff', view: OrgBlock, w: 14, h: 16, props: {}, controls: [...TITLE] },
  ranks: { label: 'People in each rank', icon: ChartPie, group: 'Staff', view: RanksBlock, w: 8, h: 12, props: {}, controls: [...TITLE] },
  spotlight: { label: 'Person of the month', icon: Star, group: 'Staff', view: SpotlightBlock, w: 7, h: 11, props: {}, controls: [TITLE[0], { key: 'userId', label: 'Person', kind: 'person' }, { key: 'text', label: 'Why', kind: 'long' }] },
  times: { label: 'Their local time', icon: Globe, group: 'Staff', view: TimesBlock, w: 8, h: 9, props: {}, controls: [...TITLE] },
  career: { label: 'Rank changes', icon: TrendingUp, group: 'Staff', view: CareerBlock, w: 9, h: 9, props: { limit: 5 }, controls: [...TITLE, LIMIT(30)] },
  // Docs, forms and lists
  'to-sign': { label: 'To sign', icon: PenLine, group: 'Docs and policies', view: ToSignBlock, w: 9, h: 8, props: {}, controls: [...TITLE] },
  signatures: { label: 'Signatures', icon: Signature, group: 'Docs and policies', view: SignaturesBlock, w: 10, h: 8, props: {}, controls: [...TITLE] },
  answers: { label: 'Form results', icon: FileClock, group: 'Forms', view: AnswersBlock, w: 12, h: 9, props: {}, controls: [...TITLE] },
  'list-chart': { label: 'List summary', icon: ChartColumn, group: 'Custom lists', view: ListChartBlock, w: 9, h: 10, props: {}, controls: [...TITLE, { key: 'collectionId', label: 'List', kind: 'collection' }] },
  'top-entries': { label: 'Most voted', icon: ListOrdered, group: 'Custom lists', view: TopEntriesBlock, w: 9, h: 10, props: { limit: 5 }, controls: [...TITLE, { key: 'collectionId', label: 'List', kind: 'collection' }, LIMIT(50)] },
}
