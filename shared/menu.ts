import type { NavItem } from './types.ts'
// A long menu is easier to read in groups. This is how sections are grouped until someone designs the menu.
const GROUPS: { id: string; en: string; es: string; templates: string[] }[] = [
  { id: 'day', en: 'Day to day', es: 'Día a día', templates: ['tasks', 'sessions', 'activity', 'quotas', 'notices'] },
  { id: 'team', en: 'Team', es: 'Equipo', templates: ['staff', 'applications', 'discipline', 'training', 'cases', 'recommendations', 'alliances'] },
  { id: 'info', en: 'Information', es: 'Información', templates: ['docs', 'policies'] },
]
export function groupMenu(pages: { id: string; template: string }[], language: string): NavItem[] {
  const page = (p: { id: string }): NavItem => ({ id: 'p-' + p.id, kind: 'page', pageId: p.id })
  if (pages.length < 8) return pages.map(page)
  // The first section stays at the top, whichever it is, next to the ones that don't belong to any group.
  const [first, ...rest] = pages, of = (t: string) => GROUPS.find((g) => g.templates.includes(t)), loose = rest.filter((p) => !of(p.template))
  return [page(first), ...loose.map(page), ...GROUPS.flatMap((g): NavItem[] => { const own = rest.filter((p) => of(p.template) === g); return own.length ? [{ id: 'g-' + g.id, kind: 'heading', label: language === 'es' ? g.es : g.en }, ...own.map(page)] : [] })]
}
