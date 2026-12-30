export type Op<T> = { kind: 'same' | 'out' | 'in'; items: T[] }
/** What was taken out and what was added between two lists, in order. */
export function diff<T>(a: T[], b: T[]): Op<T>[] {
  const out: Op<T>[] = [], put = (kind: Op<T>['kind'], x: T) => { const last = out.at(-1); if (last?.kind === kind) last.items.push(x); else out.push({ kind, items: [x] }) }
  let s = 0, ea = a.length, eb = b.length
  while (s < ea && s < eb && a[s] === b[s]) s++
  while (ea > s && eb > s && a[ea - 1] === b[eb - 1]) { ea--; eb-- }
  for (let i = 0; i < s; i++) put('same', a[i])
  const n = ea - s, m = eb - s
  // Two very long texts with nothing in common are shown whole instead of making the browser wait.
  if (n * m > 4_000_000) { for (let i = s; i < ea; i++) put('out', a[i]); for (let j = s; j < eb; j++) put('in', b[j]) } else {
    const w = m + 1, t = new Uint32Array((n + 1) * w)
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) t[i * w + j] = a[s + i] === b[s + j] ? t[(i + 1) * w + j + 1] + 1 : Math.max(t[(i + 1) * w + j], t[i * w + j + 1])
    let i = 0, j = 0
    while (i < n || j < m) if (i < n && j < m && a[s + i] === b[s + j]) { put('same', a[s + i]); i++; j++ } else if (i < n && (j >= m || t[(i + 1) * w + j] >= t[i * w + j + 1])) put('out', a[s + i++]); else put('in', b[s + j++])
  }
  for (let i = ea; i < a.length; i++) put('same', a[i])
  return out
}
export type Line = { kind: 'same' | 'out' | 'in' | 'edit' | 'gap'; parts: [Op<string>['kind'], string][]; n: number }
/** A text compared line by line, and inside a changed line word by word. Long parts that did not change are folded. */
export function compare(before: string, after: string, around = 2): Line[] {
  const ops = diff(before.split('\n'), after.split('\n')), out: Line[] = [], line = (kind: Line['kind'], text: string): Line => ({ kind, parts: [[kind === 'edit' || kind === 'gap' ? 'same' : kind, text]], n: 0 })
  for (let i = 0; i < ops.length; i++) {
    const op = ops[i], next = ops[i + 1]
    if (op.kind === 'same') {
      const top = i ? around : 0, end = i < ops.length - 1 ? around : 0, hidden = op.items.length - top - end
      if (hidden < 2) op.items.forEach((x) => out.push(line('same', x)))
      else { op.items.slice(0, top).forEach((x) => out.push(line('same', x))); out.push({ kind: 'gap', parts: [], n: hidden }); if (end) op.items.slice(-end).forEach((x) => out.push(line('same', x))) }
    } else if (op.kind === 'out' && next?.kind === 'in') {
      const n = Math.max(op.items.length, next.items.length)
      for (let k = 0; k < n; k++) {
        const x = op.items[k], y = next.items[k]
        if (x === undefined || y === undefined) { out.push(line(x === undefined ? 'in' : 'out', x ?? y)); continue }
        const words = diff(x.match(/\s+|[^\s]+/g) ?? [], y.match(/\s+|[^\s]+/g) ?? []), kept = words.filter((w) => w.kind === 'same').reduce((l, w) => l + w.items.join('').trim().length, 0)
        if (kept * 3 < Math.max(x.length, y.length)) out.push(line('out', x), line('in', y))
        else out.push({ kind: 'edit', parts: words.map((w) => [w.kind, w.items.join('')]), n: 0 })
      }
      i++
    } else op.items.forEach((x) => out.push(line(op.kind, x)))
  }
  return out
}
