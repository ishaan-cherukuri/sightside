// The rules of one attempt. No rendering, so tests can play every job.
import { blocked, plan, rigOf, TANDEM_SLIDE, type Level } from './levels'
import { along, backingSteer, turnWheel } from './plan'
import { clamp, fold, hits, inside, local, move, noReturn, slid, towBox, trailerBox, wrap, type Box, type Pose, type Pt, type Rig } from './sim'

export type Ev = { k: 'bump' | 'cone' | 'line' | 'fold' | 'pull' | 'set' | 'wait' | 'slide' | 'near'; what?: string }
export interface Input { gas: number; wheel: number | null; turn: number } // wheel: absolute -1..1, or turn at a rate -1..1
export type Hint = 'left' | 'right' | 'back' | 'stop'
export const STEP = 1 / 60
export const HAZ: Record<string, [number, number]> = { forklift: [1.2, 2.6], dog: [0.4, 1], cart: [0.9, 1.6] } // width, length
export interface Mover { x: number; y: number; a: number; to: number; rest: number; stuck: boolean }

export class Session {
  rig: Rig
  p: Pose
  v = 0
  time = 0
  touches = 0
  pulls = 0
  looks = 0
  cabOnly = true
  helped = false
  maxFold = 0
  swaps = 0
  done = false
  coneDown: boolean[]
  movers: Mover[]
  frames: Pose[] = []
  tandemFwd = false
  events: Ev[] = []
  private still = 0
  private dir = 0
  private run = 0
  private cool = 0
  private lineOn = false
  private lastTurn = 0
  private refS = -1
  private tick = 0
  constructor(public level: Level, public speed = 1) {
    this.rig = rigOf(level)
    this.p = { ...plan(level).start }
    if (level.tandem) this.setTandem(true)
    this.coneDown = level.cones.map(() => false)
    this.movers = (level.hazards ?? []).map(h => ({ x: h.path[0][0], y: h.path[0][1], a: 0, to: 1, rest: h.wait / 2, stuck: false }))
  }
  private setTandem(fwd: boolean) { this.tandemFwd = fwd; this.rig = fwd ? slid(rigOf(this.level), TANDEM_SLIDE) : rigOf(this.level) }
  /** Axles slide under the box; the box itself stays put. Only when stopped. */
  slideTandems(): boolean {
    if (!this.level.tandem || Math.abs(this.v) > 0.05 || this.done) return false
    this.setTandem(!this.tandemFwd); this.events.push({ k: 'slide' }); return true
  }
  get fold() { return fold(this.p) }
  get stuckFold() { return Math.abs(this.fold) >= noReturn(this.rig) }
  /** 0 to 1 closeness for the finish: position and angle both count. */
  get lined() {
    const b = this.bodyBox(), sp = this.level.spot
    return { in: inside(sp, b), angle: Math.abs(wrap(this.p.t - sp.a)), left: Math.max(0, local(sp, [b.x, b.y])[0]) }
  }
  private bodyBox(): Box {
    const t = trailerBox(this.rig, this.p)
    if (!this.level.whole) return t
    // Box around tractor and trailer, along the spot.
    const sp = this.level.spot, all = [t, towBox(this.rig, this.p)].flatMap(b => {
      const c = Math.cos(b.a), s = Math.sin(b.a)
      return [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([i, j]) => local(sp, [b.x + (i * b.l / 2) * c - (j * b.w / 2) * s, b.y + (i * b.l / 2) * s + (j * b.w / 2) * c]))
    })
    const xs = all.map(q => q[0]), ys = all.map(q => q[1])
    const i = (Math.min(...xs) + Math.max(...xs)) / 2, j = (Math.min(...ys) + Math.max(...ys)) / 2
    return { x: sp.x + i * Math.cos(sp.a) - j * Math.sin(sp.a), y: sp.y + i * Math.sin(sp.a) + j * Math.cos(sp.a), a: sp.a, l: Math.max(...xs) - Math.min(...xs), w: Math.max(...ys) - Math.min(...ys) }
  }
  step(inp: Input) {
    if (this.done) return
    const dt = STEP, r = this.rig, L = this.level
    this.time += dt; this.cool -= dt
    this.moveHazards(dt)
    const want = inp.wheel !== null ? inp.wheel * r.maxSteer : inp.turn ? Math.sign(inp.turn) * r.maxSteer : this.p.d
    const rate = inp.wheel !== null ? 2.4 : Math.abs(inp.turn) * 1.4
    const d = inp.wheel === null && !inp.turn ? this.p.d : turnWheel(this.p.d, want, r.maxSteer, dt * rate)
    const turned = Math.sign(d - this.p.d)
    if (turned && turned !== this.lastTurn && Math.abs(d) > 0.05) { this.swaps++; this.lastTurn = turned }
    this.p = { ...this.p, d }
    const goal = inp.gas * r.speed * this.speed
    this.v += clamp(goal - this.v, -(inp.gas ? 2.2 : 4) * dt, (inp.gas ? 2.2 : 4) * dt)
    if (Math.abs(this.v) < 0.01 && !inp.gas) this.v = 0
    if (this.v) {
      const n = move(r, this.p, this.v, dt), f = Math.abs(fold(n))
      if (f > r.maxFold && f > Math.abs(this.fold)) this.halt({ k: 'fold' })
      else if (blocked(r, n, L)) this.halt({ k: 'bump', what: this.what(n) })
      else if (this.movers.some((m, i) => this.touchMover(n, m, i))) this.halt({ k: 'wait' })
      else {
        this.p = n
        const s = Math.sign(this.v)
        this.run = s === this.dir ? this.run + Math.abs(this.v) * dt : 0
        if (s !== this.dir) { this.counted = false; this.wasBack = this.dir < 0 && this.backed > 1; this.dir = s }
        if (s < 0) this.backed += Math.abs(this.v) * dt
        if (s > 0 && this.wasBack && !this.counted && this.run > 0.4) { this.pulls++; this.counted = true; this.backed = 0; this.events.push({ k: 'pull' }) }
      }
      this.maxFold = Math.max(this.maxFold, Math.abs(this.fold))
      this.marks()
    }
    if (this.tick++ % 3 === 0 && (this.v || this.frames.length === 0 || this.frames[this.frames.length - 1].d !== this.p.d)) this.frames.push(this.p)
    const q = this.lined
    if (q.in && q.angle < ((L.tol ?? 5) * Math.PI) / 180 && !this.v && !inp.gas) this.still += dt
    else this.still = 0
    if (this.still > 0.55) { this.done = true; this.frames.push(this.p); this.events.push({ k: 'set' }) }
  }
  private counted = false
  private wasBack = false
  private backed = 0
  private halt(e: Ev) {
    const hard = Math.abs(this.v) > 0.05
    this.v = 0
    if (this.cool > 0) { this.cool = Math.max(this.cool, 0.25); return }
    this.cool = 0.8
    if (e.k === 'bump') this.bumps++
    if (e.k === 'bump' && hard) this.touches++
    this.events.push(e)
  }
  private what(p: Pose) {
    const a = towBox(this.rig, p), b = trailerBox(this.rig, p)
    return this.level.solids.find(s => hits(a, s) || hits(b, s))?.k
  }
  private marks() {
    const a = towBox(this.rig, this.p), b = trailerBox(this.rig, this.p)
    this.level.cones.forEach(([x, y], i) => {
      if (!this.coneDown[i] && [a, b].some(q => { const [u, w] = local(q, [x, y]); return Math.abs(u) < q.l / 2 + 0.1 && Math.abs(w) < q.w / 2 + 0.1 })) {
        this.coneDown[i] = true; this.touches++; this.events.push({ k: 'cone' })
      }
    })
    const on = this.level.lines.some(([m, n]) => {
      const l: Box = { x: (m[0] + n[0]) / 2, y: (m[1] + n[1]) / 2, a: Math.atan2(n[1] - m[1], n[0] - m[0]), w: 0.02, l: Math.hypot(n[0] - m[0], n[1] - m[1]) }
      return hits(a, l) || hits(b, l)
    })
    // Only the range scores its lines; dock lines are paint.
    if (on && !this.lineOn && this.level.area === 'range') { this.touches++; this.events.push({ k: 'line' }) }
    this.lineOn = on
  }
  private moverBox(m: Mover, i: number, grow = 0): Box {
    const [w, l] = HAZ[this.level.hazards![i].k]
    return { x: m.x, y: m.y, a: m.a, w: w + grow, l: l + grow }
  }
  private touchMover(p: Pose, m: Mover, i: number) {
    const h = this.moverBox(m, i, 0.3)
    return hits(towBox(this.rig, p), h) || hits(trailerBox(this.rig, p), h)
  }
  private moveHazards(dt: number) {
    this.movers.forEach((m, i) => {
      const h = this.level.hazards![i]
      if (m.rest > 0) { m.rest -= dt; return }
      const [tx, ty] = h.path[m.to], dx = tx - m.x, dy = ty - m.y, q = Math.hypot(dx, dy)
      if (q < 0.1) { m.to = (m.to + 1) % h.path.length; m.rest = h.wait; return }
      m.a = Math.atan2(dy, dx)
      const ahead: Mover = { ...m, x: m.x + (dx / q) * 1.6, y: m.y + (dy / q) * 1.6 }
      const stuck = this.touchMover(this.p, ahead, i)
      if (stuck && !m.stuck) this.events.push({ k: 'near', what: h.k })
      m.stuck = stuck
      if (!stuck) { m.x += (dx / q) * h.speed * dt; m.y += (dy / q) * h.speed * dt }
    })
  }
  /** What a spotter would signal. Directions are where the trailer's tail should swing, from the driver's seat. */
  /** Where the front wheels should point, judged a moment ahead so a late reaction still lands. */
  mark(gear: number): number {
    if (gear > 0) return towardOut(this)
    const p = this.v < 0 ? move(this.rig, this.p, this.v, 0.45) : this.p
    return backingSteer(this.rig, p, plan(this.level).ref, Math.max(0, this.refS - 6), this.refS < 0 ? Infinity : 18).d
  }
  /** Past saving in reverse. Stays true until there is room to try again. */
  retry(): boolean {
    const g = this.guide(), len = this.rig.len
    if (this.bumps > this.seen || this.stuckFold || (g.off > 1.2 && g.left < len * 1.5) || (g.left < 0.3 && !this.lined.in && (g.off > 0.4 || Math.abs(this.lined.angle) > 0.15))) { this.again = true; this.seen = this.bumps }
    else if (this.again && Math.abs(this.fold) < 0.2 && g.left > len * 2 + 2 && g.off < 1.5) this.again = false
    return this.again
  }
  private again = false
  private seen = 0
  private bumps = 0
  private wayOut?: Pt[]
  /** The planned way in, reversed: a line to pull forward along. */
  get way(): Pt[] { return (this.wayOut ??= plan(this.level).demo.filter((_, i) => i % 12 === 0).map((p): Pt => [p.x, p.y]).reverse()) }
  hint(): Hint {
    if (this.retry()) return 'stop'
    if (this.lined.in && this.guide().left < 0.8) return 'back'
    const e = this.mark(-1) - this.p.d
    return e > 0.17 ? 'right' : e < -0.17 ? 'left' : 'back'
  }
  guide() {
    const g = backingSteer(this.rig, this.p, plan(this.level).ref, Math.max(0, this.refS - 6), this.refS < 0 ? Infinity : 18)
    this.refS = g.s
    return g
  }
  stamps() {
    return { parked: this.done, clean: this.done && this.touches === 0, smooth: this.done && this.pulls <= this.level.pulls, mirrors: this.done && this.cabOnly && this.looks <= this.level.looks }
  }
  /** One thing worth changing next time. */
  advice(): string {
    const deg = (this.maxFold * 180) / Math.PI
    if (this.touches && this.maxFold > noReturn(this.rig) * 0.95) return 'You kept backing after the rig had folded too far. Next time, pull forward as soon as the gauge nears the mark.'
    if (this.touches) return 'Something got touched. Stop earlier and get out for a look. Looking costs nothing until you run out.'
    if (this.pulls > this.level.pulls) return 'Good, patient work. To use fewer pull-ups, start the bend earlier and make it smaller.'
    if (this.pulls && this.swaps > 14 + this.time / 12) return 'Lots of sawing at the wheel. Turn, wait a second for the trailer to answer, then turn again.'
    if (deg > 55) return 'That was a deep fold. A wider, earlier bend gives you more time to correct.'
    if (!this.cabOnly) return 'Clean. Now try it from the cab with only the mirrors.'
    return 'Nothing to fix. Do it again next week so your hands remember.'
  }
}

/** Steering that drives forward along the way out of the spot. */
function towardOut(s: Session): number {
  const r = s.rig, q = along(s.way, [s.p.x, s.p.y], 5, 0, Infinity), a = wrap(Math.atan2(q.pt[1] - s.p.y, q.pt[0] - s.p.x) - s.p.h)
  return clamp(Math.atan((2 * r.wb * Math.sin(a)) / 5), -r.maxSteer, r.maxSteer)
}
/** Drives a job by itself: follows the planned trailer path and pulls forward along the way out when in trouble. */
export function autoDrive(s: Session, limit = 400, wobble = 0): boolean {
  let fwd = 0, bumps = 0
  if (s.level.whole) {
    // The tractor has to finish straight too, so follow the planned steering by distance.
    const d = plan(s.level).demo
    for (let k = 0; !s.done && s.time < limit; k += Math.abs(s.v) * STEP * 40)
      s.step({ gas: k < d.length - 8 ? -1 : 0, wheel: d[Math.min(d.length - 1, Math.round(k))].d / s.rig.maxSteer, turn: 0 })
    return s.done
  }
  for (let i = 0; i < limit / STEP && !s.done; i++) {
    const g = s.guide(), r = s.rig
    if (s.lined.in && s.lined.angle < 0.06 && g.left < 0.9) { s.step({ gas: 0, wheel: s.p.d / r.maxSteer, turn: 0 }); continue }
    if (s.touches > bumps || s.stuckFold || (g.off > 1.2 && g.left < r.len * 1.5) || g.left < 0.05) { bumps = s.touches; fwd = Math.max(fwd, r.len * 2 + 4) }
    if (fwd > 0) {
      const q = along(s.way, [s.p.x, s.p.y], 5, 0, Infinity)
      s.step({ gas: 1, wheel: towardOut(s) / r.maxSteer, turn: 0 })
      fwd -= Math.abs(s.v) * STEP
      if (q.s > q.end - 0.5) fwd = 0
      continue
    }
    s.step({ gas: -1, wheel: clamp(g.d / r.maxSteer + wobble * Math.sin(i / 40), -1, 1), turn: 0 })
  }
  return s.done
}

const demos = new WeakMap<Level, Pose[] | null>()
/** Frames for "Show me". Jobs that begin in trouble need pull-ups, so those are driven rather than played backwards. */
export function demoFrames(l: Level): Pose[] | null {
  let f = demos.get(l)
  if (f === undefined) {
    if (l.start) { const s = new Session(l); f = autoDrive(s, 240) ? s.frames : null }
    else f = plan(l).demo.filter((_, i, a) => i % 3 === 0 || i === a.length - 1)
    demos.set(l, f)
  }
  return f
}
