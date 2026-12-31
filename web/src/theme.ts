import { FONTS, type Font, type Palette, type Theme } from '../../shared/types.ts'

const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
const hex = (c: number[]) => '#' + c.map((x) => Math.round(x).toString(16).padStart(2, '0')).join('')
const lum = (h: string) => { const [r, g, b] = rgb(h).map((v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }); return 0.2126 * r + 0.7152 * g + 0.0722 * b }
export const contrast = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }
export const onColor = (bg: string) => (contrast(bg, '#FFFFFF') >= 4 ? '#FFFFFF' : contrast(bg, '#1B2A35') > contrast(bg, '#FFFFFF') ? '#1B2A35' : '#FFFFFF')

/** Moves a color towards black or white until text in that color can be read on `bg`. */
export function readable(c: string, bg: string) {
  const to = lum(bg) > 0.4 ? 0 : 255
  let out = c
  for (let i = 1; i <= 20 && contrast(out, bg) < 5.5; i++) out = hex(rgb(c).map((v) => v + ((to - v) * i) / 20))
  return out
}

export const darkQuery = matchMedia('(prefers-color-scheme: dark)')
/** Light or dark, chosen by each person for themselves in this browser. Empty follows the company. */
export const ownMode = (): '' | 'light' | 'dark' => { try { const m = localStorage.mode; return m === 'light' || m === 'dark' ? m : '' } catch { return '' } }
export const saveMode = (m: string) => { try { if (m) localStorage.mode = m; else delete localStorage.mode } catch { /* private mode */ } }
export const isDark = (t: Theme) => { const mode = ownMode() || t.mode; return mode === 'dark' || (mode === 'auto' && darkQuery.matches) }

/** Colors used when a company doesn't choose its own. */
export const BASE: Record<'light' | 'dark', Required<Palette>> = {
  light: { bg: '#F4F6F8', surface: '#FFFFFF', text: '#1B2A35', muted: '#566773', line: '#E3E8EC', button: '', buttonText: '' },
  dark: { bg: '#111A21', surface: '#1B2630', text: '#E9EFF3', muted: '#9FB0BC', line: '#2A3843', button: '', buttonText: '' },
}
export const fontCss = (key: string) => (key.startsWith('custom:') ? `'bp-${key.slice(7)}', sans-serif` : FONTS[key]?.css ?? 'sans-serif')
export const SHADOWS = { none: 'none', soft: '0 4px 18px rgb(15 25 33 / .1)', strong: '0 12px 34px rgb(15 25 33 / .24)' }
/** A picture behind something, darkened if asked. */
export const picture = (src: string, dim = 0, fit = 'cover') =>
  ({ backgroundImage: `linear-gradient(rgb(0 0 0 / ${dim / 100}), rgb(0 0 0 / ${dim / 100})), url(${JSON.stringify(src)})`, backgroundSize: fit === 'tile' ? 'auto' : fit, backgroundPosition: 'center', backgroundRepeat: fit === 'tile' ? 'repeat' : 'no-repeat' })

function tag(id: string, css: string) {
  let el = document.getElementById(id)
  if (!el) { el = document.createElement('style'); el.id = id; document.head.append(el) }
  if (el.textContent !== css) el.textContent = css
}
export function loadFonts(fonts: Font[]) {
  tag('custom-fonts', fonts.map((f) => `@font-face{font-family:'bp-${f.id}';src:url('${f.url}');font-weight:100 900;font-display:swap}`).join('\n'))
}

export function applyTheme(t: Theme) {
  const dark = isDark(t), own = t[dark ? 'dark' : 'light'], p = { ...BASE[dark ? 'dark' : 'light'], ...own }
  const root = document.documentElement
  root.dataset.mode = lum(p.surface) < 0.3 ? 'dark' : 'light'
  root.dataset.sidebar = t.sidebar
  const button = p.button || t.accent
  const vars: Record<string, string> = {
    '--accent': t.accent, '--on-accent': onColor(t.accent), '--shade': onColor(t.accent) === '#FFFFFF' ? 'rgb(0 0 0 / .34)' : 'rgb(255 255 255 / .38)', '--accent-ink': readable(t.accent, p.surface), '--button': button, '--on-button': p.buttonText || onColor(button),
    '--bg': p.bg, '--surface': p.surface, '--ink': p.text, '--text': p.text, '--muted': p.muted, '--line': p.line,
    '--r': `${t.radius}px`, '--rb': `${t.buttonRadius}px`, '--heading': fontCss(t.headingFont), '--body': fontCss(t.bodyFont), '--hw': String(t.headingWeight), '--fs': `${t.fontSize}px`,
    '--gap': `${t.gap}px`, '--page': `${t.width}px`, '--card-shadow': SHADOWS[t.shadow], '--card-border': t.cardBorder ? '1px' : '0px',
  }
  if (Object.keys(own).length) Object.assign(vars, { '--soft': `color-mix(in srgb, ${p.text} 10%, ${p.surface})`, '--line-strong': `color-mix(in srgb, ${p.text} 26%, ${p.surface})` })
  else for (const k of ['--soft', '--line-strong']) root.style.removeProperty(k)
  for (const [k, v] of Object.entries(vars)) root.style.setProperty(k, v)
  document.body.removeAttribute('style')
  if (t.bgImage) Object.assign(document.body.style, picture(t.bgImage, t.bgDim, t.bgFit), { backgroundAttachment: 'fixed' })
  tag('custom-css', t.css)
}

/** The classic Roblox brick colors. */
export const BRICKS: [string, string][] = [
  ['Bright blue', '#0D69AC'], ['Navy', '#123A63'], ['Teal', '#12857F'], ['Dark green', '#287F47'], ['Bright yellow', '#F5CD30'],
  ['Neon orange', '#D5733D'], ['Bright red', '#C4281C'], ['Hot pink', '#D6437F'], ['Bright violet', '#6B327C'], ['Black', '#1B2A35'],
]
