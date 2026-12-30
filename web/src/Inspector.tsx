// The panel with everything that can be changed about one block.
import { useContext } from 'react'
import { Plus, Trash2 } from 'lucide-react'
import { COLS, MIN_SIZE, type Block } from '../../shared/types.ts'
import { SPECS, type Control } from './blocks/index.tsx'
import { FormCtx, useData, useWs } from './api.ts'
import { t } from './i18n.ts'
import { FolderSelect } from './blocks/docs.tsx'
import { PersonSelect } from './blocks/team.tsx'
import { readLinks, type QuickLink } from './blocks/widgets.tsx'
import { Button, ColorField, Fold, FontField, IconButton, IconPicker, ImageField, Long, MaybeColor, Segments, Select, Slider, Text, Toggle, zones } from './ui.tsx'

const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))

export function Inspector({ block, patch }: { block: Block; patch: (f: (b: Block) => Block, key?: string) => void }) {
  const spec = SPECS[block.type], s = block.style, data = spec.group !== 'Design'
  const prop = (k: string, v: unknown) => patch((b) => ({ ...b, props: { ...b.props, [k]: v } }), k)
  const style = (v: Partial<Block['style']>) => patch((b) => ({ ...b, style: { ...b.style, ...v } }), Object.keys(v).join())
  return <>
    {spec.controls.map((c) => <Knob key={c.key} c={c} block={block} set={(v) => prop(c.key, v)} />)}
    {['text', 'rich', 'callout'].includes(block.type) && <p className="muted">{t('Use {name}, {company}, {role} or {date} and each person sees their own.')}</p>}
    {data && block.type !== 'stat' && <Toggle label={t('Grow to fit everything')} value={!!block.props.grow} onChange={(v) => prop('grow', v)} />}
    <Fold title={t('Background')} open>
      <Segments label={t('Type')} value={s.fill ?? 'card'} onChange={(fill) => style({ fill: fill as Block['style']['fill'] })} options={[['card', t('Card')], ['none', t('None')], ['accent', t('Accent')], ['ink', t('Dark')], ['custom', t('Color')], ['gradient', t('Fade')], ['image', t('Image')]]} />
      {(s.fill === 'custom' || s.fill === 'gradient') && <ColorField label={t('Background color')} value={s.color ?? '#0D69AC'} onChange={(color) => style({ color })} />}
      {s.fill === 'gradient' && <><ColorField label={t('Second color')} value={s.color2 ?? '#6B327C'} onChange={(color2) => style({ color2 })} /><Slider label={t('Direction')} unit="°" min={0} max={360} value={s.angle ?? 120} onChange={(angle) => style({ angle })} /></>}
      {s.fill === 'image' && <><ImageField label={t('Background image')} value={s.image ?? ''} onChange={(image) => style({ image })} /><Segments label={t('Fit')} value={s.fit ?? 'cover'} onChange={(fit) => style({ fit: fit as 'cover' })} options={[['cover', t('Fill')], ['contain', t('Show whole')], ['tile', t('Repeat')]]} /><Slider label={t('Darken')} unit="%" min={0} max={95} value={s.dim ?? 0} onChange={(dim) => style({ dim })} /></>}
      <Slider label={t('Opacity')} min={5} max={100} unit="%" value={s.opacity ?? 100} onChange={(opacity) => style({ opacity })} />
    </Fold>
    <Fold title={t('Border and shape')}>
      <Slider label={t('Corners')} min={0} max={200} value={s.radius ?? 14} onChange={(radius) => style({ radius })} />
      <Slider label={t('Border')} min={0} max={20} value={s.borderWidth ?? 0} onChange={(borderWidth) => style({ borderWidth })} />
      {!!s.borderWidth && <ColorField label={t('Border color')} value={s.borderColor ?? '#C3CDD5'} onChange={(borderColor) => style({ borderColor })} />}
      <Segments label={t('Shadow')} value={s.shadow ?? ''} onChange={(v) => style({ shadow: (v || undefined) as 'soft' })} options={[['', t('Automatic')], ['none', t('None')], ['soft', t('Soft')], ['strong', t('Strong')]]} />
      <Slider label={t('Inner space')} min={0} max={120} value={s.padding ?? (data ? 20 : 0)} onChange={(padding) => style({ padding })} />
      <Slider label={t('Rotation')} unit="°" min={-180} max={180} value={s.rotate ?? 0} onChange={(rotate) => style({ rotate })} />
    </Fold>
    <Fold title={t('Colors and letters')}>
      <Segments label={t('Text color')} value={s.text ? (s.text === 'on-accent' ? 'on-accent' : 'custom') : 'auto'} onChange={(v) => style({ text: v === 'auto' ? undefined : v === 'custom' ? '#0D69AC' : v })} options={[['auto', t('Automatic')], ['on-accent', t('For accent')], ['custom', t('Color')]]} />
      {s.text && s.text !== 'on-accent' && <ColorField label={t('Text color')} value={s.text} onChange={(text) => style({ text })} />}
      <MaybeColor label={t('Main color of this block')} value={s.accent} fallback="#0D69AC" onChange={(accent) => style({ accent: accent || undefined })} />
      {data && <><FontField inherit label={t('Font')} value={s.font ?? ''} onChange={(font) => style({ font: font || undefined })} /><Slider label={t('Title size')} min={10} max={80} value={s.titleSize ?? 18} onChange={(titleSize) => style({ titleSize })} /></>}
    </Fold>
    <Fold title={t('Exact position')}><div className="four">{([['x', t('Column'), 0, COLS - block.w], ['y', t('Row'), 0, 500], ['w', t('Width'), MIN_SIZE, COLS - block.x], ['h', t('Height'), MIN_SIZE, 200]] as const).map(([k, l, min, max]) => <Text key={k} label={l} type="number" step="any" min={min} max={max} value={block[k]} onChange={(v) => { if (v !== '' && Number.isFinite(+v)) patch((b) => ({ ...b, [k]: clamp(Math.round(+v * 1000) / 1000, min, max) }), k) }} />)}</div></Fold>
  </>
}

function FormSelect({ label, value, set }: { label: string; value: string; set: (v: string) => void }) {
  const forms = useData<{ id: string; name: string }[]>('/forms', []), inside = useContext(FormCtx)
  return inside ? null : <Select label={label} value={value} onChange={set} options={[['', t('Choose a form')], ...(forms.data ?? []).map((f): [string, string] => [f.id, f.name])]} />
}

function LinksEditor({ label, value, set }: { label: string; value: unknown; set: (v: string) => void }) {
  const { ws } = useWs(), list = readLinks(value), put = (x: QuickLink[]) => set(JSON.stringify(x)), change = (i: number, x: Partial<QuickLink>) => put(list.map((l, j) => (j === i ? { ...l, ...x } : l)))
  return <fieldset className="field links-editor"><legend>{label}</legend>{list.map((l, i) => { const page = l.href.startsWith('page:'); return <div key={i}><div className="row"><input aria-label={t('Text')} value={l.text} maxLength={80} placeholder={t('Text')} onChange={(e) => change(i, { text: e.target.value })} /><IconButton label={t('Remove')} onClick={() => put(list.filter((_, j) => j !== i))}><Trash2 size={16} /></IconButton></div>
    <select aria-label={t('Goes to')} value={page ? l.href : ''} onChange={(e) => change(i, { href: e.target.value })}><option value="">{t('A web page')}</option>{ws.pages.map((p) => <option key={p.id} value={'page:' + p.id}>{p.name}</option>)}</select>{!page && <input aria-label={t('Address')} value={l.href} maxLength={400} placeholder="https://" onChange={(e) => change(i, { href: e.target.value })} />}</div> })}
    <Button small disabled={list.length >= 20} onClick={() => put([...list, { text: '', href: '' }])}><Plus size={16} />{t('Add link')}</Button></fieldset>
}

function Knob({ c, block, set }: { c: Control; block: Block; set: (v: unknown) => void }) {
  const { ws } = useWs(), v = block.props[c.key], label = t(c.label)
  switch (c.kind) {
    case 'long': return <Long label={label} value={v ?? ''} onChange={set} rows={3} />
    case 'text': return <Text label={label} value={v ?? ''} onChange={set} placeholder={c.key === 'title' ? t('Automatic') : undefined} />
    case 'font': return <FontField inherit label={label} value={v ?? ''} onChange={set} />
    case 'icon': return <div className="row"><IconPicker value={v || 'Star'} onChange={set} /><span>{label}</span>{v && <IconButton label={t('Remove')} onClick={() => set('')}><Trash2 size={16} /></IconButton>}</div>
    case 'image': return <ImageField label={label} value={v ?? ''} onChange={set} />
    case 'toggle': return <Toggle label={label} value={!!v} onChange={set} />
    case 'slider': return <Slider label={label} min={c.min} max={c.max} value={v ?? c.start ?? c.min} onChange={set} />
    case 'choice': return <Segments label={label} value={String(v ?? c.options[0][0])} onChange={(x) => set(c.number ? +x : x)} options={c.options.map(([k, l]) => [k, t(l)])} />
    case 'form': return <FormSelect label={label} value={v ?? ''} set={set} />
    case 'zone': return <Select label={label} value={v ?? ''} onChange={set} options={[['', t('The one of the company')], ...zones()]} />
    case 'folder': return <FolderSelect label={label} none={t('All of them')} kind={block.props.kind ?? 'doc'} value={v ?? ''} onChange={set} />
    case 'person': return <PersonSelect label={label} value={v ? String(v) : ''} onChange={(x) => set(x ? +x : '')} />
    case 'when': return <Text label={label} type="datetime-local" value={v ? new Date(Number(v) - new Date(Number(v)).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : ''} onChange={(x) => set(x ? +new Date(x) : '')} />
    case 'links': return <LinksEditor label={label} value={v} set={set} />
    case 'collection': return <Select label={label} value={v ?? ''} onChange={set} options={[['', t('Choose a list')], ...ws.collections.map((x): [string, string] => [x.id, x.name])]} />
    case 'link': { const web = !String(v ?? '').startsWith('page:')
      return <><Select label={label} value={web ? '' : v} onChange={set} options={[['', t('A web page')], ...ws.pages.map((p): [string, string] => ['page:' + p.id, p.name])]} />{web && <Text label={t('Address')} value={v ?? ''} placeholder="https://" onChange={set} />}</> }
  }
}
