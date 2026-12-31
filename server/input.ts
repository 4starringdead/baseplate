// Small validators. Everything that arrives from a browser goes through these.
import { HTTPException } from 'hono/http-exception'
import { BLOCK_TYPES, COLS, MIN_SIZE, DEFAULT_NAV_STYLE, DEFAULT_THEME, FONTS, NAV_KINDS, PALETTE, type Block, type Nav, type NavItem, type PageLook, type Palette, type SignInLook, type CollectionField, type FieldType, type Theme } from '../shared/types.ts'

export const fail = (message: string, status: 400 | 401 | 403 | 404 | 409 | 429 | 502 = 400): never => { throw new HTTPException(status, { message }) }

export function str(v: unknown, name: string, max = 200, min = 1): string {
  if (typeof v !== 'string') return fail(`${name} is missing.`)
  const s = v.trim()
  if (s.length < min) fail(`${name} can't be empty.`)
  if (s.length > max) fail(`${name} is too long (${max} characters at most).`)
  return s
}
export function int(v: unknown, name: string, min: number, max: number): number {
  const n = Number(v)
  if (v === '' || v === null || !Number.isInteger(n) || n < min || n > max) fail(`${name} must be a whole number from ${min} to ${max}.`)
  return n
}
export function oneOf<T extends string>(v: unknown, options: readonly T[], name: string): T {
  return options.includes(v as T) ? (v as T) : fail(`${name} is not valid.`)
}
export function list(v: unknown, name: string, max = 100): any[] {
  return Array.isArray(v) && v.length <= max ? v : fail(`${name} is not valid.`)
}
export const ids = (v: unknown, name = 'Roles') => [...new Set(list(v ?? [], name, 300).map((x) => str(String(x), name, 40)))]
export function date(v: unknown, name: string): string {
  const s = str(v, name, 10)
  const d = new Date(s + 'T00:00:00Z')
  return /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(+d) && d.toISOString().startsWith(s) ? s : fail(`${name} is not a valid date.`)
}
const HEX = /^#[0-9a-f]{6}$/i
export const color = (v: unknown, name = 'Color') => (typeof v === 'string' && HEX.test(v) ? v.toUpperCase() : fail(`${name} must look like #0D69AC.`))

/** Links may point to the web, to an uploaded file or to a section. Anything else (javascript:, data:) is dropped. */
export const safeUrl = (v: unknown) => (typeof v === 'string' && v.length < 1000 && /^(https?:\/\/|\/uploads\/|page:)/i.test(v.trim()) ? v.trim() : '')

const num = (v: unknown, name: string, min: number, max: number) => { const n = Number(v); return Number.isFinite(n) && n >= min && n <= max ? n : fail(`${name} is not valid.`) }
const maybeColor = (v: unknown) => (typeof v === 'string' && HEX.test(v) ? v.toUpperCase() : '')
export const font = (v: unknown) => (typeof v === 'string' && (v in FONTS || /^custom:[\w-]{1,24}$/.test(v)) ? v : fail('Font is not valid.'))
const palette = (v: any): Palette => Object.fromEntries(PALETTE.map((k) => [k, maybeColor(v?.[k])]).filter(([, c]) => c))
/** The name of a built-in icon, or an uploaded image. */
export const icon = (v: unknown) => safeUrl(v) || str(v, 'Icon', 40)

export function theme(v: any): Theme {
  const t = { ...DEFAULT_THEME, ...(v ?? {}) }
  return {
    accent: color(t.accent, 'Accent'), mode: oneOf(t.mode, ['light', 'dark', 'auto'], 'Mode'), sidebar: oneOf(t.sidebar, ['plain', 'ink', 'accent'], 'Menu style'),
    radius: int(t.radius, 'Corners', 0, 40), headingFont: font(t.headingFont), bodyFont: font(t.bodyFont), headingWeight: num(t.headingWeight, 'Weight', 100, 900), fontSize: num(t.fontSize, 'Size', 12, 22),
    logo: safeUrl(t.logo), light: palette(t.light), dark: palette(t.dark), bgImage: safeUrl(t.bgImage), bgFit: oneOf(t.bgFit, ['cover', 'tile'], 'Fit'), bgDim: num(t.bgDim, 'Darken', 0, 95),
    gap: num(t.gap, 'Gap', 0, 32), width: num(t.width, 'Width', 700, 2400), shadow: oneOf(t.shadow, ['none', 'soft', 'strong'], 'Shadow'), cardBorder: !!t.cardBorder, buttonRadius: num(t.buttonRadius, 'Corners', 0, 30),
    css: str(t.css, 'Custom CSS', 20_000, 0),
  }
}

export function pageLook(v: any): PageLook {
  const out: PageLook = {}
  if (maybeColor(v?.color)) out.color = maybeColor(v.color)
  if (safeUrl(v?.image)) { out.image = safeUrl(v.image); out.fit = v.fit === 'tile' ? 'tile' : 'cover'; out.dim = num(v.dim ?? 0, 'Darken', 0, 95) }
  if (v?.exact) out.exact = true
  if (v?.width) out.width = num(v.width, 'Width', 700, 2400)
  return out
}

export function nav(v: any, pageIds: string[]): Nav {
  const s = { ...DEFAULT_NAV_STYLE, ...(v?.style ?? {}) }, seen = new Set<string>()
  const items = list(v?.items ?? [], 'Menu', 120).flatMap((i: any): NavItem[] => {
    const kind = oneOf(i?.kind, NAV_KINDS, 'Menu item')
    if (kind === 'page' && (!pageIds.includes(i.pageId) || seen.has(i.pageId))) return []
    if (kind === 'page') seen.add(i.pageId)
    const out: NavItem = { id: str(i.id, 'Menu item', 40), kind }
    if (kind === 'page') out.pageId = i.pageId
    if (i.label) out.label = str(i.label, 'Text', 200, 0)
    if (i.icon) out.icon = icon(i.icon)
    if (i.href) out.href = safeUrl(i.href)
    if (i.src) out.src = safeUrl(i.src)
    if (i.size !== undefined) out.size = num(i.size, 'Size', 1, 600)
    if (maybeColor(i.color)) out.color = maybeColor(i.color)
    return [out]
  })
  return { items, style: {
    position: oneOf(s.position, ['left', 'right', 'top'], 'Position'), width: num(s.width, 'Width', 180, 420), floating: !!s.floating,
    bg: maybeColor(s.bg), image: safeUrl(s.image), dim: num(s.dim, 'Darken', 0, 95), text: maybeColor(s.text), activeBg: maybeColor(s.activeBg), activeText: maybeColor(s.activeText), active: oneOf(s.active, ['fill', 'line', 'text'], 'Style'),
    font: s.font ? font(s.font) : '', fontSize: num(s.fontSize, 'Size', 11, 24), itemHeight: num(s.itemHeight, 'Height', 26, 80), gap: num(s.gap, 'Gap', 0, 30), radius: num(s.radius, 'Corners', 0, 40),
    icons: !!s.icons, iconSize: num(s.iconSize, 'Size', 12, 48), brand: oneOf(s.brand, ['row', 'stack', 'logo', 'name'], 'Logo'), logoSize: num(s.logoSize, 'Size', 20, 200), profile: oneOf(s.profile, ['full', 'avatar'], 'Profile'), collapse: !!s.collapse,
  } }
}

export function words(v: any): Record<string, string> {
  const all = Object.entries(v ?? {}).filter(([k, x]) => typeof x === 'string' && x.trim() && k.length < 600)
  if (all.length > 1500) fail('Too many texts.')
  return Object.fromEntries(all.map(([k, x]) => [k, (x as string).slice(0, 600)]))
}
export const signIn = (v: any): SignInLook => ({ on: !!v?.on, title: str(v?.title ?? '', 'Title', 100, 0), text: str(v?.text ?? '', 'Text', 400, 0), image: safeUrl(v?.image) })

/** Positions and sizes can have decimals, for those who move blocks freely. */
const spot = (v: unknown, name: string, min: number, max: number) => { const n = typeof v === 'number' ? Math.round(v * 1000) / 1000 : NaN; return n >= min && n <= max + 0.001 ? Math.min(n, max) : fail(`${name} is not valid.`) }
export function blocks(v: unknown): Block[] {
  return list(v, 'Canvas', 120).map((b: any) => {
    const w = spot(b?.w, 'Width', MIN_SIZE, COLS)
    const props: Record<string, unknown> = {}
    for (const [k, val] of Object.entries(b.props ?? {})) {
      if (k === 'src' || k === 'href' || k === 'url') props[k] = safeUrl(val)
      else if (k === 'font') { if (val) props[k] = font(val) }
      else if (k === 'icon') { if (val) props[k] = icon(val) }
      else if (typeof val === 'string') props[k] = val.slice(0, 5000)
      else if (typeof val === 'number' && Number.isFinite(val)) props[k] = val
      else if (typeof val === 'boolean') props[k] = val
    }
    const s = b.style ?? {}
    const style: Block['style'] = {}
    if (['card', 'none', 'accent', 'ink', 'custom', 'gradient', 'image'].includes(s.fill)) style.fill = s.fill
    for (const k of ['color', 'color2', 'borderColor', 'accent'] as const) if (HEX.test(s[k])) style[k] = s[k]
    if (safeUrl(s.image)) style.image = safeUrl(s.image)
    if (['cover', 'contain', 'tile'].includes(s.fit)) style.fit = s.fit
    if (['none', 'soft', 'strong'].includes(s.shadow)) style.shadow = s.shadow
    if (s.font) style.font = font(s.font)
    for (const [k, min, max] of [['angle', 0, 360], ['dim', 0, 95], ['padding', 0, 120], ['borderWidth', 0, 20], ['rotate', -180, 180], ['titleSize', 10, 80]] as const) if (typeof s[k] === 'number') style[k] = Math.min(max, Math.max(min, s[k]))
    if (HEX.test(s.text) || s.text === 'on-accent') style.text = s.text
    if (typeof s.radius === 'number') style.radius = Math.min(400, Math.max(0, s.radius))
    if (typeof s.opacity === 'number') style.opacity = Math.min(100, Math.max(5, s.opacity))
    const phone = b.phone && { ...(typeof b.phone.order === 'number' ? { order: int(b.phone.order, 'Order', 0, 500) } : {}), ...(b.phone.hide ? { hide: true } : {}) }
    return {
      ...(b.name ? { name: str(b.name, 'Name', 60) } : {}), ...(b.locked ? { locked: true } : {}), ...(b.hidden ? { hidden: true } : {}), ...(phone && Object.keys(phone).length ? { phone } : {}),
      id: str(b.id, 'Block', 40), type: oneOf(b.type, BLOCK_TYPES, 'Block type'),
      x: spot(b.x, 'Position', 0, COLS - w), y: spot(b.y, 'Position', 0, 500), w, h: spot(b.h, 'Height', MIN_SIZE, 200), props, style,
    }
  })
}

const TYPES: FieldType[] = ['text', 'long', 'number', 'date', 'select', 'check', 'link', 'member']
export function fields(v: unknown): CollectionField[] {
  const out = list(v, 'Fields', 30).map((f: any) => {
    const type = oneOf(f?.type, TYPES, 'Field type')
    return {
      id: str(f.id, 'Field', 40), name: str(f.name, 'Field name', 60), type, required: !!f.required,
      ...(type === 'select' ? { options: list(f.options ?? [], 'Options', 30).map((o) => str(o, 'Option', 60)) } : {}),
    }
  })
  if (!out.length) fail('A list needs at least one field.')
  if (new Set(out.map((f) => f.id)).size !== out.length) fail('Two fields share the same id.')
  return out
}

export function record(defs: CollectionField[], data: any) {
  const out: Record<string, unknown> = {}
  for (const f of defs) {
    const v = data?.[f.id]
    if (v === undefined || v === null || v === '' || v === false) { if (f.required) fail(`${f.name} can't be empty.`); continue }
    if (f.type === 'number') { const n = Number(v); if (!Number.isFinite(n)) fail(`${f.name} must be a number.`); out[f.id] = n }
    else if (f.type === 'check') out[f.id] = true
    else if (f.type === 'date') out[f.id] = date(v, f.name)
    else if (f.type === 'member') out[f.id] = int(v, f.name, 1, Number.MAX_SAFE_INTEGER)
    else if (f.type === 'select') out[f.id] = oneOf(v, f.options ?? [], f.name)
    else if (f.type === 'link') out[f.id] = safeUrl(v).startsWith('http') ? safeUrl(v) : fail(`${f.name} must start with https://`)
    else out[f.id] = str(v, f.name, f.type === 'long' ? 5000 : 300)
  }
  return out
}
