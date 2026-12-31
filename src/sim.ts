// Planar, low-speed motion of a tow vehicle and one trailer. Metres and radians, x right, y up, angles counter-clockwise.
export type RigId = 'utility' | 'camper' | 'jon' | 'boat' | 'pup' | 'van'
export interface Rig {
  id: RigId; name: string; truck: 'pickup' | 'semi'
  wb: number; front: number; back: number; w: number // tow: wheelbase, overhangs from axles, width
  hitch: number // hitch distance behind the rear axle (negative: fifth wheel ahead of it)
  len: number; nose: number; rear: number; tw: number // trailer: hitch to axle, body start behind hitch, overhang behind axle, width
  maxSteer: number; maxFold: number; speed: number
}
const D = Math.PI / 180
const pickup = { truck: 'pickup' as const, wb: 3.7, front: 0.95, back: 1.1, w: 2, hitch: 1.35, maxSteer: 36 * D, maxFold: 68 * D, speed: 1.7 }
const semi = { truck: 'semi' as const, wb: 5.4, front: 1.2, back: 1, w: 2.5, hitch: -0.3, maxSteer: 42 * D, maxFold: 92 * D, speed: 1.7 }
export const RIGS: Record<RigId, Rig> = {
  utility: { id: 'utility', name: 'Utility trailer', ...pickup, len: 3.4, nose: 1.2, rear: 1.5, tw: 2 },
  camper: { id: 'camper', name: 'Travel trailer', ...pickup, len: 5.6, nose: 1.3, rear: 2.4, tw: 2.5 },
  jon: { id: 'jon', name: 'Jon boat', ...pickup, len: 3, nose: 0.9, rear: 1.3, tw: 1.7 },
  boat: { id: 'boat', name: 'Bay boat', ...pickup, len: 5, nose: 0.9, rear: 1.7, tw: 2.4 },
  pup: { id: 'pup', name: "28' trailer", ...semi, len: 6.6, nose: -0.9, rear: 1.05, tw: 2.55 },
  van: { id: 'van', name: "53' trailer", ...semi, len: 12.2, nose: -0.9, rear: 3.05, tw: 2.55 },
}
/** Slide the tandems forward by `m`: shorter pivot, longer tail. */
export const slid = (r: Rig, m: number): Rig => ({ ...r, len: r.len - m, rear: r.rear + m })
export const rigLen = (r: Rig) => r.wb + r.front + r.hitch + r.len + r.rear
export const boxLen = (r: Rig) => r.len + r.rear - r.nose

export interface Pose { x: number; y: number; h: number; t: number; d: number } // tow rear axle, headings, steer
export type Pt = [number, number]
export interface Box { x: number; y: number; a: number; w: number; l: number } // centre, heading, width across, length along

export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a))
export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
export const fold = (p: Pose) => wrap(p.h - p.t)
export const hitchPt = (r: Rig, p: Pose): Pt => [p.x - r.hitch * Math.cos(p.h), p.y - r.hitch * Math.sin(p.h)]
export function axlePt(r: Rig, p: Pose): Pt {
  const [x, y] = hitchPt(r, p)
  return [x - r.len * Math.cos(p.t), y - r.len * Math.sin(p.t)]
}
function rates(r: Rig, h: number, t: number, d: number, v: number) {
  const hd = (v * Math.tan(d)) / r.wb
  return { hd, td: (v * Math.sin(h - t) - r.hitch * hd * Math.cos(h - t)) / r.len }
}
/** Advance by speed v for dt (midpoint method, so driving out and reversing back agree closely). */
export function move(r: Rig, p: Pose, v: number, dt: number): Pose {
  const a = rates(r, p.h, p.t, p.d, v)
  const h = p.h + (a.hd * dt) / 2, t = p.t + (a.td * dt) / 2
  const b = rates(r, h, t, p.d, v)
  return { x: p.x + v * dt * Math.cos(h), y: p.y + v * dt * Math.sin(h), h: p.h + b.hd * dt, t: p.t + b.td * dt, d: p.d }
}
/** Fold angle past which full lock can no longer open the rig up while reversing. */
export function noReturn(r: Rig): number {
  for (let g = 5 * D; g < r.maxFold; g += D / 2)
    if ((Math.tan(r.maxSteer) / r.wb) * (r.len + r.hitch * Math.cos(g)) < Math.sin(g)) return g
  return r.maxFold
}
export function towBox(r: Rig, p: Pose): Box {
  const l = r.wb + r.front + r.back, c = (r.wb + r.front - r.back) / 2
  return { x: p.x + c * Math.cos(p.h), y: p.y + c * Math.sin(p.h), a: p.h, w: r.w, l }
}
export function trailerBox(r: Rig, p: Pose): Box {
  const [x, y] = axlePt(r, p), c = (r.len - r.nose - r.rear) / 2
  return { x: x + c * Math.cos(p.t), y: y + c * Math.sin(p.t), a: p.t, w: r.tw, l: boxLen(r) }
}
export function corners(b: Box): Pt[] {
  const c = Math.cos(b.a), s = Math.sin(b.a), l = b.l / 2, w = b.w / 2
  return ([[l, w], [l, -w], [-l, -w], [-l, w]] as Pt[]).map(([i, j]) => [b.x + i * c - j * s, b.y + i * s + j * c])
}
export function local(b: Box, [x, y]: Pt): Pt {
  const c = Math.cos(b.a), s = Math.sin(b.a), i = x - b.x, j = y - b.y
  return [i * c + j * s, -i * s + j * c]
}
export function hits(a: Box, b: Box): boolean {
  if (Math.hypot(a.x - b.x, a.y - b.y) > (a.l + a.w + b.l + b.w) / 2) return false
  const A = corners(a), B = corners(b)
  for (const q of [a.a, a.a + Math.PI / 2, b.a, b.a + Math.PI / 2]) {
    const c = Math.cos(q), s = Math.sin(q), f = ([x, y]: Pt) => x * c + y * s
    const p = A.map(f), o = B.map(f)
    if (Math.max(...p) <= Math.min(...o) || Math.max(...o) <= Math.min(...p)) return false
  }
  return true
}
export const inside = (outer: Box, b: Box) =>
  corners(b).every(p => { const [i, j] = local(outer, p); return Math.abs(i) <= outer.l / 2 && Math.abs(j) <= outer.w / 2 })
