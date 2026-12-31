/** Offset of a time zone at a given instant, in ms. */
function offset(tz: string, at: number) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric',
  }).formatToParts(at).map((x) => [x.type, Number(x.value)]))
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(at / 1000) * 1000
}

/** Instant when a local calendar day starts. `d` may overflow: day 0 is the last day of the previous month. */
export function localMidnight(tz: string, y: number, m: number, d: number) {
  const wall = Date.UTC(y, m, d)
  const guess = wall - offset(tz, wall)
  return wall - offset(tz, guess)
}

/** Instant of a clock time on a local day. When clocks jump forward over it, the hour after. */
export function localTime(tz: string, y: number, m: number, d: number, h: number, min: number) {
  const wall = Date.UTC(y, m, d, h, min), guess = wall - offset(tz, wall)
  return wall - offset(tz, guess)
}

export function localDay(tz: string, at = Date.now()) {
  const d = new Date(at + offset(tz, at))
  return { y: d.getUTCFullYear(), m: d.getUTCMonth(), d: d.getUTCDate(), weekday: (d.getUTCDay() + 6) % 7, iso: d.toISOString().slice(0, 10) }
}

/** Start and end of the current week (Monday first) or month, shifted by `shift` periods. */
export function period(tz: string, kind: 'week' | 'month', at = Date.now(), shift = 0): [number, number] {
  const { y, m, d, weekday } = localDay(tz, at)
  if (kind === 'month') return [localMidnight(tz, y, m + shift, 1), localMidnight(tz, y, m + shift + 1, 1)]
  const monday = d - weekday + shift * 7
  return [localMidnight(tz, y, m, monday), localMidnight(tz, y, m, monday + 7)]
}

export function validTimezone(tz: string) {
  try { new Intl.DateTimeFormat('en', { timeZone: tz }); return true } catch { return false }
}
