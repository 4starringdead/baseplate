// People who are not on the team: customers, low ranks, or anyone on Roblox. They can be recommended, and proposed for a
// rank if they are in the group. We keep their name and the last rank we saw.
import type { Hono } from 'hono'
import { readRoles } from './access.ts'
import { all, DEMO, get, run } from './db.ts'
import { savePerson } from './auth.ts'
import { fail, str } from './input.ts'
import * as roblox from './roblox.ts'
import { allowed, can, staff, type Ctx, type Env } from './workspace.ts'

export type Member = ReturnType<typeof staff>[number]

/** Someone we have looked up, shaped like a member of the team who can't do anything. */
export function outsider(wid: string, id: number): Member | undefined {
  const r = get('SELECT o.roles, u.* FROM outsiders o JOIN users u ON u.id=o.user_id WHERE o.wid=? AND o.user_id=?', wid, id)
  if (!r) return
  const held = JSON.parse(r.roles) as string[], mine = readRoles(wid).filter((x) => held.includes(x.id)), top = mine[0]
  return { id: r.id, username: r.username, displayName: r.display_name, avatar: r.avatar, suspended: 0, tokens: [], can: () => false, roleIds: mine.map((x) => x.id), roleId: top?.id ?? '', role: top?.name ?? '', rank: top?.rank ?? 0, teams: [] }
}
export const keepOutsider = (wid: string, id: number, roles: string[]) =>
  run('INSERT INTO outsiders(wid,user_id,roles,at) VALUES(?,?,?,?) ON CONFLICT DO UPDATE SET roles=excluded.roles, at=excluded.at', wid, id, JSON.stringify(roles), Date.now())

/** Someone on the team or, if not, someone we looked up before. */
export const anyone = (wid: string, id: number) => staff(wid).find((x) => x.id === id) ?? outsider(wid, id)

/** Asks Roblox for the rank they have now, so nobody decides on an old one. */
export async function refresh(wid: string, groupId: string, id: number): Promise<Member> {
  if (!DEMO) keepOutsider(wid, id, await roblox.userRoles(id, groupId))
  return outsider(wid, id)!
}
/** Runs with each sync. A failure only means the rank we show is a bit old. */
export async function refreshAll(wid: string, groupId: string) {
  const team = new Set(staff(wid).map((x) => x.id))
  for (const { user_id: id } of all('SELECT user_id FROM outsiders WHERE wid=? ORDER BY at DESC LIMIT 50', wid)) if (!team.has(id)) {
    const held = await roblox.userRoles(id, groupId).catch(() => null)
    if (!held) return
    run('UPDATE outsiders SET roles=? WHERE wid=? AND user_id=?', JSON.stringify(held), wid, id)
  }
}

/** What the dashboard shows of them. The rank of someone on the team is only for those who can see the staff list. */
export const card = (c: Ctx, p: Member, inTeam: boolean, canPropose: boolean) => {
  const see = !inTeam || can(c, 'staff.view')
  return { id: p.id, username: p.username, displayName: p.displayName, avatar: p.avatar, inTeam, inGroup: inTeam || !!p.roleId, role: see ? p.role : '', roleId: see ? p.roleId : '', rank: see ? p.rank : 0, canPropose }
}

export function outsideRoutes(ws: Hono<Env>, tools: { canPropose: (c: Ctx, p: Member) => boolean; limit: (c: Ctx, key: string, max: number) => void }) {
  ws.post('/outsiders', async (c) => {
    const w = c.get('w'), lists = () => all('SELECT fields, add_roles FROM collections WHERE wid=?', w.id).some((x) => x.fields.includes('"member"') && allowed(c, JSON.parse(x.add_roles)))
    if (!can(c, 'staff.propose') && !can(c, 'staff.rank') && !can(c, 'records.manage') && !lists()) fail("Your rank doesn't have permission for this.", 403)
    tools.limit(c, 'outside' + c.get('me').id, 20)
    const name = str((await c.req.json()).username, 'Username', 40).trim().replace(/^@/, '')
    const mate = staff(w.id).find((x) => x.username.toLowerCase() === name.toLowerCase())
    if (mate) return c.json(card(c, mate, true, tools.canPropose(c, mate)))
    let p
    if (DEMO) {
      // The demo has no Roblox behind it: any well-formed name is someone with the lowest rank.
      if (!/^\w{3,20}$/.test(name)) fail('There is no Roblox user with that name.', 404)
      p = { id: 8e9 + [...name.toLowerCase()].reduce((a, x) => (a * 31 + x.charCodeAt(0)) % 9e8, 7), username: name, displayName: name, avatar: '' }
    } else { p = await roblox.userByName(name); p.avatar = (await roblox.avatars([p.id])).get(p.id) ?? '' }
    savePerson(p)
    if (DEMO && !outsider(w.id, p.id)) keepOutsider(w.id, p.id, [readRoles(w.id).at(-1)!.id])
    const known = await refresh(w.id, w.groupId, p.id)
    return c.json(card(c, known, false, !!known.roleId && tools.canPropose(c, known)))
  })
}
