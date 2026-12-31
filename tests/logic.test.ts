import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { period } from '../server/time.ts'
import { TEMPLATES } from '../shared/templates.ts'
import { squeeze } from '../web/src/fit.ts'
import { PERMS } from '../shared/types.ts'

const iso = (r: number[]) => r.map((x) => new Date(x).toISOString())
test('weeks start on Monday in the company time zone, also when clocks change', () => {
  // Madrid leaves summer time on Sunday 25 October 2026, so that week is one hour longer.
  assert.deepEqual(iso(period('Europe/Madrid', 'week', Date.UTC(2026, 9, 25, 12))), ['2026-10-18T22:00:00.000Z', '2026-10-25T23:00:00.000Z'])
  assert.deepEqual(iso(period('America/New_York', 'month', Date.UTC(2026, 0, 1, 2))), ['2025-12-01T05:00:00.000Z', '2026-01-01T05:00:00.000Z'])
})
test('starter layouts fit the canvas', () => {
  for (const t of TEMPLATES) for (const l of t.layouts) for (const b of l.blocks) assert.ok(b.x >= 0 && b.x + b.w <= 24 && b.h > 0, `${t.id} ${l.name}`)
})
test('templates and permissions are translated', () => {
  const es = JSON.parse(readFileSync('web/src/es.json', 'utf8'))
  const words = [...PERMS.flatMap((p) => [p.label, p.group]), ...TEMPLATES.flatMap((t) => [t.name, t.description, ...t.layouts.flatMap((l) => [l.name, ...l.blocks.map((b) => b.props.text).filter(Boolean)])])]
  assert.deepEqual([...new Set(words)].filter((x) => !es[x]), [])
})
test('empty space goes away and blocks that shared an edge still do', () => {
  const h = (rows: number[], from: number, to: number) => Math.round(rows.slice(from, to).reduce((a, b) => a + b, 0))
  let r = squeeze([{ from: 0, to: 10, spare: 100 }, { from: 10, to: 14, spare: 0 }], 26); assert.equal(h(r, 0, 10), 160); assert.equal(h(r, 10, 14), 104)
  // A tall one beside two: it can only give up what they can too.
  r = squeeze([{ from: 0, to: 20, spare: 200 }, { from: 0, to: 10, spare: 0 }, { from: 10, to: 20, spare: 80 }], 26); assert.equal(h(r, 0, 10), 260); assert.equal(h(r, 10, 20), 180)
  assert.deepEqual(squeeze([{ from: 0, to: 3, spare: -50 }], 26), [26, 26, 26])
})
