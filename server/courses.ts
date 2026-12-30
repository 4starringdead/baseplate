// Training: courses with lessons, an exam that corrects itself, and someone who signs off the practical part.
import type { Hono } from 'hono'
import type { CourseCard, CourseFull, CourseState, Exam, Lesson, Pupil, Question } from '../shared/courses.ts'
import type { Audience } from '../shared/types.ts'
import { fits } from './access.ts'
import { all, get, newId, run } from './db.ts'
import { leadersOf, leads } from './departments.ts'
import { color, fail, ids, int, list, safeUrl, str } from './input.ts'
import { tell } from './live.ts'
import type { Member } from './outside.ts'
import { allowed, audit, can, staff, type Ctx, type Env } from './workspace.ts'

const HOUR = 3600_000
type Row = { id: string; wid: string; name: string; summary: string; image: string; color: string; open: number; roles: Audience; lessons: Lesson[]; exam: Exam; practical: number }
type Mine = { done: string[]; score: number | null; tries: number; tried_at: number; exam_ok: number; passed_at: number | null; by_id: number | null }
const NONE: Mine = { done: [], score: null, tries: 0, tried_at: 0, exam_ok: 0, passed_at: null, by_id: null }
const read = (r: any): Row => ({ ...r, roles: JSON.parse(r.roles), lessons: JSON.parse(r.lessons), exam: JSON.parse(r.exam) })
const readMine = (r: any): Mine => ({ ...r, done: JSON.parse(r.done) })
const ofMine = (id: string, uid: number): Mine => { const r = get('SELECT * FROM course_people WHERE course_id=? AND user_id=?', id, uid); return r ? readMine(r) : NONE }
/** Lessons and exam finished. What is left, if anything, is for someone else to sign off. */
const theory = (c: Row, m: Mine) => c.lessons.every((l) => m.done.includes(l.id)) && (!c.exam.questions.length || !!m.exam_ok)
const stateOf = (c: Row, m: Mine): CourseState => (m.passed_at ? 'passed' : c.practical && theory(c, m) ? 'waiting' : m.done.length || m.tries ? 'started' : 'new')
const save = (id: string, uid: number, m: Mine) => run('INSERT INTO course_people(course_id,user_id,done,score,tries,tried_at,exam_ok,passed_at,by_id) VALUES(?,?,?,?,?,?,?,?,?) ON CONFLICT DO UPDATE SET done=excluded.done,score=excluded.score,tries=excluded.tries,tried_at=excluded.tried_at,exam_ok=excluded.exam_ok,passed_at=excluded.passed_at,by_id=excluded.by_id', id, uid, JSON.stringify(m.done), m.score, m.tries, m.tried_at, m.exam_ok, m.passed_at, m.by_id)

/** Which of some courses each person has passed, for the requirements to go up. */
export const passedCourses = (wid: string) => new Set(all('SELECT p.course_id c, p.user_id u FROM course_people p JOIN courses c ON c.id=p.course_id WHERE c.wid=? AND p.passed_at IS NOT NULL', wid).map((r) => `${r.c}:${r.u}`))
export const courseNames = (wid: string) => new Map(all('SELECT id, name FROM courses WHERE wid=?', wid).map((r) => [r.id as string, r.name as string]))

export function courseRoutes(ws: Hono<Env>) {
  const manages = (c: Ctx) => can(c, 'courses.manage')
  const sees = (c: Ctx, r: Row) => manages(c) || (!!r.open && allowed(c, r.roles))
  const one = (c: Ctx): Row => { const r = get('SELECT * FROM courses WHERE id=? AND wid=?', c.req.param('id') ?? '', c.get('w').id), x = r && read(r); return x && sees(c, x) ? x : fail('That course does not exist.', 404) }
  const signs = (c: Ctx, p: Member) => p.id !== c.get('me').id && (manages(c) || leads(c, p))
  const card = (r: Row, m: Mine): CourseCard => ({ id: r.id, name: r.name, summary: r.summary, image: r.image, color: r.color, open: !!r.open, roles: r.roles, lessons: r.lessons.length, done: r.lessons.filter((l) => m.done.includes(l.id)).length, exam: r.exam.questions.length > 0, practical: !!r.practical, state: stateOf(r, m), passedAt: m.passed_at })

  ws.get('/courses', (c) => {
    const mine = new Map(all('SELECT * FROM course_people WHERE user_id=?', c.get('me').id).map((r) => [r.course_id as string, readMine(r)]))
    return c.json(all('SELECT * FROM courses WHERE wid=? ORDER BY at', c.get('w').id).map(read).filter((r) => sees(c, r)).map((r) => card(r, mine.get(r.id) ?? NONE)))
  })
  /** Just the names, to ask for them when going up. */
  ws.get('/courses/names', (c) => { if (!can(c, 'permissions')) fail("Your rank doesn't have permission for this.", 403); return c.json([...courseNames(c.get('w').id)].map(([id, name]) => ({ id, name }))) })
  ws.get('/courses/:id', (c) => {
    const r = one(c), m = ofMine(r.id, c.get('me').id), { lessons, done, exam, ...rest } = card(r, m), full = manages(c)
    // The right answers only go to whoever writes the course.
    const questions = r.exam.questions.map(({ right, ...q }) => (full ? { ...q, right } : q))
    return c.json({ ...rest, lessons: r.lessons, done: m.done, exam: questions.length ? { ...r.exam, questions } : null, examPassed: !!m.exam_ok, score: m.score, retryAt: m.tries && !m.exam_ok ? m.tried_at + r.exam.wait * HOUR : 0, canEdit: full, canSign: full || staff(c.get('w').id).some((p) => leads(c, p)) } satisfies CourseFull)
  })

  /** After each step: is there anything left? */
  const settle = (c: Ctx, r: Row, before: Mine, m: Mine) => {
    const w = c.get('w'), me = c.get('me')
    if (!m.passed_at && theory(r, m)) {
      if (!r.practical) { m.passed_at = Date.now(); m.by_id = null }
      else if (!theory(r, before)) {
        const team = staff(w.id), p = team.find((x) => x.id === me.id), lead = p ? leadersOf(w.id, p) : []
        tell(w.id, lead.length ? lead : team.filter((x) => x.can('courses.manage')).map((x) => x.id), 'course-waiting', { who: me.displayName, name: r.name }, 'course:' + r.id, me.id)
      }
    }
    save(r.id, me.id, m)
    return stateOf(r, m)
  }
  ws.post('/courses/:id/lessons/:lid', async (c) => {
    const r = one(c), lid = c.req.param('lid'), m = ofMine(r.id, c.get('me').id), on = !!(await c.req.json()).done
    if (!r.lessons.some((l) => l.id === lid)) fail('That lesson no longer exists.', 404)
    if (m.passed_at) return c.json({ state: 'passed' })
    return c.json({ state: settle(c, r, m, { ...m, done: on ? [...new Set([...m.done, lid])] : m.done.filter((x) => x !== lid) }) })
  })
  ws.post('/courses/:id/exam', async (c) => {
    const r = one(c), m = ofMine(r.id, c.get('me').id), qs = r.exam.questions
    if (!qs.length) fail('This course has no exam.')
    if (m.exam_ok || m.passed_at) fail('You have already passed it.', 409)
    if (!r.lessons.every((l) => m.done.includes(l.id))) fail('Finish the lessons first.')
    if (m.tries && Date.now() < m.tried_at + r.exam.wait * HOUR) fail('You can not try again yet.', 429)
    const answers = list((await c.req.json()).answers, 'Answers', 100)
    if (answers.length !== qs.length || answers.some((a) => a === null || a === undefined)) fail('Answer every question.')
    const right = qs.filter((q, i) => Number(answers[i]) === q.right).length, score = Math.floor((right / qs.length) * 100), ok = score >= r.exam.pass, now = Date.now()
    const state = settle(c, r, m, { ...m, score, tries: m.tries + 1, tried_at: now, exam_ok: +ok })
    return c.json({ score, right, total: qs.length, passed: ok, state, retryAt: ok ? 0 : now + r.exam.wait * HOUR })
  })

  // ---------- Who is doing it ----------
  ws.get('/courses/:id/people', (c) => {
    const r = one(c), w = c.get('w'), rows = new Map(all('SELECT p.*, u.display_name FROM course_people p LEFT JOIN users u ON u.id=p.by_id WHERE course_id=?', r.id).map((x) => [x.user_id as number, x]))
    const ORDER: CourseState[] = ['waiting', 'started', 'new', 'passed']
    return c.json(staff(w.id).filter((p) => signs(c, p) && (rows.has(p.id) || fits(p.tokens, r.roles))).map((p): Pupil => {
      const x = rows.get(p.id), m = x ? readMine(x) : NONE
      return { person: { id: p.id, username: p.username, displayName: p.displayName, avatar: p.avatar }, done: r.lessons.filter((l) => m.done.includes(l.id)).length, score: m.score, examPassed: !!m.exam_ok, tries: m.tries, state: stateOf(r, m), passedAt: m.passed_at, by: x?.display_name ?? '' }
    }).sort((a, b) => ORDER.indexOf(a.state) - ORDER.indexOf(b.state)))
  })
  /** Signs someone off, whatever they had left, or takes it back so they do it again. */
  ws.post('/courses/:id/people/:uid', async (c) => {
    const r = one(c), w = c.get('w'), p = staff(w.id).find((x) => x.id === Number(c.req.param('uid'))) ?? fail('That person is not in the team.', 404)
    if (!signs(c, p)) fail('You can only sign off your own people.', 403)
    const ok = !!(await c.req.json()).passed, m = ofMine(r.id, p.id)
    if (ok === !!m.passed_at) return c.json({ ok: true })
    if (ok) { save(r.id, p.id, { ...m, passed_at: Date.now(), by_id: c.get('me').id }); tell(w.id, [p.id], 'course-passed', { name: r.name }, 'course:' + r.id, c.get('me').id) }
    else run('DELETE FROM course_people WHERE course_id=? AND user_id=?', r.id, p.id)
    audit(c, ok ? 'Signed off a course' : 'Took back a course', `${p.username}: ${r.name}`)
    return c.json({ ok: true })
  })
  /** What someone has passed, for their page. */
  ws.get('/staff/:id/courses', (c) => {
    const id = Number(c.req.param('id'))
    if (id !== c.get('me').id && !can(c, 'staff.view')) fail("Your rank doesn't have permission for this.", 403)
    return c.json(all('SELECT c.*, p.passed_at p_at FROM course_people p JOIN courses c ON c.id=p.course_id WHERE c.wid=? AND p.user_id=? AND p.passed_at IS NOT NULL ORDER BY p.passed_at DESC', c.get('w').id, id).filter((r) => sees(c, read(r)) || id === c.get('me').id).map((r) => ({ id: r.id, name: r.name, color: r.color, at: r.p_at })))
  })

  // ---------- Writing them ----------
  const input = async (c: Ctx) => {
    if (!manages(c)) fail("Your rank doesn't have permission for this.", 403)
    const v = await c.req.json(), key = (x: unknown) => (typeof x === 'string' && /^[\w-]{1,40}$/.test(x) ? x : newId())
    const lessons: Lesson[] = list(v.lessons ?? [], 'Lessons', 60).map((l: any) => ({ id: key(l.id), title: str(l.title, 'Title', 120), body: str(l.body ?? '', 'Text', 50_000, 0), image: safeUrl(l.image), video: safeUrl(l.video) }))
    const questions: Question[] = list(v.exam?.questions ?? [], 'Questions', 60).map((q: any) => {
      const options = list(q.options, 'Options', 8).map((o) => str(o, 'Option', 300))
      if (options.length < 2) fail('Each question needs at least two options.')
      return { id: key(q.id), text: str(q.text, 'Question', 500), options, right: int(q.right, 'Right answer', 0, options.length - 1) }
    })
    if (new Set(lessons.map((l) => l.id)).size !== lessons.length) fail('Two lessons are the same.')
    if (!lessons.length && !questions.length && !v.practical) fail('Write a lesson, an exam or ask for someone to sign it off.')
    return [str(v.name, 'Name', 80), str(v.summary ?? '', 'Description', 300, 0), safeUrl(v.image), color(v.color), +!!v.open, JSON.stringify(ids(v.roles)), JSON.stringify(lessons), JSON.stringify({ questions, pass: int(v.exam?.pass ?? 80, 'Score', 1, 100), wait: int(v.exam?.wait ?? 0, 'Hours', 0, 720) } satisfies Exam), +!!v.practical] as const
  }
  ws.post('/courses', async (c) => {
    const d = await input(c), id = newId()
    if (get('SELECT COUNT(*) n FROM courses WHERE wid=?', c.get('w').id)!.n >= 200) fail('There are too many courses.')
    run('INSERT INTO courses(name,summary,image,color,open,roles,lessons,exam,practical,id,wid,at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)', ...d, id, c.get('w').id, Date.now())
    audit(c, 'Created a course', d[0])
    return c.json({ id })
  })
  ws.put('/courses/:id', async (c) => {
    const d = await input(c), r = one(c)
    run('UPDATE courses SET name=?,summary=?,image=?,color=?,open=?,roles=?,lessons=?,exam=?,practical=? WHERE id=?', ...d, r.id)
    audit(c, 'Edited a course', d[0])
    return c.json({ id: r.id })
  })
  ws.delete('/courses/:id', (c) => { if (!manages(c)) fail("Your rank doesn't have permission for this.", 403); const r = one(c); run('DELETE FROM courses WHERE id=?', r.id); audit(c, 'Deleted a course', r.name); return c.json({ ok: true }) })
}
