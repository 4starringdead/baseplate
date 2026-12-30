import { useEffect, useState, type CSSProperties, type ReactNode } from 'react'
import { ArrowDown, ArrowUp, Copy, Trash2 } from 'lucide-react'
import { DEFAULT_NAV_STYLE, type Nav, type NavItem, type NavStyle } from '../../shared/types.ts'
import { SampleCtx, useWs, type Boot } from './api.ts'
import { Canvas, lookStyle } from './Canvas.tsx'
import { t } from './i18n.ts'
import { Icon } from './icons.tsx'
import { Sidebar } from './Sidebar.tsx'
import { Button, Fold, FontField, IconButton, IconPicker, ImageField, MaybeColor, Segments, Select, Slider, Text, Toggle } from './ui.tsx'
import { uid } from './sections.ts'

export function MenuEditor({ boot, header, sample, onDirty }: { boot: Boot; sample?: boolean; onDirty?: (d: boolean) => void; header: (nav: Nav, dirty: boolean, saved: () => void) => ReactNode }) {
  const { ws } = useWs(), [nav, set] = useState(ws.nav), [clean, setClean] = useState(ws.nav), [sel, setSel] = useState<string | null>(null)
  const dirty = nav !== clean
  useEffect(() => { onDirty?.(dirty) }, [dirty])
  const s = nav.style, style = (x: Partial<NavStyle>) => set({ ...nav, style: { ...s, ...x } })
  const items = (x: NavItem[]) => set({ ...nav, items: x })
  const item = nav.items.find((i) => i.id === sel), at = nav.items.findIndex((i) => i.id === sel)
  const change = (x: Partial<NavItem>) => items(nav.items.map((i) => (i.id === sel ? { ...i, ...x } : i)))
  const move = (from: number, to: number) => { if (to < 0 || to >= nav.items.length) return; const n = [...nav.items]; n.splice(to, 0, ...n.splice(from, 1)); items(n) }
  const add = (i: Omit<NavItem, 'id'>) => { const n = { ...i, id: uid() }; items(at >= 0 ? nav.items.toSpliced(at + 1, 0, n) : [...nav.items, n]); setSel(n.id) }
  const outside = ws.pages.filter((p) => !nav.items.some((i) => i.pageId === p.id)), page = ws.pages.find((p) => p.id === item?.pageId)
  const pagesIn = nav.items.filter((i) => i.kind === 'page').length
  const landing = ws.pages.find((p) => p.id === nav.items.find((i) => i.kind === 'page')?.pageId)
  const names: Record<NavItem['kind'], string> = { page: page?.name ?? '', link: t('Link'), heading: t('Heading'), text: t('Text'), image: t('Image'), divider: t('Line'), space: t('Space') }
  const colors = { bg: '#FFFFFF', text: '#1B2A35', activeBg: '#E1E7EC', activeText: '#0D69AC' }
  return <div className="editor menu-editor">
    <header className="editor-bar">{header(nav, dirty, () => setClean(nav))}</header>
    <main className="stage" aria-label={t('Menu')}><div className={`shell pos-${s.position}`} style={{ '--side': `${s.width}px` } as CSSProperties}>
      <Sidebar boot={boot} nav={nav} edit={{ sel, select: setSel, move: (a, b) => move(nav.items.findIndex((i) => i.id === a), nav.items.findIndex((i) => i.id === b)) }} />
      <div className="content" inert style={landing && lookStyle(landing.look)}><SampleCtx.Provider value={!!sample}>{landing && <Canvas blocks={landing.blocks} width={landing.look.width} />}</SampleCtx.Provider></div></div></main>
    <aside className="editor-right" aria-label={t('Menu')}>
      <section><h2 className="small-title">{t('Add to the menu')}</h2><div className="chips">
        {([['heading', t('Heading')], ['link', t('Link')], ['image', t('Image')], ['text', t('Text')], ['divider', t('Line')], ['space', t('Space')]] as const).map(([k, l]) => <button key={k} type="button" onClick={() => add({ kind: k, ...(k === 'heading' || k === 'link' ? { label: l } : {}) })}>{l}</button>)}
        {outside.map((p) => <button key={p.id} type="button" onClick={() => add({ kind: 'page', pageId: p.id })}><Icon name={p.icon} size={15} /> {p.name}</button>)}</div></section>
      {item ? <>
        <div className="row between"><h2>{names[item.kind]}</h2><div className="row"><IconButton label={t('Move up')} disabled={!at} onClick={() => move(at, at - 1)}><ArrowUp size={17} /></IconButton><IconButton label={t('Move down')} disabled={at === nav.items.length - 1} onClick={() => move(at, at + 1)}><ArrowDown size={17} /></IconButton>
          {item.kind !== 'page' && <IconButton label={t('Duplicate')} onClick={() => { const { id, ...x } = item; add(x) }}><Copy size={17} /></IconButton>}
          <IconButton label={t('Take out of the menu')} disabled={item.kind === 'page' && pagesIn < 2} onClick={() => { items(nav.items.filter((i) => i !== item)); setSel(null) }}><Trash2 size={17} /></IconButton></div></div>
        {item.kind === 'page' && <p className="muted">{t('Taking a section out hides it. You can put it back from here.')}</p>}
        {(item.kind === 'page' || item.kind === 'link') && <div className="row"><IconPicker value={item.icon || page?.icon || 'Link'} onChange={(icon) => change({ icon })} /><span>{t('Icon')}</span></div>}
        {!['divider', 'space'].includes(item.kind) && <Text label={item.kind === 'image' ? t('Description for screen readers') : t('Text')} value={item.label ?? ''} placeholder={page?.name} onChange={(label) => change({ label })} />}
        {item.kind === 'link' && <Text label={t('Address')} placeholder="https://" value={item.href ?? ''} onChange={(href) => change({ href })} />}
        {item.kind === 'image' && <ImageField label={t('Image')} value={item.src ?? ''} onChange={(src) => change({ src })} />}
        {(item.kind === 'image' || item.kind === 'space') && <Slider label={t('Height')} min={4} max={400} value={item.size ?? (item.kind === 'image' ? 90 : 20)} onChange={(size) => change({ size })} />}
        {(item.kind === 'heading' || item.kind === 'text') && <Slider label={t('Size')} min={10} max={48} value={item.size ?? 14} onChange={(size) => change({ size })} />}
        {!['image', 'space'].includes(item.kind) && <MaybeColor label={t('Color')} value={item.color} fallback="#1B2A35" onChange={(color) => change({ color })} />}
        <Button onClick={() => setSel(null)}>{t('Back to the whole menu')}</Button>
      </> : sel === 'brand' ? <>
        <h2>{t('Logo and name')}</h2>
        <Select label={t('Shows')} value={s.brand} onChange={(brand) => style({ brand: brand as 'row' })} options={[['row', t('Logo beside the name')], ['stack', t('Logo above the name')], ['logo', t('Only the logo')], ['name', t('Only the name')]]} />
        <Slider label={t('Logo size')} min={20} max={200} value={s.logoSize} onChange={(logoSize) => style({ logoSize })} />
        <p className="muted">{t('Change the logo in Settings, Look.')}</p><Button onClick={() => setSel(null)}>{t('Back to the whole menu')}</Button>
      </> : sel === 'profile' ? <>
        <h2>{t('Account')}</h2>
        <Segments label={t('Shows')} value={s.profile} onChange={(profile) => style({ profile: profile as 'full' })} options={[['full', t('Photo and name')], ['avatar', t('Only the photo')]]} />
        <Toggle label={t('Button to collapse the menu')} value={s.collapse} onChange={(collapse) => style({ collapse })} /><Button onClick={() => setSel(null)}>{t('Back to the whole menu')}</Button>
      </> : <>
        <p className="muted">{t('Click any part of the menu to change it, and drag to reorder.')}</p>
        <Fold title={t('Position and size')} open>
          <Segments label={t('Position')} value={s.position} onChange={(position) => style({ position: position as 'left' })} options={[['left', t('Left')], ['right', t('Right')], ['top', t('Top')]]} />
          {s.position !== 'top' && <Slider label={t('Width')} min={180} max={420} value={s.width} onChange={(width) => style({ width })} />}
          <Toggle label={t('Separated from the edge')} value={s.floating} onChange={(floating) => style({ floating })} />
        </Fold>
        <Fold title={t('Colors and background')} open>
          <MaybeColor label={t('Background color')} value={s.bg} fallback={colors.bg} onChange={(bg) => style({ bg })} /><MaybeColor label={t('Text color')} value={s.text} fallback={colors.text} onChange={(text) => style({ text })} />
          <MaybeColor label={t('Active section background')} value={s.activeBg} fallback={colors.activeBg} onChange={(activeBg) => style({ activeBg })} /><MaybeColor label={t('Active section text')} value={s.activeText} fallback={colors.activeText} onChange={(activeText) => style({ activeText })} />
          <ImageField label={t('Background image')} value={s.image} onChange={(image) => style({ image })} />{s.image && <Slider label={t('Darken')} unit="%" min={0} max={95} value={s.dim} onChange={(dim) => style({ dim })} />}
        </Fold>
        <Fold title={t('Sections in the menu')}>
          <Segments label={t('How the active one is marked')} value={s.active} onChange={(active) => style({ active: active as 'fill' })} options={[['fill', t('Background')], ['line', t('Line')], ['text', t('Only text')]]} />
          <FontField inherit label={t('Font')} value={s.font} onChange={(font) => style({ font })} />
          <Slider label={t('Text size')} min={11} max={24} value={s.fontSize} onChange={(fontSize) => style({ fontSize })} /><Slider label={t('Height')} min={26} max={80} value={s.itemHeight} onChange={(itemHeight) => style({ itemHeight })} />
          <Slider label={t('Space between them')} min={0} max={30} value={s.gap} onChange={(gap) => style({ gap })} /><Slider label={t('Corners')} min={0} max={40} value={s.radius} onChange={(radius) => style({ radius })} />
          <Toggle label={t('Show icons')} value={s.icons} onChange={(icons) => style({ icons })} />{s.icons && <Slider label={t('Icon size')} min={12} max={48} value={s.iconSize} onChange={(iconSize) => style({ iconSize })} />}
        </Fold>
        <Button kind="quiet" onClick={() => style(DEFAULT_NAV_STYLE)}>{t('Back to the original style')}</Button>
      </>}
    </aside>
  </div>
}
