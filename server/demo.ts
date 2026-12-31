// Fills a made-up company so anyone can try the dashboard with `npm run demo`. Every person here is made up.
import { defaultDiscipline } from '../shared/discipline.ts'
import { emptyRequirement } from '../shared/promotion.ts'
import { DEFAULT_THEME, PERM_PRESETS } from '../shared/types.ts'
import { FORM_STARTERS } from '../shared/forms.ts'
import { FORM_LAYOUTS, localize, TEMPLATES } from '../shared/templates.ts'
import { readFileSync } from 'node:fs'
import { all, get, NEW_DEMO, newId, run, tx } from './db.ts'
import { addPage } from './api.ts'

const H = 3600_000, D = 24 * H
const ES = process.env.DEMO_LANG === 'es'
const dict: Record<string, string> = ES ? JSON.parse(readFileSync(new URL('../web/src/es.json', import.meta.url), 'utf8')) : {}
const t = (s: string) => dict[s] ?? s
const pick = (en: string, es: string) => (ES ? es : en)

/** Details of the made-up people. */
function details(w = 'demo') {
  const zones = ['Europe/Madrid', 'Europe/London', 'America/New_York', 'America/Mexico_City', 'Asia/Tokyo'], covers = ['#0D69AC', '#C4281C', '#6B327C', '#A05F35', '#12857F', '#287F47']
  const about = [pick('I run the hotel. Ask me anything.', 'Llevo el hotel. Preguntadme lo que queráis.'), pick('Front desk and trainings.', 'Recepción y entrenamientos.'), '', pick('Usually here on weekends.', 'Suelo estar los fines de semana.')]
  for (let i = 0; i < 16; i++) {
    const id = i + 1, joined = new Date(Date.now() - (40 + ((i * 97) % 700)) * D).toISOString().slice(0, 10)
    const data = { discord: `demo.${['marlo', 'suki', 'tobias', 'wren', 'ines', 'caspian', 'odette', 'rafi', 'linnea', 'bram', 'yuna', 'mateo', 'freya', 'idris', 'pilar', 'otis'][i]}`, birthday: `${String((i * 5) % 12 + 1).padStart(2, '0')}-${String((i * 11) % 27 + 1).padStart(2, '0')}`, timezone: zones[i % 5], joined, ...(id > 1 ? { manager: id < 5 ? 1 : id < 9 ? 2 + (i % 3) : 5 + (i % 4) } : {}) }
    if (i % 5 === 3) delete (data as Record<string, unknown>).discord
    run('INSERT INTO person_info SELECT ?,id,? FROM users WHERE id=?', w, JSON.stringify({ about: about[i] ?? '', cover: i ? covers[i % 6] : '', coverImage: '', data }), id)
  }
}

/** How the past sessions went: most people came. */
const went = (w: string, now: number) => all('SELECT s.id, k.user_id u FROM sessions s JOIN claims k ON k.session_id=s.id WHERE s.wid=? AND s.start+s.minutes*60000<?', w, now).forEach((r, i) => {
  const state = i % 9 === 4 ? 'absent' : i % 7 === 3 ? 'late' : 'came'
  run('UPDATE claims SET state=?, minutes=? WHERE session_id=? AND user_id=?', state, state === 'absent' ? 0 : state === 'late' ? 38 : 60, r.id, r.u); run('UPDATE sessions SET checked_at=? WHERE id=?', now, r.id)
})
const names = ['Marlo', 'Suki', 'Tobias', 'Wren', 'Ines', 'Caspian', 'Odette', 'Rafi', 'Linnea', 'Bram', 'Yuna', 'Mateo', 'Freya', 'Idris', 'Pilar', 'Otis']
const people = () => names.forEach((n, i) => run('INSERT INTO users(id,username,display_name,instance_owner) VALUES(?,?,?,?)', i + 1, n.toLowerCase() + '_demo', n, +(i === 0)))
const GAMES = [['101', pick('The hotel', 'El hotel')], ['102', pick('Training center', 'Centro de entrenamiento')]]
const played = (w: string, now: number) => { for (const [place, name] of GAMES) run('INSERT OR IGNORE INTO games(wid,place,name,seen_at) VALUES(?,?,?,?)', w, place, name, now); names.forEach((_, i) => { for (let d = 0; d < 16; d++) if ((i * 7 + d * 5) % 4) { const s = now - d * D - ((i % 5) + 2) * H; const long = (15 + ((i * 13 + d * 29) % 70)) * 60000, place = GAMES[+((i + d) % 4 === 1)][0], away = (i + d) % 3 ? 0 : 9 * 60000; run('INSERT INTO activity(id,wid,user_id,start,end,job,place) VALUES(?,?,?,?,?,?,?)', newId(), w, i + 1, s, s + long, 'demo' + d, place); run('INSERT INTO stays(id,wid,user_id,start,end,job,place,gone) VALUES(?,?,?,?,?,?,?,1)', newId(), w, i + 1, s, s + long + away, 'demo' + d, place) } }) }

/** A new company in the demo gets a made-up team that already plays and hosts sessions. What it says and how it looks is up to whoever makes it. */
export function fill(w: string, roleIds: string[], owner = '') {
  const now = Date.now(), type = get('SELECT * FROM session_types WHERE wid=?', w), slot = type && JSON.parse(type.slots).at(-1).name
  if (owner) run('UPDATE users SET display_name=? WHERE id=1', owner)
  // From the lowest rank to the highest.
  const [, trainee, staff, supervisor, manager, boss] = roleIds
  names.forEach((_, i) => run('INSERT INTO members VALUES(?,?,?) ON CONFLICT DO UPDATE SET roles=excluded.roles', w, i + 1, JSON.stringify([i === 0 ? boss : i < 4 ? manager : i < 8 ? supervisor : i < 13 ? staff : trainee])))
  for (const [id, perms] of [[boss, PERM_PRESETS.admin], [manager, PERM_PRESETS.manager], [supervisor, PERM_PRESETS.manager], [staff, PERM_PRESETS.staff], [trainee, PERM_PRESETS.staff]] as const) run('UPDATE roles SET perms=? WHERE wid=? AND id=?', JSON.stringify(perms), w, id)
  for (let i = 1; i <= names.length; i++) run('INSERT INTO staff_seen(wid,user_id,at) VALUES(?,?,0)', w, i)
  played(w, now); details(w)
  if (type) for (let i = -6; i < 7; i++) {
    const id = newId(); run('INSERT INTO sessions(id,wid,type_id,title,start,minutes,host_id) VALUES(?,?,?,?,?,?,?)', id, w, type.id, '', Math.floor((now + i * 0.9 * D) / H) * H + 3 * H, 60, (Math.abs(i) % 5) + 1)
    for (let j = 0; j < 4; j++) run('INSERT OR IGNORE INTO claims(session_id,slot,user_id) VALUES(?,?,?)', id, slot, 6 + ((j * 3 + Math.abs(i)) % 10))
  }
  went(w, now)
}

/** Things to fill each part of a company with. The demo has them all; a company being made gets the ones for whatever is still empty. */
const own = (w: string, id: string) => (w === 'demo' || !id ? id : `${id}-${w}`)
const PARTS: [table: string, (w: string, now: number, team: string, hosts: string) => void][] = [
  ['tasks', (w, now, team) => {
  { const day = (n: number) => new Date(now + n * D).toISOString().slice(0, 10), put = (title: string, body: string, due: string, priority: number, status: string, people: number[], team: string, steps: [string, boolean][], by: number) => run('INSERT INTO tasks(id,wid,title,body,due,priority,status,people,team_id,steps,user_id,at,done_at,reminded) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,1)', newId(), w, title, body, due, priority, status, JSON.stringify(people), team, JSON.stringify(steps.map(([text, done]) => ({ text, done }))), by, now - 2 * D, status === 'done' ? now - D : null)
    put(pick('Prepare the event of Saturday', 'Preparar el evento del sábado'), pick('We expect a full lobby.', 'Esperamos el vestíbulo lleno.'), day(3), 2, 'doing', [1, 4], '', [[pick('Book the server', 'Reservar el servidor'), true], [pick('Write the announcement', 'Escribir el anuncio'), false], [pick('Choose who hosts', 'Elegir quién organiza'), false]], 1)
    put(pick('Review the new applications', 'Revisar las solicitudes nuevas'), '', day(1), 1, 'todo', [1], '', [], 1)
    put(pick('Update the uniforms', 'Actualizar los uniformes'), '', day(-1), 0, 'todo', [2, 8], '', [], 1)
    put(pick('Patrol the lobby on Friday night', 'Patrullar el vestíbulo el viernes por la noche'), '', day(4), 0, 'todo', [], team, [], 6)
    put(pick('Welcome the new trainees', 'Dar la bienvenida a los trainees nuevos'), '', '', 0, 'done', [5], '', [], 1) }
  }],
  ['courses', (w, now) => {
  { const exam = { pass: 70, wait: 1, questions: [{ id: 'q1', text: pick('Someone is breaking the rules. What do you do first?', 'Alguien se salta las normas. ¿Qué haces primero?'), options: [pick('Ban them', 'Echarlo'), pick('Warn them politely', 'Avisarle con educación'), pick('Ignore it', 'No hacer caso')], right: 1 }, { id: 'q2', text: pick('Who do you call if it goes on?', '¿A quién avisas si sigue?'), options: [pick('A supervisor', 'A un supervisor'), pick('Nobody', 'A nadie')], right: 0 }] }, none = { pass: 80, wait: 0, questions: [] }
    const lesson = (id: string, title: string, body: string) => ({ id, title, body, image: '', video: '' })
    const put = (id: string, name: string, summary: string, tint: string, lessons: object[], ex: object, practical: number, at: number) => run('INSERT INTO courses(id,wid,name,summary,color,open,lessons,exam,practical,at) VALUES(?,?,?,?,?,1,?,?,?,?)', own(w, id), w, name, summary, tint, JSON.stringify(lessons), JSON.stringify(ex), practical, now - 30 * D + at)
    put('first', pick('First day', 'Primer día'), pick('What to know before your first shift.', 'Lo que hay que saber antes del primer turno.'), '#0D69AC', [lesson('a', pick('Welcome', 'Te damos la bienvenida'), pick('Glad to have you here.\n\n- Wear your uniform\n- Say hello to everyone who comes in\n- Ask if you have any doubt', 'Qué bien que estés aquí.\n\n- Lleva el uniforme\n- Saluda a quien entre\n- Pregunta si tienes dudas')), lesson('b', pick('Your first shift', 'Tu primer turno'), pick('Claim a spot in **Sessions** and be there **5 minutes early**.', 'Reserva una plaza en **Sesiones** y llega **5 minutos antes**.'))], none, 0, 1)
    put('security', pick('Security', 'Seguridad'), pick('How to keep the hotel calm.', 'Cómo mantener la calma en el hotel.'), '#C4281C', [lesson('a', pick('Warnings', 'Avisos'), pick('First you warn, **always with respect**. If it goes on, call a supervisor.', 'Primero se avisa, **siempre con respeto**. Si sigue, llama a un supervisor.')), lesson('b', pick('Difficult people', 'Gente difícil'), pick('Stay calm and write down what happened.', 'Mantén la calma y apunta lo que ha pasado.'))], exam, 0, 2)
    put('hosting', pick('Hosting a session', 'Organizar una sesión'), pick('For whoever wants to be a supervisor.', 'Para quien quiera ser supervisor.'), '#287F47', [lesson('a', pick('Before you start', 'Antes de empezar'), pick('Check the server, the uniforms and the spots.', 'Revisa el servidor, los uniformes y las plazas.'))], none, 1, 3)
    const did = (id: string, u: number, done: string[], passed: boolean, score: number | null = null) => run('INSERT INTO course_people(course_id,user_id,done,score,tries,exam_ok,passed_at) VALUES(?,?,?,?,?,?,?)', own(w, id), u, JSON.stringify(done), score, +(score !== null), +passed, passed ? now - u * D : null)
    did('first', 1, ['a', 'b'], true); did('security', 1, ['a'], false); for (const u of [9, 10, 11, 12, 14, 16]) did('first', u, ['a', 'b'], true); did('first', 15, ['a'], false); did('security', 10, ['a', 'b'], true, 100); did('hosting', 10, ['a'], false); did('hosting', 12, ['a'], false) }
  }],
  ['posts', (w, now) => {
  const posts = [pick('Summer uniforms are in the locker room. Please wear them from **Monday**.', 'Los uniformes de verano están en el vestuario. Usadlos a partir del **lunes**.'), pick('Thanks to everyone who covered the front desk on Saturday. We had 212 guests, a new record.', 'Gracias a quienes cubristeis la recepción el sábado. Tuvimos 212 huéspedes, un nuevo récord.'), pick('The elevator on floor 3 is fixed. Send guests there again.', 'El ascensor de la planta 3 ya funciona. Podéis volver a enviar huéspedes.'), pick('Reminder: trainees need two sessions before their first solo shift.', 'Recordatorio: quien está en prácticas necesita dos sesiones antes de su primer turno.')]
  posts.forEach((b, i) => run('INSERT INTO posts(id,wid,user_id,body,image,pinned,at) VALUES(?,?,?,?,?,?,?)', newId(), w, i + 1, b, '', +(i === 0), now - (i * 19 + 2) * H))
  }],
  ['quotas', (w, _, __, hosts) => {
  run('INSERT INTO quotas(id,wid,name,metric,target,period,roles) VALUES(?,?,?,?,?,?,?)', newId(), w, t('Weekly activity'), 'minutes', 150, 'week', '[]')
  run('INSERT INTO quotas(id,wid,name,metric,target,period,roles) VALUES(?,?,?,?,?,?,?)', newId(), w, t('Host a session'), 'hosted', 1, 'week', hosts)
  run("INSERT INTO quotas(id,wid,name,metric,target,unit,period,roles) VALUES(?,?,?,'manual',5,?,'week','[]')", newId(), w, pick('Tidy the lobby', 'Ordenar el vestíbulo'), pick('times', 'veces'))
  }],
  ['session_series', (w, now) => {
    const type = get('SELECT id FROM session_types WHERE wid=?', w)?.id
  { const today = new Date(now).toISOString().slice(0, 10); run('INSERT INTO session_series(id,wid,type_id,title,minutes,host_id,days,time,since,made) VALUES(?,?,?,?,60,2,?,?,?,?)', own(w, 'weekly'), w, type, pick('Weekly training', 'Entrenamiento semanal'), '[1,3]', '18:00', today, today) }
  }],
  ['cases', (w, now) => {
  { const put = (id: string, n: number, kind: string, title: string, by: number, status: string, who: number | null, hours: number, says: [number, string, number?][], player = '') => { id = own(w, id); run('INSERT INTO cases(id,wid,number,kind,title,user_id,player,assignee_id,status,at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', id, w, n, kind, title, by, player, who, status, now - (hours + 5) * H, now - hours * H); says.forEach(([u, body, inside], i) => run('INSERT INTO case_posts(id,case_id,user_id,body,inside,at) VALUES(?,?,?,?,?,?)', newId(), id, u, body, inside ?? 0, now - (hours + (says.length - 1 - i) * 2) * H)) }
    put('case1', 1, 'question', pick('Can I change my shift?', '¿Puedo cambiar de turno?'), 9, 'answered', 1, 30, [[9, pick('I have exams on Thursday. Can someone take my spot?', 'Tengo exámenes el jueves. ¿Puede alguien quedarse mi plaza?')], [1, pick('Of course. Leave the spot and whoever is waiting gets it.', 'Claro. Suelta la plaza y se la queda quien esté esperando.')]])
    put('case2', 2, 'player', pick('Someone keeps blocking the elevator', 'Alguien bloquea el ascensor todo el rato'), 11, 'open', 1, 6, [[11, pick('He was asked to stop three times and went on. It was yesterday around seven.', 'Se le pidió tres veces que parara y siguió. Fue ayer sobre las siete.')], [1, pick('Second time this month.', 'Segunda vez este mes.'), 1]], 'lobby_blocker_demo')
    put('case3', 3, 'idea', pick('A quiz night in the lobby', 'Una noche de preguntas en el vestíbulo'), 13, 'open', null, 2, [[13, pick('We could do it on the last Friday of each month, with a prize for the winner.', 'Podríamos hacerla el último viernes de cada mes, con un premio para quien gane.')]]) }
  }],
  ['notices', (w, now) => {
  const day = (n: number) => new Date(now + n * D).toISOString().slice(0, 10)
  for (const [u, a, b, r, s] of [[5, -2, 3, 'Family trip', 'approved'], [9, 2, 9, 'Exams', 'pending'], [12, 1, 4, pick('Moving house', 'Mudanza'), 'pending']] as const) run('INSERT INTO notices(id,wid,user_id,start,end,reason,status,at) VALUES(?,?,?,?,?,?,?,?)', newId(), w, u, day(a), day(b), t(r), s, now - H)
  }],
  ['docs', (w, now) => {
  for (const [k, title, b] of [['doc', t('Staff handbook'), pick('# Welcome\n\nYour first week, step by step:\n\n1. Attend a training session\n2. Shadow someone at the front desk\n3. Claim your first shift', '# Te damos la bienvenida\n\nTu primera semana, paso a paso:\n\n1. Asiste a un entrenamiento\n2. Acompaña a alguien en recepción\n3. Reserva tu primer turno')], ['doc', t('How to host a session'), pick('Open the server **10 minutes** early and greet people in the lobby.', 'Abre el servidor **10 minutos** antes y saluda a la gente en el vestíbulo.')], ['policy', t('Code of conduct'), pick('Treat guests and colleagues with respect.\n\n- No spam\n- No arguments in front of guests\n- Tell a supervisor if something goes wrong', 'Trata con respeto a huéspedes y compañeros.\n\n- Nada de spam\n- Nada de discusiones delante de los huéspedes\n- Avisa a un supervisor si algo va mal')]] as const) run('INSERT INTO docs(id,wid,kind,title,body,roles,user_id,at) VALUES(?,?,?,?,?,?,?,?)', newId(), w, k, title, b, '[]', 2, now - 3 * D)
  for (const [id, name, tint, parent] of [['trainings', pick('Trainings', 'Entrenamientos'), '#0D69AC', ''], ['hr', pick('Human resources', 'Recursos humanos'), '#B3472E', ''], ['front', pick('Front desk', 'Recepción'), '#287F47', 'trainings']]) run("INSERT INTO doc_folders(id,wid,kind,name,color,roles,parent_id) VALUES(?,?,'doc',?,?,'[]',?)", own(w, id), w, name, tint, own(w, parent))
  for (const [title, body, url, folder] of [[pick('Radio codes', 'Códigos de radio'), pick('**10-4** means received.', '**10-4** significa recibido.'), '', 'trainings'], [pick('How to check someone in', 'Cómo registrar a un huésped'), pick('Say hello, ask for the name and give them the key.', 'Saluda, pide el nombre y entrega la llave.'), '', 'front'], [pick('Roblox rules', 'Normas de Roblox'), '', 'https://en.help.roblox.com', 'hr']]) run("INSERT INTO docs(id,wid,kind,title,body,roles,url,folder_id,user_id,at) VALUES(?,?,'doc',?,?,'[]',?,?,2,?)", newId(), w, title, body, url, own(w, folder), now - 2 * D)
  }],
]
/** Fills what is still empty and leaves the rest alone. Returns how many parts it filled. */
export function examples(w: string, hosts = '[]', team = ''): number {
  let n = 0
  for (const [table, put] of PARTS) if (!get(`SELECT 1 FROM ${table} WHERE wid=? LIMIT 1`, w)) { put(w, Date.now(), team, hosts); n++ }
  return n
}

export function seed() {
  const now = Date.now(), w = 'demo'
  if (get('SELECT 1 FROM users')) { if (get("SELECT 1 FROM workspaces WHERE id='demo'") && !get('SELECT 1 FROM person_info')) details(); return } // Keep what was changed the last time.
  if (NEW_DEMO) return people()
  const roles: [string, number, number, readonly string[]][] = [['Owner', 255, 1, PERM_PRESETS.admin], ['Manager', 200, 3, PERM_PRESETS.manager], ['Supervisor', 100, 4, PERM_PRESETS.manager], ['Crew', 50, 5, PERM_PRESETS.staff], ['Trainee', 10, 3, PERM_PRESETS.staff], ['Member', 1, 1284, []]]
  tx(() => {
    people()
    run('INSERT INTO workspaces(id,name,group_id,language,timezone,theme,owner_id,created_at,synced_at) VALUES(?,?,?,?,?,?,?,?,?)', w, 'Harbor Hotel', '1234567', ES ? 'es' : 'en', 'Europe/Madrid', JSON.stringify(DEFAULT_THEME), 1, now, now)
    roles.forEach(([n, rank, count, perms], i) => run('INSERT INTO roles(wid,id,name,rank,member_count,perms) VALUES(?,?,?,?,?,?)', w, String(i + 1), n, rank, count, JSON.stringify(perms)))
    names.forEach((_, i) => run('INSERT INTO members VALUES(?,?,?)', w, i + 1, JSON.stringify([String(i === 0 ? 1 : i < 4 ? 2 : i < 8 ? 3 : i < 13 ? 4 : 5)])))
    run('INSERT INTO teams(id,wid,name,color,perms,roles,people) VALUES(?,?,?,?,?,?,?)', 'hr', w, pick('Human Resources', 'Recursos Humanos'), '#6B327C', JSON.stringify(['access', 'forms.review', 'staff.notes']), '[]', JSON.stringify([{ id: 9 }, { id: 12 }]))
    run('UPDATE workspaces SET promotion=? WHERE id=?', JSON.stringify({ 4: { ...emptyRequirement(['5']), minutes: 60, days: 7, courses: ['first'], clean: true }, 3: { ...emptyRequirement(['4']), minutes: 240, days: 14, hosted: 1, courses: ['hosting'], clean: true } }), w)
    run('INSERT INTO teams(id,wid,name,color,perms,roles,people) VALUES(?,?,?,?,?,?,?)', 'sec', w, pick('Security', 'Seguridad'), '#C4281C', JSON.stringify(['access']), '[]', JSON.stringify([{ id: 6, head: true }, { id: 10 }, { id: 11 }, { id: 15 }]))
    const lists: Record<string, string> = {}
    for (const x of TEMPLATES) lists[x.id] = addPage(w, {
      name: t(x.name), template: x.id, blocks: x.layouts[0].blocks.map((b) => ({ ...b, id: newId(), props: localize(b.props, t) })),
      fields: x.collection?.fields.map((f) => ({ ...f, name: t(f.name), options: f.options?.map(t) })),
    }).collectionId
    played(w, now)
    const types = [[pick('Training', 'Entrenamiento'), '#287F47', [{ name: pick('Trainer', 'Entrenador'), count: 2 }, { name: t('Trainee'), count: 8 }]], [pick('Shift', 'Turno'), '#0D69AC', [{ name: pick('Front desk', 'Recepción'), count: 2 }, { name: pick('Security', 'Seguridad'), count: 3 }]]] as const
    const tid = types.map(([n, c, s]) => { const id = newId(); run('INSERT INTO session_types(id,wid,name,color,slots) VALUES(?,?,?,?,?)', id, w, n, c, JSON.stringify(s)); return id })
    for (let i = -3; i < 7; i++) {
      const id = newId(), k = Math.abs(i) % 2, start = Math.floor((now + i * 0.8 * D) / H) * H + 3 * H
      run('INSERT INTO sessions(id,wid,type_id,title,start,minutes,host_id) VALUES(?,?,?,?,?,?,?)', id, w, tid[k], '', start, 60, (Math.abs(i) % 5) + 1)
      types[k][2].forEach((s, a) => { for (let j = 0; j < s.count - 1; j++) run('INSERT OR IGNORE INTO claims(session_id,slot,user_id) VALUES(?,?,?)', id, s.name, 6 + ((a * 5 + j + Math.abs(i)) % 10)) })
    }
    went(w, now)
    examples(w, '["1","2","3"]', 'sec')
    run("INSERT INTO proposals(id,wid,user_id,author_id,from_id,from_name,to_id,to_name,up,reason,at) VALUES(?,?,?,?,'4','Crew','3','Supervisor',1,?,?)", newId(), w, 10, 6, pick('Has hosted every weekend for two months.', 'Lleva dos meses organizando todos los fines de semana.'), now - 5 * H)
    { const s = defaultDiscipline(ES).types[0]; run('INSERT INTO sanctions(id,wid,user_id,author_id,type,name,color,points,reason,at,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', newId(), w, 12, 2, s.id, s.name, s.color, s.points, pick('Left a session without saying anything', 'Se fue de una sesión sin avisar'), now - 3 * D, now + 27 * D) }
    run('INSERT INTO staff_log(id,wid,user_id,author_id,kind,body,at) VALUES(?,?,?,?,?,?,?)', newId(), w, 10, 2, 'praise', pick('Handled a full lobby alone.', 'Atendió un vestíbulo lleno sin ayuda.'), now - 2 * D)
    const staffForm = FORM_STARTERS[0], qs = staffForm.fields.map((f) => ({ ...f, label: t(f.label), options: f.options?.map(t), showIf: f.showIf && { ...f.showIf, values: f.showIf.values.map(t) } }))
    const canvas = FORM_LAYOUTS[0].blocks.map((b) => ({ ...b, id: newId(), props: localize(b.props, t) }))
    run('INSERT INTO forms(id,wid,slug,name,open,fields,settings,blocks,at) VALUES(?,?,?,?,1,?,?,?,?)', 'apply', w, pick('staff-application', 'solicitud-de-staff'), t(staffForm.name), JSON.stringify(qs), JSON.stringify({ once: true, acceptRole: '5' }), JSON.stringify(canvas), now)
    names.slice(12, 15).forEach((_, i) => run('INSERT INTO submissions(id,form_id,user_id,fields,answers,at) VALUES(?,?,?,?,?,?)', newId(), 'apply', 14 + i, JSON.stringify(qs), JSON.stringify({ zone: ['CET', 'GMT', 'EST'][i], hours: t('3 to 7'), before: t('No'), why: pick('I love helping new players and I am online most evenings. I would like to learn how sessions work.', 'Me encanta ayudar a jugadores nuevos y me conecto casi todas las tardes. Me gustaría aprender cómo funcionan las sesiones.'), angry: pick('I ask them to stop, warn them once and call a supervisor.', 'Le pido que pare, le aviso una vez y llamo a un supervisor.'), agree: 'yes' }), now - (i + 1) * 5 * H))
    const add = (c: string, d: object, u: number) => { const id = newId(); run('INSERT INTO records VALUES(?,?,?,?,?)', id, lists[c], JSON.stringify(d), u, now - u * H); return id }
    add('alliances', { group: 'Pinewood Café', rep: 3, status: t('Active'), notes: pick('Shared event every month.', 'Un evento juntos cada mes.') }, 1); add('alliances', { group: 'Lakeside Airport', rep: 2, status: t('Pending') }, 2)
    const r = add('recommendations', { who: 10, why: pick('Always first to help new trainees.', 'Siempre ayuda a quien empieza.'), status: t('Open') }, 6); add('recommendations', { who: 11, why: pick('Best front desk times this month.', 'Los mejores tiempos en recepción este mes.'), status: t('Open') }, 7)
    for (const u of [2, 3, 8, 9]) run('INSERT INTO votes VALUES(?,?)', r, u)
    details()
    for (const [u, a, b, d] of [[7, 'Crew', 'Supervisor', 3], [9, 'Trainee', 'Crew', 9], [4, 'Supervisor', 'Manager', 21]] as const) run('INSERT INTO staff_log(id,wid,user_id,author_id,kind,body,at) VALUES(?,?,?,?,?,?,?)', newId(), w, u, 1, 'rank', `${a} → ${b}`, now - d * D)
    const poll = all('SELECT blocks FROM pages WHERE wid=?', w).flatMap((p) => JSON.parse(p.blocks)).find((b) => b.type === 'poll')
    if (poll) for (let i = 2; i < 13; i++) run('INSERT INTO poll_votes VALUES(?,?,?,?)', w, poll.id, i, poll.props.options.split('\n')[[1, 1, 0, 1, 2, 1, 0, 1, 2, 1, 0][i - 2]])
    // A document with a past, and rules already working.
    const book = get("SELECT * FROM docs WHERE wid=? AND kind='doc' AND body LIKE '# %' LIMIT 1", w)
    if (book) for (const [k, u, d, text] of [['a', 3, 34, pick('# Welcome\n\nYour first week:\n\n1. Attend a training\n2. Claim your first shift', '# Te damos la bienvenida\n\nTu primera semana:\n\n1. Asiste a un entrenamiento\n2. Reserva tu primer turno')], ['b', 2, 12, book.body.split('\n').slice(0, -1).join('\n')]] as const) run('INSERT INTO doc_versions(id,doc_id,title,body,user_id,at) VALUES(?,?,?,?,?,?)', newId() + k, book.id, book.title, text, u, now - d * D)
    for (const m of all('SELECT user_id FROM members WHERE wid=?', w)) run('INSERT INTO staff_seen(wid,user_id,at) VALUES(?,?,0)', w, m.user_id)
    const rule = (id: string, name: string, trigger: object, actions: object[]) => run('INSERT INTO automations(id,wid,name,trigger,actions,user_id,at) VALUES(?,?,?,?,?,1,?)', id, w, name, JSON.stringify({ n: 0, id: '', ...trigger }), JSON.stringify(actions.map((x) => ({ id: '', text: '', days: 0, roles: [], ...x }))), now - 20 * D)
    rule('r1', t('Welcome'), { kind: 'joined' }, [{ kind: 'message', text: t('Welcome to the team, {name}! Start with the documents and the training.') }, { kind: 'task', text: pick('Read the handbook', 'Leer el manual'), days: 7 }])
    for (const [u, d] of [[14, 9], [13, 2]]) run("INSERT INTO automation_runs(automation_id,user_id,key,at,state) VALUES('r1',?,'x',?,'ok')", u, now - d * D)
  })
}
