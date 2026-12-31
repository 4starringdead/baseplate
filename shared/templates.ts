// Starting points for every section. Each layout is just a list of blocks, so adding one is only data.
import type { Block, BlockType, CollectionField } from './types.ts'

export type Draft = Omit<Block, 'id'>
export type Layout = { name: string; blocks: Draft[] }
/** Starting points for the public page of a form. */
export const FORM_LAYOUTS: Layout[] = []
export type SectionTemplate = {
  id: string; name: string; icon: string; description: string
  layouts: Layout[]
  collection?: { name: string; fields: CollectionField[]; voting: boolean }
}

const b = (type: BlockType, x: number, y: number, w: number, h: number, props: Block['props'] = {}, style: Block['style'] = {}): Draft =>
  ({ type, x, y, w, h, props, style })

/** Puts the starter texts of a block in the language of whoever adds it. */
export function localize(props: Block['props'], t: (s: string) => string): Block['props'] {
  const out = { ...props }
  for (const k of ['text', 'title', 'question', 'done']) if (typeof out[k] === 'string' && out[k]) out[k] = t(out[k])
  if (typeof out.options === 'string') out.options = out.options.split('\n').map(t).join('\n')
  return out
}

const title = (text: string, sub: string): Draft[] => [
  b('text', 0, 0, 24, 2, { text, size: 34, weight: 700, heading: true }, { fill: 'none' }),
  b('text', 0, 2, 24, 2, { text: sub, size: 16 }, { fill: 'none', opacity: 70 }),
]
const band = (h: number, pattern = 'fade') => b('shape', 0, 0, 24, h, { pattern }, { fill: 'accent' })
const grow = { grow: true }

FORM_LAYOUTS.push(
  { name: 'Classic', blocks: [band(7), b('text', 2, 2, 20, 2, { text: '{form}', size: 38, weight: 700, heading: true }, { fill: 'none', text: 'on-accent' }), b('text', 2, 4, 20, 2, { text: 'Take your time. It helps us get to know you.', size: 17 }, { fill: 'none', text: 'on-accent' }), b('form', 2, 8, 20, 18, grow)] },
  { name: 'Side by side', blocks: [b('shape', 0, 0, 9, 26, { pattern: 'fade' }, { fill: 'accent' }), b('text', 1, 2, 7, 6, { text: '{form}', size: 34, weight: 700, heading: true }, { fill: 'none', text: 'on-accent' }), b('text', 1, 8, 7, 6, { text: 'Take your time. It helps us get to know you.', size: 16 }, { fill: 'none', text: 'on-accent' }), b('form', 9, 0, 15, 26, grow)] },
  { name: 'Simple', blocks: [b('text', 4, 1, 16, 2, { text: '{form}', size: 34, weight: 700, heading: true }, { fill: 'none' }), b('form', 4, 4, 16, 18, grow)] },
)

export const TEMPLATES: SectionTemplate[] = [
  {
    id: 'home', name: 'Home', icon: 'House', description: 'The first thing your staff sees',
    layouts: [
      { name: 'Classic', blocks: [
        band(8),
        b('text', 1, 1, 16, 1, { text: '{date}', size: 15 }, { fill: 'none', text: 'on-accent' }),
        b('text', 1, 3, 20, 2, { text: 'Good to see you, {name}!', size: 36, weight: 700, heading: true }, { fill: 'none', text: 'on-accent' }),
        b('text', 1, 5, 16, 2, { text: '{company}', size: 17 }, { fill: 'none', text: 'on-accent' }),
        b('stat', 0, 8, 6, 4, { metric: 'members' }), b('stat', 6, 8, 6, 4, { metric: 'sessions' }), b('stat', 12, 8, 6, 4, { metric: 'away' }), b('stat', 18, 8, 6, 4, { metric: 'group' }),
        b('wall', 0, 12, 15, 20, { limit: 5 }), b('next-session', 15, 12, 9, 9, { view: 'any' }), b('quotas', 15, 21, 9, 11, { scope: 'mine' }),
        b('activity', 0, 32, 15, 10, { scope: 'mine' }), b('goal', 15, 32, 9, 10, { scope: 'all', period: 'week', target: 40 }),
        b('online', 0, 42, 8, 9, {}), b('birthdays', 8, 42, 8, 9, { limit: 3 }), b('career', 16, 42, 8, 9, { limit: 3 }),
      ] },
      { name: 'Numbers first', blocks: [
        b('text', 0, 0, 24, 2, { text: 'Hello, {name}', size: 34, weight: 700, heading: true }, { fill: 'none' }),
        b('stat', 0, 3, 6, 4, { metric: 'members' }), b('stat', 6, 3, 6, 4, { metric: 'minutes' }),
        b('stat', 12, 3, 6, 4, { metric: 'sessions' }), b('stat', 18, 3, 6, 4, { metric: 'away' }),
        b('activity', 0, 7, 16, 11, { scope: 'all' }), b('leaderboard', 16, 7, 8, 11, {}),
        b('wall', 0, 18, 12, 12, { limit: 3 }), b('sessions', 12, 18, 12, 12, { view: 'list', limit: 5 }),
      ] },
      { name: 'Noticeboard', blocks: [
        b('shape', 0, 0, 9, 24, { pattern: 'plain' }, { fill: 'ink' }),
        b('text', 1, 1, 7, 5, { text: '{company}', size: 38, weight: 800, heading: true }, { fill: 'none', text: '#FFFFFF' }),
        b('text', 1, 6, 7, 3, { text: 'Welcome back, {name}. You are signed in as {role}.', size: 16 }, { fill: 'none', text: '#FFFFFF' }),
        b('quotas', 1, 13, 7, 10, { scope: 'mine' }),
        b('wall', 9, 0, 15, 24, { limit: 8 }),
      ] },
    ],
  },
  {
    id: 'wall', name: 'Wall', icon: 'MessageSquareText', description: 'Posts and announcements with images',
    layouts: [
      { name: 'Featured and poll', blocks: [...title('Wall', 'News and announcements from the team.'), b('pinned', 0, 4, 15, 11), b('poll', 15, 4, 9, 11, { question: 'Which day suits you best for the next event?', options: 'Friday\nSaturday\nSunday' }), b('wall', 0, 15, 24, 16, { composer: true, limit: 50, ...grow })] },
      { name: 'Feed', blocks: [...title('Wall', 'News and announcements from the team.'), b('wall', 0, 4, 24, 16, { noTitle: true, composer: true, limit: 50, ...grow })] },
      { name: 'Feed and sidebar', blocks: [
        band(4), b('text', 1, 1, 20, 2, { text: 'Wall', size: 32, weight: 700, heading: true }, { fill: 'none', text: 'on-accent' }),
        b('wall', 0, 4, 16, 20, { composer: true, limit: 50, ...grow }), b('sessions', 16, 4, 8, 10, { view: 'list', limit: 4 }), b('notices', 16, 14, 8, 8, { view: 'away' }),
      ] },
    ],
  },
  {
    id: 'activity', name: 'Activity', icon: 'ChartColumn', description: 'Minutes in game, measured automatically',
    layouts: [
      { name: 'Full picture', blocks: [...title('Activity', 'Time spent in your games.'), b('goal', 0, 4, 8, 10, { scope: 'all', period: 'week', target: 40 }), b('activity', 8, 4, 16, 10, { scope: 'mine' }),
        b('heatmap', 0, 14, 24, 12, { scope: 'mine', weeks: 26 }), b('leaderboard', 0, 26, 9, 12, { limit: 7 }), b('hours', 9, 26, 15, 12, { scope: 'all' }), b('groups', 0, 38, 12, 14, { by: 'rank' }), b('quota-done', 12, 38, 12, 14)] },
      { name: 'Overview', blocks: [...title('Activity', 'Time spent in your games.'), b('activity', 0, 4, 15, 12, { scope: 'mine' }), b('leaderboard', 15, 4, 9, 12, {})] },
      { name: 'Team report', blocks: [
        ...title('Activity', 'Time spent in your games.'), b('stat', 0, 4, 8, 4, { metric: 'minutes' }), b('stat', 8, 4, 8, 4, { metric: 'sessions' }), b('stat', 16, 4, 8, 4, { metric: 'away' }),
        b('activity', 0, 8, 24, 11, { scope: 'all' }), b('leaderboard', 0, 19, 24, 12, { limit: 25, ...grow }),
      ] },
    ],
  },
  {
    id: 'quotas', name: 'Quotas', icon: 'Target', description: 'Weekly or monthly goals for each rank',
    layouts: [
      { name: 'With a summary', blocks: [...title('Quotas', 'What is expected, and how it is going.'), b('quotas', 0, 4, 10, 11, { scope: 'mine' }), b('quota-done', 10, 4, 14, 11), b('quotas', 0, 15, 24, 14, { scope: 'all', title: 'Everyone', ...grow })] },
      { name: 'Mine and everyone', blocks: [...title('Quotas', 'What is expected, and how it is going.'), b('quotas', 0, 4, 9, 14, { scope: 'mine' }), b('quotas', 9, 4, 15, 14, { scope: 'all', ...grow })] },
      { name: 'Single list', blocks: [...title('Quotas', 'What is expected, and how it is going.'), b('quotas', 0, 4, 24, 14, { scope: 'all', ...grow })] },
    ],
  },
  {
    id: 'notices', name: 'Notices', icon: 'CalendarOff', description: 'Time off requests and approvals',
    layouts: [
      { name: 'With a calendar', blocks: [...title('Notices', 'Going to be away? Let the team know.'), b('calendar', 0, 4, 24, 9, { days: 21 }), b('notices', 0, 13, 12, 14, { view: 'mine', ...grow }), b('notices', 12, 13, 12, 14, { view: 'review', ...grow })] },
      { name: 'Request and review', blocks: [...title('Notices', 'Going to be away? Let the team know.'), b('notices', 0, 4, 12, 14, { view: 'mine', ...grow }), b('notices', 12, 4, 12, 14, { view: 'review', ...grow })] },
      { name: 'With who is away', blocks: [...title('Notices', 'Going to be away? Let the team know.'), b('notices', 0, 4, 15, 9, { view: 'mine', ...grow }), b('notices', 15, 4, 9, 18, { view: 'away' }), b('notices', 0, 13, 15, 9, { view: 'review', ...grow })] },
    ],
  },
  {
    id: 'sessions', name: 'Sessions', icon: 'CalendarDays', description: 'Trainings, shifts or flights with spots to claim',
    layouts: [
      { name: 'Next one and week', blocks: [...title('Sessions', 'Claim a spot or schedule your own.'), b('next-session', 0, 4, 8, 10, { view: 'any' }), b('hosts', 8, 4, 8, 10, { by: 'hosted', limit: 3 }), b('hosts', 16, 4, 8, 10, { by: 'attended', limit: 3 }), b('sessions', 0, 14, 24, 18, { view: 'week', ...grow })] },
      { name: 'Week', blocks: [...title('Sessions', 'Claim a spot or schedule your own.'), b('sessions', 0, 4, 24, 18, { view: 'week', ...grow })] },
      { name: 'List', blocks: [...title('Sessions', 'Claim a spot or schedule your own.'), b('sessions', 0, 4, 16, 18, { view: 'list', limit: 30, ...grow }), b('stat', 16, 4, 8, 4, { metric: 'sessions' }), b('quotas', 16, 8, 8, 10, { scope: 'mine' })] },
    ],
  },
  {
    id: 'applications', name: 'Applications', icon: 'ClipboardList', description: 'Forms to apply, take exams or appeal, and their answers',
    layouts: [
      { name: 'With results', blocks: [...title('Applications', 'What people send, and what is open right now.'), b('answers', 0, 4, 15, 10), b('forms', 15, 4, 9, 10, { view: 'open' }), b('forms', 0, 14, 24, 12, { view: 'review', ...grow })] },
      { name: 'Review and answer', blocks: [...title('Applications', 'What people send, and what is open right now.'), b('forms', 0, 4, 15, 14, { view: 'review', ...grow }), b('forms', 15, 4, 9, 9, { view: 'open' })] },
      { name: 'Open forms', blocks: [...title('Applications', 'Choose a form to get started.'), b('forms', 0, 4, 24, 12, { view: 'open', noTitle: true, ...grow })] },
    ],
  },
  {
    id: 'staff', name: 'Staff', icon: 'Users', description: 'Everyone in the team, their rank and history',
    layouts: [
      { name: 'Table and news', blocks: [...title('Staff', 'Everyone in {company}.'), b('newcomers', 0, 4, 8, 12, { limit: 4 }), b('birthdays', 8, 4, 8, 12, { limit: 4 }), b('times', 16, 4, 8, 12), b('staff', 0, 16, 24, 18, { noTitle: true, view: 'table', ...grow })] },
      { name: 'Organization chart', blocks: [...title('Staff', 'Everyone in {company}.'), b('org', 0, 4, 15, 26, { ...grow }), b('spotlight', 15, 4, 9, 11), b('ranks', 15, 15, 9, 13)] },
      { name: 'With departments', blocks: [...title('Staff', 'Everyone in {company}.'), b('departments', 0, 4, 24, 14, { scope: 'all', ...grow }), b('staff', 0, 18, 24, 18, { view: 'table', ...grow })] },
      { name: 'Table', blocks: [...title('Staff', 'Everyone in {company}.'), b('staff', 0, 4, 24, 18, { noTitle: true, view: 'table', ...grow })] },
      { name: 'Cards', blocks: [...title('Meet the team', 'Everyone in {company}.'), b('staff', 0, 4, 24, 18, { noTitle: true, view: 'cards', ...grow }, { fill: 'none' })] },
    ],
  },
  {
    id: 'docs', name: 'Docs', icon: 'FileText', description: 'Guides and handbooks',
    layouts: [
      { name: 'Library and links', blocks: [...title('Docs', 'Guides and handbooks.'), b('docs', 0, 4, 15, 17, { noTitle: true, kind: 'doc' }), b('to-sign', 15, 4, 9, 8), b('links', 15, 12, 9, 9, { links: '[{"text":"Roblox","href":"https://www.roblox.com"},{"text":"Creator Hub","href":"https://create.roblox.com"}]' })] },
      { name: 'Library', blocks: [...title('Docs', 'Guides and handbooks.'), b('docs', 0, 4, 24, 16, { noTitle: true, kind: 'doc', ...grow })] },
      { name: 'With a banner', blocks: [band(6), b('text', 1, 2, 20, 2, { text: 'Everything you need to know', size: 32, weight: 700, heading: true }, { fill: 'none', text: 'on-accent' }), b('docs', 0, 6, 24, 16, { kind: 'doc', ...grow })] },
    ],
  },
  {
    id: 'discipline', name: 'Promotions and sanctions', icon: 'Gavel', description: 'Who is ready to go up, who is proposed for a new rank, and who has warnings',
    layouts: [
      { name: 'Side by side', blocks: [...title('Promotions and sanctions', 'Decide together who goes up, and keep track of warnings.'), b('ready', 0, 4, 12, 16, { close: true, ...grow }), b('proposals', 12, 4, 12, 8, { view: 'pending', ...grow }), b('sanctions', 12, 12, 12, 8, { ...grow })] },
      { name: 'One above the other', blocks: [...title('Promotions and sanctions', 'Decide together who goes up, and keep track of warnings.'), b('ready', 0, 4, 24, 12, { close: true, ...grow }), b('proposals', 0, 16, 24, 12, { view: 'all', ...grow }), b('sanctions', 0, 28, 24, 12, { ...grow })] },
    ],
  },
  {
    id: 'tasks', name: 'Tasks', icon: 'ListChecks', description: 'Who has to do what, and for when',
    layouts: [
      { name: 'Board', blocks: [...title('Tasks', 'Who has to do what, and for when.'), b('tasks', 0, 4, 24, 18, { noTitle: true, view: 'board', scope: 'all', ...grow })] },
      { name: 'List', blocks: [...title('Tasks', 'Who has to do what, and for when.'), b('tasks', 0, 4, 24, 18, { noTitle: true, view: 'list', scope: 'mine', ...grow })] },
    ],
  },
  {
    id: 'training', name: 'Training', icon: 'GraduationCap', description: 'Courses with lessons and exams, to learn before going up',
    layouts: [
      { name: 'Courses', blocks: [...title('Training', 'Learn at your own pace, and pass the exam when you are ready.'), b('courses', 0, 4, 24, 16, { noTitle: true, show: 'all', ...grow })] },
      { name: 'With who is ready', blocks: [...title('Training', 'Learn at your own pace, and pass the exam when you are ready.'), b('courses', 0, 4, 24, 14, { noTitle: true, show: 'all', ...grow }), b('ready', 0, 18, 24, 12, { close: true, ...grow })] },
    ],
  },
  {
    id: 'cases', name: 'Cases', icon: 'Inbox', description: 'Questions, complaints and reports, each with its private conversation',
    layouts: [{ name: 'List', blocks: [...title('Cases', 'Questions, complaints and ideas. Only the people who attend to them can read them.'), b('cases', 0, 4, 24, 16, { noTitle: true, scope: 'all', ...grow })] }],
  },
  {
    id: 'policies', name: 'Policies', icon: 'Shield', description: 'Rules your staff reads and signs',
    layouts: [{ name: 'With signatures', blocks: [...title('Policies', 'Read each one and sign it.'), b('to-sign', 0, 4, 12, 9), b('signatures', 12, 4, 12, 9), b('docs', 0, 13, 24, 14, { noTitle: true, kind: 'policy', ...grow })] }, { name: 'List', blocks: [...title('Policies', 'Read each one and sign it.'), b('docs', 0, 4, 24, 16, { noTitle: true, kind: 'policy', ...grow })] }],
  },
  {
    id: 'alliances', name: 'Alliances', icon: 'Handshake', description: 'Partner groups and their representatives',
    collection: { name: 'Alliances', voting: false, fields: [
      { id: 'group', name: 'Group', type: 'text', required: true }, { id: 'link', name: 'Link', type: 'link' },
      { id: 'rep', name: 'Representative', type: 'member' }, { id: 'status', name: 'Status', type: 'select', options: ['Active', 'Pending', 'Ended'] }, { id: 'notes', name: 'Notes', type: 'long' },
    ] },
    layouts: [
      { name: 'Summary and cards', blocks: [...title('Alliances', 'The groups we work with.'), b('list-chart', 0, 4, 9, 11), b('rich', 9, 4, 15, 11, { text: '## How to ask for an alliance\n\n1. Read what we expect from our partners\n2. Talk to the representative of your group\n3. Send us a link to your group and what you have in mind' }), b('collection', 0, 15, 24, 16, { noTitle: true, view: 'cards', ...grow }, { fill: 'none' })] },
      { name: 'Cards', blocks: [...title('Alliances', 'The groups we work with.'), b('collection', 0, 4, 24, 16, { noTitle: true, view: 'cards', ...grow }, { fill: 'none' })] },
      { name: 'Table', blocks: [...title('Alliances', 'The groups we work with.'), b('collection', 0, 4, 24, 16, { noTitle: true, view: 'table', ...grow })] },
    ],
  },
  {
    id: 'recommendations', name: 'Recommendations', icon: 'ArrowBigUp', description: 'Put someone forward and let the team vote',
    collection: { name: 'Recommendations', voting: true, fields: [
      { id: 'who', name: 'Who', type: 'member', required: true }, { id: 'why', name: 'Why', type: 'long', required: true },
      { id: 'status', name: 'Status', type: 'select', options: ['Open', 'Accepted', 'Declined'] },
    ] },
    layouts: [
      { name: 'Most voted and cards', blocks: [...title('Recommendations', 'Who deserves a promotion?'), b('top-entries', 0, 4, 12, 11, { limit: 4 }), b('list-chart', 12, 4, 12, 11), b('collection', 0, 15, 24, 16, { noTitle: true, view: 'cards', ...grow }, { fill: 'none' })] },
      { name: 'Cards', blocks: [...title('Recommendations', 'Who deserves a promotion?'), b('collection', 0, 4, 24, 16, { noTitle: true, view: 'cards', ...grow }, { fill: 'none' })] },
      { name: 'Board', blocks: [...title('Recommendations', 'Who deserves a promotion?'), b('collection', 0, 4, 24, 16, { noTitle: true, view: 'board', ...grow }, { fill: 'none' })] },
    ],
  },
]

/** Used for sections people invent: a list with their own fields on an open canvas. */
export const CUSTOM_TEMPLATE = (name: string): SectionTemplate => ({
  id: 'custom', name, icon: 'Shapes', description: '',
  collection: { name, voting: false, fields: [
    { id: 'title', name: 'Title', type: 'text', required: true }, { id: 'status', name: 'Status', type: 'select', options: ['To do', 'In progress', 'Done'] },
    { id: 'date', name: 'Date', type: 'date' }, { id: 'notes', name: 'Notes', type: 'long' },
  ] },
  layouts: [
    { name: 'Table', blocks: [...title(name, 'Describe what this section is for.'), b('collection', 0, 4, 24, 14, { noTitle: true, view: 'table', ...grow })] },
    { name: 'Board', blocks: [...title(name, 'Describe what this section is for.'), b('collection', 0, 4, 24, 16, { noTitle: true, view: 'board', ...grow }, { fill: 'none' })] },
    { name: 'With a summary', blocks: [...title(name, 'Describe what this section is for.'), b('list-chart', 0, 4, 9, 11), b('callout', 9, 4, 15, 4, { tone: 'info', icon: 'Megaphone', title: 'Something important', text: 'Explain it in a sentence or two.' }), b('links', 9, 8, 15, 7, { links: '[]' }), b('collection', 0, 15, 24, 14, { noTitle: true, view: 'table', ...grow })] },
    { name: 'Blank', blocks: [] },
  ],
})

export const templateFor = (id: string, name: string) => TEMPLATES.find((t) => t.id === id) ?? CUSTOM_TEMPLATE(name)
