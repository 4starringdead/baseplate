// Made-up content for the wizard, so an empty company still shows how each block will look.
import type { CourseCard } from '../../shared/courses.ts'
import type { Report } from '../../shared/report.ts'
import type { Plays } from '../../shared/plays.ts'
import type { Today } from '../../shared/today.ts'
import type { Case } from '../../shared/cases.ts'
import type { Task } from '../../shared/tasks.ts'
import type { Person } from '../../shared/types.ts'
import { t } from './i18n.ts'

const p = (id: number, displayName: string): Person => ({ id, username: displayName.toLowerCase(), displayName, avatar: '' })
export const PEOPLE = [p(1, 'Marlo'), p(2, 'Suki'), p(3, 'Tobias'), p(4, 'Wren'), p(5, 'Ines')]
const H = 3600_000, now = Date.now()
const day = (n: number) => new Date(now + n * 24 * H).toISOString().slice(0, 10)

export const samples = {
  posts: () => [
    { id: '1', person: PEOPLE[0], body: t('Welcome to the team! Read the handbook before your first shift.'), image: '', pinned: true, at: now - 3 * H },
    { id: '2', person: PEOPLE[1], body: t('Great work this weekend, we broke our attendance record.'), image: '', pinned: false, at: now - 20 * H },
    { id: '3', person: PEOPLE[3], body: t('New uniforms are in the locker room.'), image: '', pinned: false, at: now - 50 * H },
  ],
  sessions: (typeId: string) => [2, 26, 50, 75].map((h, i) => ({ id: String(i), typeId, title: '', start: Math.ceil((now + h * H) / H) * H, minutes: 60, host: PEOPLE[i], claims: PEOPLE.slice(0, i).map((x) => ({ slot: '', person: x, state: '' as const, minutes: null, by: '' })), waiting: [], repeat: null, checked: false })),
  quotas: () => [
    { id: '1', name: t('Weekly activity'), metric: 'minutes' as const, unit: '', target: 120, period: 'week' as const, roles: [], endsAt: now + 80 * H, people: PEOPLE.slice(0, 4).map((x, i) => ({ person: x, value: [84, 130, 45, 0][i], away: i === 3 })) },
    { id: '2', name: t('Host a session'), metric: 'hosted' as const, unit: '', target: 1, period: 'week' as const, roles: [], endsAt: now + 80 * H, people: PEOPLE.slice(0, 2).map((x, i) => ({ person: x, value: i, away: false })) },
  ],
  activity: (n: number) => { const days = Array.from({ length: n }, (_, i) => ({ date: day(i - n + 1), minutes: [40, 65, 0, 90, 120, 75, 30][i % 7] })); return { days, total: days.reduce((a, d) => a + d.minutes, 0) } },
  leaderboard: () => PEOPLE.map((x, i) => ({ person: x, minutes: 310 - i * 55 })),
  notices: () => [
    { id: '1', person: PEOPLE[2], start: day(1), end: day(6), status: 'pending', reason: t('Exams') },
    { id: '2', person: PEOPLE[3], start: day(-2), end: day(3), status: 'approved', reason: t('Family trip') },
  ],
  staff: () => PEOPLE.map((x, i) => ({ ...x, role: [t('Manager'), t('Supervisor'), t('Staff'), t('Staff'), t('Trainee')][i], roleId: '', roleIds: [], rank: 200 - i, away: i === 3, minutes: 310 - i * 55 })),
  proposals: () => [{ id: '1', person: PEOPLE[3], from: t('Staff'), to: t('Supervisor'), up: true, reason: t('Has hosted every weekend for two months.'), note: '', status: 'pending' as const, at: now - 5 * H, decidedAt: null, author: PEOPLE[1], reviewer: null, canDecide: true, mine: false }],
  plays: (): Plays => ({ minutes: 312, visits: 6, longest: 84, games: [{ place: '1', name: t('Main game'), minutes: 240, visits: 4, last: now - 3 * H }, { place: '2', name: t('Training center'), minutes: 72, visits: 2, last: now - 50 * H }], list: [3, 26, 50].map((h, i) => ({ id: String(i), start: now - h * H, end: now - h * H + (40 + i * 11) * 60_000, job: 'x', note: '', author: null, place: String(1 + (i > 1 ? 1 : 0)), game: i > 1 ? t('Training center') : t('Main game'), extra: [] })), next: '' }),
  today: (): Today => ({ counts: {}, items: [{ kind: 'session', id: '1', at: now + 2 * H, minutes: 60, title: '', typeId: '', host: true, slot: '' }, { kind: 'task', id: '2', title: t('Welcome the new trainees'), due: day(1), late: false, priority: 0 }, { kind: 'notices', id: '3', n: 2, who: 'Suki' }, { kind: 'sign', id: '4', title: t('Uniform rules') }] }),
  cases: (): Case[] => ([['A question about my time off', 'question', 'open'], ['An idea for the next event', 'idea', 'answered']] as const).map(([title, kind, status], i) => ({ id: String(i), number: 2 - i, kind, title: t(title), status, author: PEOPLE[i + 1], mine: false, about: null, player: '', assignee: i ? PEOPLE[0] : null, at: now - i * H * 20, updated: now - i * H * 20, canAttend: true })),
  tasks: (): Task[] => [['Prepare the event of Saturday', 0, 1, 'doing', 2], ['Welcome the new trainees', 3, 0, 'todo', 0], ['Check the uniforms', 6, 0, 'todo', 0]].map(([title, due, priority, status, n], i) => ({ id: String(i), title: t(title as string), body: '', due: day(due as number), priority: priority as 0 | 1, status: status as 'todo', people: PEOPLE.slice(i, i + 2), team: null, steps: Array.from({ length: n as number }, (_, k) => ({ text: '', done: !k })), author: PEOPLE[0], at: now, doneAt: null, mine: true, canEdit: true, canMove: true, canTake: false })),
  report: (): Report => ({ from: day(-9), to: day(-3), shift: -1, running: false, minutes: 2460, minutesBefore: 2100, active: 12, people: 15, away: 1, sessions: 6, sessionsBefore: 5, claims: 18, absent: [], days: [], quotas: [], top: [{ person: PEOPLE[1], minutes: 310 }], hosts: [], idle: [], joined: [], ranks: [], courses: [], tasks: 9, sanctions: null }),
  courses: (): CourseCard[] => [['First day', '#0D69AC', 3, 3, 'passed'], ['Security', '#C4281C', 4, 1, 'started'], ['Hosting a session', '#287F47', 2, 0, 'new']].map(([name, color, lessons, done, state], i) => ({ id: String(i), name: t(name as string), summary: '', image: '', color: color as string, open: true, roles: [], lessons: lessons as number, done: done as number, exam: i > 0, practical: i === 2, state: state as 'new', passedAt: null })),
  departments: () => [[t('Security'), '#C4281C', 0], [t('Human Resources'), '#6B327C', 2]].map(([name, color, i], k) => ({ id: String(k), name: name as string, color: color as string, mine: !k, canManage: false, people: PEOPLE.slice(i as number, (i as number) + 3).map((p, j) => ({ ...p, role: j ? t('Staff') : t('Supervisor'), head: !j, until: '', byRank: false, canRemove: false })) })),
  ready: () => [
    { person: { ...PEOPLE[3], inTeam: true, inGroup: true, role: t('Staff'), roleId: '', rank: 50, canPropose: true }, asked: '', next: [{ roleId: '1', role: t('Supervisor'), since: now - 700 * H, known: true, strict: false, ready: true, checks: [{ key: 'minutes' as const, value: 400, target: 300, met: true }] }] },
    { person: { ...PEOPLE[4], inTeam: true, inGroup: true, role: t('Staff'), roleId: '', rank: 50, canPropose: true }, asked: '', next: [{ roleId: '1', role: t('Supervisor'), since: now - 700 * H, known: true, strict: false, ready: false, checks: [{ key: 'minutes' as const, value: 210, target: 300, met: false }, { key: 'days' as const, value: 29, target: 14, met: true }] }] },
  ],
  sanctions: () => ({ limit: 3, people: [{ person: PEOPLE[2], role: t('Staff'), points: 2, items: [{ id: '1', name: t('Warning'), color: '#B7791F', points: 1, reason: t('Left a session without saying anything'), at: now - 60 * H, expiresAt: null, until: null, seenAt: null, reply: '', replyAt: null, revokedAt: null, revokeNote: '', revoker: null, author: PEOPLE[1], active: true }] }] }),
  folders: (kind: string) => (kind === 'policy' ? [] : [{ id: 'f1', kind, name: t('Trainings'), color: '#0D69AC', roles: [], parentId: '' }]),
  docs: (kind: string) => (kind === 'policy' ? [t('Code of conduct'), t('Uniform rules')] : [t('Staff handbook'), t('How to host a session'), t('Radio codes')]).map((title, i) => ({ id: String(i), kind, title, url: '', folderId: '', roles: [], version: 1, at: now - i * 30 * H, author: PEOPLE[0], signed: i === 0 })),
  stat: () => ({ value: 42, before: 36 }),
}
