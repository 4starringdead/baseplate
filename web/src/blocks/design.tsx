import { useContext, type ReactNode } from 'react'
import { ImageIcon, Play } from 'lucide-react'
import { Link } from 'wouter'
import type { BlockProps } from './kit.tsx'
import { FormCtx, useWs } from '../api.ts'
import { longDate, t } from '../i18n.ts'
import { Icon } from '../icons.tsx'
import { fontCss } from '../theme.ts'

export function useFill() {
  const { ws } = useWs(), form = useContext(FormCtx)?.name
  return (s: string) => s.replace(/\{(name|username|company|role|date|form)\}/g, (_, k: string) =>
    ({ name: ws.me.displayName, username: ws.me.username, company: ws.name, form: form ?? '', role: ws.me.roleName || t('Owner'), date: longDate(Date.now()) })[k] ?? '')
}

const phoneSize = (n: number) => `clamp(${Math.min(n, 15)}px, ${(n / 11).toFixed(2)}cqi + 0.5rem, ${n}px)`
export function TextBlock({ block: { props: p, style } }: BlockProps) {
  const fill = useFill(), Tag = p.heading ? 'h1' : 'p'
  const font = p.font || style.font
  return <Tag className="text-block" style={{
    fontSize: phoneSize(p.size ?? 16), fontWeight: p.weight ?? 400, textAlign: p.align ?? 'left', fontFamily: font ? fontCss(font) : p.heading ? 'var(--heading)' : undefined, fontStyle: p.italic ? 'italic' : undefined,
    textDecoration: p.underline ? 'underline' : undefined, textTransform: p.upper ? 'uppercase' : undefined, letterSpacing: p.spacing !== undefined ? `${p.spacing / 100}em` : undefined, lineHeight: p.line ? p.line / 100 : undefined,
    alignContent: p.valign ?? undefined, textShadow: p.glow ? '0 2px 10px rgb(0 0 0 / .55)' : undefined }}>{fill(p.text ?? '')}</Tag>
}
export function Goes({ href, className, children }: { href?: string; className?: string; children: ReactNode }) {
  const { ws } = useWs()
  const page = href?.startsWith('page:') && ws.pages.find((x) => x.id === href.slice(5))
  if (page) return <Link className={className} href={`/c/${ws.id}/${page.slug}`}>{children}</Link>
  return href?.startsWith('http') ? <a className={className} href={href} target="_blank" rel="noopener noreferrer">{children}</a> : <span className={className}>{children}</span>
}
export function ImageBlock({ block: { props: p } }: BlockProps) {
  if (!p.src) return <div className="image-block none"><ImageIcon size={28} /><span>{t('Choose an image')}</span></div>
  const filter = { gray: 'grayscale(1)', soft: 'saturate(.6) contrast(.92)', dark: 'brightness(.6)', blur: 'blur(6px)' }[p.filter as string]
  return <Goes href={p.href} className="image-link"><img className="image-block" src={p.src} alt={p.alt ?? ''} draggable={false} style={{ objectFit: p.fit ?? 'cover', objectPosition: `${p.px ?? 50}% ${p.py ?? 50}%`, scale: p.zoom ? String(p.zoom / 100) : undefined, filter }} /></Goes>
}
export const ShapeBlock = ({ block: { props: p } }: BlockProps) => <div className={`shape-block ${p.pattern ?? 'plain'}`} />
export function ButtonBlock({ block: { props: p } }: BlockProps) {
  return <Goes href={p.href} className="button-block">{p.icon && <Icon name={p.icon} size={(p.size ?? 16) + 4} />}<span style={{ fontSize: p.size, fontFamily: p.font ? fontCss(p.font) : undefined }}>{p.text || t('Button')}</span></Goes>
}
export function IconBlock({ block: { props: p } }: BlockProps) {
  return <Goes href={p.href} className="icon-block"><Icon name={p.icon ?? 'Star'} size={p.size ?? 48} /></Goes>
}
export function VideoBlock({ block: { props: p } }: BlockProps) {
  const id = String(p.url ?? '').match(/(?:youtu\.be\/|[?&]v=|\/(?:embed|shorts|live)\/)([\w-]{11})/)?.[1]
  return id ? <iframe className="image-block" src={`https://www.youtube-nocookie.com/embed/${id}`} title={p.alt || t('Video')} referrerPolicy="strict-origin-when-cross-origin" allow="fullscreen; encrypted-media; picture-in-picture" allowFullScreen loading="lazy" /> : <div className="image-block none"><Play size={28} /><span>{t('Paste a YouTube link')}</span></div>
}
