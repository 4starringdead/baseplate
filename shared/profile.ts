// The page of each person: which details it shows, who can read them and who fills them in.
import type { Audience, CollectionField, FieldType } from './types.ts'

/** Details that come with the app. The first group can't be written: it comes from Roblox and from the teams. */
export const FIXED = ['username', 'userId', 'rank', 'teams'] as const
export const WRITTEN = ['discord', 'birthday', 'timezone', 'manager', 'joined'] as const
export type BuiltIn = (typeof FIXED)[number] | (typeof WRITTEN)[number]
export const BUILT_IN: Record<BuiltIn, string> = {
  username: 'Username', userId: 'Roblox ID', rank: 'Rank', teams: 'Departments', discord: 'Discord', birthday: 'Birthday', timezone: 'Time zone', manager: 'Reports to', joined: 'Joined',
}

export type ProfileField = {
  id: string
  /** A built-in detail, or the type of one created by the company. */
  kind: BuiltIn | FieldType
  /** Empty for built-in details that keep their name. */
  name: string
  options?: string[]
  /** Who fills it in: the person, or only who edits the details of others. */
  edit: 'self' | 'staff'
  /** Who can read it, besides the person and who can edit it. */
  view: Audience
}
export const isBuiltIn = (kind: string): kind is BuiltIn => kind in BUILT_IN
export const isFixed = (kind: string) => (FIXED as readonly string[]).includes(kind)
export const asField = (f: ProfileField): CollectionField => ({ id: f.id, name: f.name, type: f.kind as FieldType, options: f.options })

export const DEFAULT_PROFILE: ProfileField[] = (['username', 'userId', 'discord', 'birthday', 'timezone', 'teams', 'manager', 'joined'] as BuiltIn[])
  .map((kind) => ({ id: kind, kind, name: '', edit: kind === 'manager' || kind === 'joined' ? 'staff' : 'self', view: [] }))
