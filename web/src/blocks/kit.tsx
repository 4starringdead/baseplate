import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Link } from 'wouter'
import type { Block, Person } from '../../../shared/types.ts'
import { useWs } from '../api.ts'
import { Avatar, Empty, Skeleton } from '../ui.tsx'

export type BlockProps = { block: Block }
/** Title bar shared by every block that shows data. The title can be changed or hidden on the canvas. */
export function Panel({ block, title, action, children }: { block: Block; title: string; action?: ReactNode; children: ReactNode }) {
  const shown = block.props.noTitle ? '' : block.props.title || title
  // Whatever does not fit can be scrolled with the keyboard too.
  const body = useRef<HTMLDivElement>(null), [scrolls, setScrolls] = useState(false)
  useEffect(() => {
    const el = body.current!, look = () => setScrolls(el.scrollHeight > el.clientHeight + 2), watch = new ResizeObserver(look)
    watch.observe(el); for (const c of el.children) watch.observe(c)
    return () => watch.disconnect()
  }, [children])
  return (
    <div className="panel">
      {(shown || action) && <header className="panel-head">{shown && <h2>{shown}</h2>}{action && <div className="row">{action}</div>}</header>}
      <div className="panel-body" ref={body} {...(scrolls && { tabIndex: 0, role: 'group', 'aria-label': String(shown || title) })}>{children}</div>
    </div>
  )
}
export function Load<T>({ from, children }: { from: { data?: T; error?: string }; children: (d: T) => ReactNode }) {
  if (from.data !== undefined) return <>{children(from.data)}</>
  return from.error ? <Empty>{from.error}</Empty> : <Skeleton />
}
type WhoProps = { p: Person; sub?: ReactNode; size?: number; live?: boolean }
const inside = ({ p, sub, size, live }: WhoProps) => <>{live ? <span className="live"><Avatar p={p} size={size} /></span> : <Avatar p={p} size={size} />}<span><b>{p.displayName}</b><small>{sub ?? '@' + p.username}</small></span></>
export const Who = (x: WhoProps) => <span className="who">{inside(x)}</span>
/** Opens the page of that person, for those who can see it. */
export function WhoLink(x: WhoProps) {
  const { ws, can } = useWs()
  return can('staff.view') || x.p.id === ws.me.id ? <Link className="who" href={`/c/${ws.id}/people/${x.p.id}`}>{inside(x)}</Link> : <Who {...x} />
}
