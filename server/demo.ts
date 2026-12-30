// Fills a made-up company so anyone can try the dashboard with `npm run demo`. Every person here is made up.
import { defaultDiscipline } from '../shared/discipline.ts'
import { emptyRequirement } from '../shared/promotion.ts'
import { DEFAULT_THEME, PERM_PRESETS } from '../shared/types.ts'
import { FORM_STARTERS } from '../shared/forms.ts'
import { FORM_LAYOUTS, localize, TEMPLATES } from '../shared/templates.ts'
import { readFileSync } from 'node:fs'
import { all, get, newId, run, tx } from './db.ts'
import { addPage } from './api.ts'

const H = 3600_000, D = 24 * H
const ES = process.env.DEMO_LANG === 'es'
const dict: Record<string, string> = ES ? JSON.parse(readFileSync(new URL('../web/src/es.json', import.meta.url), 'utf8')) : {}
const t = (s: string) => dict[s] ?? s
const pick = (en: string, es: string) => (ES ? es : en)

/** Details of the made-up people. */
function details() {
  const zones = ['Europe/Madrid', 'Europe/London', 'America/New_York', 'America/Mexico_City', 'Asia/Tokyo'], covers = ['#0D69AC', '#C4281C', '#6B327C', '#A05F35', '#12857F', '#287F47']
  const about = [pick('I run the hotel. Ask me anything.', 'Llevo el hotel. Preguntadme lo que queráis.'), pick('Front desk and trainings.', 'Recepción y entrenamientos.'), '', pick('Usually here on weekends.', 'Suelo estar los fines de semana.')]
  for (let i = 0; i < 16; i++) {
    const id = i + 1, joined = new Date(Date.now() - (40 + ((i * 97) % 700)) * D).toISOString().slice(0, 10)
    const data = { discord: `demo.${['marlo', 'suki', 'tobias', 'wren', 'ines', 'caspian', 'odette', 'rafi', 'linnea', 'bram', 'yuna', 'mateo', 'freya', 'idris', 'pilar', 'otis'][i]}`, birthday: `${String((i * 5) % 12 + 1).padStart(2, '0')}-${String((i * 11) % 27 + 1).padStart(2, '0')}`, timezone: zones[i % 5], joined, ...(id > 1 ? { manager: id < 5 ? 1 : id < 9 ? 2 + (i % 3) : 5 + (i % 4) } : {}) }
    if (i % 5 === 3) delete (data as Record<string, unknown>).discord
    run('INSERT INTO person_info SELECT ?,id,? FROM users WHERE id=?', 'demo', JSON.stringify({ about: about[i] ?? '', cover: i ? covers[i % 6] : '', coverImage: '', data }), id)
  }
}

export function seed() {
  const now = Date.now(), w = 'demo'
  if (get('SELECT 1 FROM users')) { if (get("SELECT 1 FROM workspaces WHERE id='demo'") && !get('SELECT 1 FROM person_info')) details(); return } // Keep what was changed the last time.
  const names = ['Marlo', 'Suki', 'Tobias', 'Wren', 'Ines', 'Caspian', 'Odette', 'Rafi', 'Linnea', 'Bram', 'Yuna', 'Mateo', 'Freya', 'Idris', 'Pilar', 'Otis']
  const roles: [string, number, number, readonly string[]][] = [['Owner', 255, 1, PERM_PRESETS.admin], ['Manager', 200, 3, PERM_PRESETS.manager], ['Supervisor', 100, 4, PERM_PRESETS.manager], ['Crew', 50, 5, PERM_PRESETS.staff], ['Trainee', 10, 3, PERM_PRESETS.staff], ['Member', 1, 1284, []]]
  tx(() => {
    names.forEach((n, i) => run('INSERT INTO users(id,username,display_name,instance_owner) VALUES(?,?,?,?)', i + 1, n.toLowerCase() + '_demo', n, +(i === 0)))
    run('INSERT INTO workspaces(id,name,group_id,language,timezone,theme,owner_id,created_at,synced_at) VALUES(?,?,?,?,?,?,?,?,?)', w, 'Harbor Hotel', '1234567', ES ? 'es' : 'en', 'Europe/Madrid', JSON.stringify(DEFAULT_THEME), 1, now, now)
    roles.forEach(([n, rank, count, perms], i) => run('INSERT INTO roles(wid,id,name,rank,member_count,perms) VALUES(?,?,?,?,?,?)', w, String(i + 1), n, rank, count, JSON.stringify(perms)))
    names.forEach((_, i) => run('INSERT INTO members VALUES(?,?,?)', w, i + 1, JSON.stringify([String(i === 0 ? 1 : i < 4 ? 2 : i < 8 ? 3 : i < 13 ? 4 : 5)])))
    run('INSERT INTO teams(id,wid,name,color,perms,roles,people) VALUES(?,?,?,?,?,?,?)', 'hr', w, pick('Human Resources', 'Recursos Humanos'), '#6B327C', JSON.stringify(['access', 'forms.review', 'staff.notes']), '[]', JSON.stringify([{ id: 9 }, { id: 12 }]))
    run('UPDATE workspaces SET promotion=? WHERE id=?', JSON.stringify({ 4: { ...emptyRequirement(['5']), minutes: 60, days: 7, clean: true }, 3: { ...emptyRequirement(['4']), minutes: 240, days: 14, hosted: 1, quotas: 1, clean: true } }), w)
    const lists: Record<string, string> = {}
    for (const x of TEMPLATES) lists[x.id] = addPage(w, {
      name: t(x.name), template: x.id, blocks: x.layouts[0].blocks.map((b) => ({ ...b, id: newId(), props: localize(b.props, t) })),
      fields: x.collection?.fields.map((f) => ({ ...f, name: t(f.name), options: f.options?.map(t) })),
    }).collectionId
    const posts = [pick('Summer uniforms are in the locker room. Please wear them from **Monday**.', 'Los uniformes de verano están en el vestuario. Usadlos a partir del **lunes**.'), pick('Thanks to everyone who covered the front desk on Saturday. We had 212 guests, a new record.', 'Gracias a quienes cubristeis la recepción el sábado. Tuvimos 212 huéspedes, un nuevo récord.'), pick('The elevator on floor 3 is fixed. Send guests there again.', 'El ascensor de la planta 3 ya funciona. Podéis volver a enviar huéspedes.'), pick('Reminder: trainees need two sessions before their first solo shift.', 'Recordatorio: quien está en prácticas necesita dos sesiones antes de su primer turno.')]
    posts.forEach((b, i) => run('INSERT INTO posts(id,wid,user_id,body,image,pinned,at) VALUES(?,?,?,?,?,?,?)', newId(), w, i + 1, b, '', +(i === 0), now - (i * 19 + 2) * H))
    names.forEach((_, i) => { for (let d = 0; d < 16; d++) if ((i * 7 + d * 5) % 4) { const s = now - d * D - ((i % 5) + 2) * H; run('INSERT INTO activity(id,wid,user_id,start,end,job) VALUES(?,?,?,?,?,?)', newId(), w, i + 1, s, s + (15 + ((i * 13 + d * 29) % 70)) * 60000, 'demo') } })
    run('INSERT INTO quotas(id,wid,name,metric,target,period,roles) VALUES(?,?,?,?,?,?,?)', newId(), w, t('Weekly activity'), 'minutes', 150, 'week', '[]')
    run('INSERT INTO quotas(id,wid,name,metric,target,period,roles) VALUES(?,?,?,?,?,?,?)', newId(), w, t('Host a session'), 'hosted', 1, 'week', '["1","2","3"]')
    const types = [[pick('Training', 'Entrenamiento'), '#287F47', [{ name: pick('Trainer', 'Entrenador'), count: 2 }, { name: t('Trainee'), count: 8 }]], [pick('Shift', 'Turno'), '#0D69AC', [{ name: pick('Front desk', 'Recepción'), count: 2 }, { name: pick('Security', 'Seguridad'), count: 3 }]]] as const
    const tid = types.map(([n, c, s]) => { const id = newId(); run('INSERT INTO session_types VALUES(?,?,?,?,?)', id, w, n, c, JSON.stringify(s)); return id })
    for (let i = -3; i < 7; i++) {
      const id = newId(), k = Math.abs(i) % 2, start = Math.floor((now + i * 0.8 * D) / H) * H + 3 * H
      run('INSERT INTO sessions(id,wid,type_id,title,start,minutes,host_id) VALUES(?,?,?,?,?,?,?)', id, w, tid[k], '', start, 60, (Math.abs(i) % 5) + 1)
      types[k][2].forEach((s, a) => { for (let j = 0; j < s.count - 1; j++) run('INSERT OR IGNORE INTO claims VALUES(?,?,?)', id, s.name, 6 + ((a * 5 + j + Math.abs(i)) % 10)) })
    }
    const day = (n: number) => new Date(now + n * D).toISOString().slice(0, 10)
    for (const [u, a, b, r, s] of [[5, -2, 3, 'Family trip', 'approved'], [9, 2, 9, 'Exams', 'pending'], [12, 1, 4, pick('Moving house', 'Mudanza'), 'pending']] as const) run('INSERT INTO notices(id,wid,user_id,start,end,reason,status,at) VALUES(?,?,?,?,?,?,?,?)', newId(), w, u, day(a), day(b), t(r), s, now - H)
    for (const [k, title, b] of [['doc', t('Staff handbook'), pick('# Welcome\n\nYour first week, step by step:\n\n1. Attend a training session\n2. Shadow someone at the front desk\n3. Claim your first shift', '# Te damos la bienvenida\n\nTu primera semana, paso a paso:\n\n1. Asiste a un entrenamiento\n2. Acompaña a alguien en recepción\n3. Reserva tu primer turno')], ['doc', t('How to host a session'), pick('Open the server **10 minutes** early and greet people in the lobby.', 'Abre el servidor **10 minutos** antes y saluda a la gente en el vestíbulo.')], ['policy', t('Code of conduct'), pick('Treat guests and colleagues with respect.\n\n- No spam\n- No arguments in front of guests\n- Tell a supervisor if something goes wrong', 'Trata con respeto a huéspedes y compañeros.\n\n- Nada de spam\n- Nada de discusiones delante de los huéspedes\n- Avisa a un supervisor si algo va mal')]] as const) run('INSERT INTO docs(id,wid,kind,title,body,roles,user_id,at) VALUES(?,?,?,?,?,?,?,?)', newId(), w, k, title, b, '[]', 2, now - 3 * D)
    for (const [id, name, tint, parent] of [['trainings', pick('Trainings', 'Entrenamientos'), '#0D69AC', ''], ['hr', pick('Human resources', 'Recursos humanos'), '#B3472E', ''], ['front', pick('Front desk', 'Recepción'), '#287F47', 'trainings']]) run("INSERT INTO doc_folders(id,wid,kind,name,color,roles,parent_id) VALUES(?,?,'doc',?,?,'[]',?)", id, w, name, tint, parent)
    for (const [title, body, url, folder] of [[pick('Radio codes', 'Códigos de radio'), pick('**10-4** means received.', '**10-4** significa recibido.'), '', 'trainings'], [pick('How to check someone in', 'Cómo registrar a un huésped'), pick('Say hello, ask for the name and give them the key.', 'Saluda, pide el nombre y entrega la llave.'), '', 'front'], [pick('Roblox rules', 'Normas de Roblox'), '', 'https://en.help.roblox.com', 'hr']]) run("INSERT INTO docs(id,wid,kind,title,body,roles,url,folder_id,user_id,at) VALUES(?,?,'doc',?,?,'[]',?,?,2,?)", newId(), w, title, body, url, folder, now - 2 * D)
    run("INSERT INTO quotas(id,wid,name,metric,target,unit,period,roles) VALUES(?,?,?,'manual',5,?,'week','[]')", newId(), w, pick('Tidy the lobby', 'Ordenar el vestíbulo'), pick('times', 'veces'))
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
  })
}
