// Low-speed motion is reversible: drive forward out of the spot, then play it backwards to get a start position and an honest demo.
import { axlePt, boxLen, clamp, fold, move, noReturn, rigLen, wrap, type Box, type Pose, type Pt, type Rig } from './sim'

export const STEER_RATE = 0.62 // rad/s at the road wheels
const V = 1.5, DT = 1 / 60

export function parked(r: Rig, spot: Box, whole = false): Pose {
  const c = Math.cos(spot.a), s = Math.sin(spot.a)
  const rearToAxle = r.rear + r.len + r.hitch
  const k = -(whole ? rigLen(r) : boxLen(r)) / 2 + rearToAxle
  return { x: spot.x + k * c, y: spot.y + k * s, h: spot.a, t: spot.a, d: 0 }
}

/** Point `ahead` metres past the closest point on the polyline, searching forward from `from`. */
export function along(path: Pt[], p: Pt, ahead: number, from = 0, span = 12): { pt: Pt; s: number; off: number; end: number } {
  let s = 0, best = Infinity, at = from
  const segs = path.slice(1).map((b, i) => { const a = path[i]; return { a, b, l: Math.hypot(b[0] - a[0], b[1] - a[1]) || 1e-9 } })
  for (const { a, b, l } of segs) {
    if (s + l >= from && s <= from + span) {
      const lo = clamp((from - s) / l, 0, 1)
      const k = clamp(((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (l * l), lo, 1)
      const q = Math.hypot(a[0] + k * (b[0] - a[0]) - p[0], a[1] + k * (b[1] - a[1]) - p[1])
      if (q < best - 1e-9) { best = q; at = s + k * l }
    }
    s += l
  }
  let g = at + ahead
  for (const { a, b, l } of segs) {
    if (g <= l) return { pt: [a[0] + (g / l) * (b[0] - a[0]), a[1] + (g / l) * (b[1] - a[1])], s: at, off: best, end: s }
    g -= l
  }
  const { a, b, l } = segs[segs.length - 1]
  return { pt: [b[0] + (g / l) * (b[0] - a[0]), b[1] + (g / l) * (b[1] - a[1])], s: at, off: best, end: s }
}

export function turnWheel(d: number, want: number, max: number, dt: number) {
  const w = clamp(want, -max, max)
  return d + clamp(w - d, -STEER_RATE * dt, STEER_RATE * dt)
}

/** Drive forward from the parked pose along `out` (tow rear-axle path). Returns the backing demo: start pose first, parked pose last. */
export function planDemo(r: Rig, from: Pose, out: Pt[]): Pose[] {
  const path: Pt[] = [[from.x, from.y], ...out], frames = [from], look = r.wb * 0.95
  let p = from, s = 0
  for (let i = 0; i < 12000; i++) {
    const g = along(path, [p.x, p.y], look, s)
    s = g.s
    if (s >= g.end - 0.05) break
    const a = wrap(Math.atan2(g.pt[1] - p.y, g.pt[0] - p.x) - p.h)
    p = move(r, { ...p, d: turnWheel(p.d, Math.atan((2 * r.wb * Math.sin(a)) / look), r.maxSteer, DT) }, V, DT)
    frames.push(p)
  }
  return frames.reverse()
}

/** Steering that brings the trailer onto `path` while reversing. Used by the spotter and by the test driver. */
export function backingSteer(r: Rig, p: Pose, path: Pt[], from = 0, span = 12) {
  const ax = axlePt(r, p), off = along(path, ax, 0, from, span).off
  const look = Math.max(2.2, r.len * 0.55, off * 1.7)
  const g = along(path, ax, look, from, span)
  const a = wrap(Math.atan2(g.pt[1] - ax[1], g.pt[0] - ax[0]) - (p.t + Math.PI))
  const cap = Math.min(noReturn(r) * 0.8, 0.95)
  const want = clamp(-Math.asin(clamp(((2 * Math.sin(a)) / look) * r.len, -1, 1)), -cap, cap)
  const f = fold(p)
  const k = (Math.sin(f) / r.len + 0.9 * (f - want) * (4 / r.len)) * (r.wb / (1 + (r.hitch * Math.cos(f)) / r.len))
  return { d: clamp(Math.atan(k), -r.maxSteer, r.maxSteer), s: g.s, off: g.off, left: g.end - g.s }
}
