import { describe, expect, test } from 'vitest'
import { AREAS, decodeOwn, encodeOwn, LEVELS, OWN_DEFAULT, ownLevel, ownTight, plan, rigOf, TANDEM_SLIDE, type Own } from '../src/levels'
import { autoDrive, demoFrames, Session, STEP } from '../src/session'
import { fold, local, move, noReturn, RIGS, slid, towBox, trailerBox, type Pose } from '../src/sim'

const run = (s: Session, sec: number, gas: number, wheel = 0) => { for (let i = 0; i < sec / STEP; i++) s.step({ gas, wheel, turn: 0 }) }

describe('motion', () => {
  const at: Pose = { x: 0, y: 0, h: 0, t: 0, d: 0 }
  test('wheel left in reverse sends the tail to the driver\'s right', () => {
    let p = { ...at, d: 0.2 }
    for (let i = 0; i < 180; i++) p = move(RIGS.utility, p, -1.5, STEP)
    expect(trailerBox(RIGS.utility, p).y).toBeLessThan(-0.05) // facing +x, right is -y
  })
  test('a short trailer folds faster than a long one', () => {
    const f = (r: 'jon' | 'van') => { let p = { ...at, d: 0.2 }; for (let i = 0; i < 120; i++) p = move(RIGS[r], p, -1.5, STEP); return Math.abs(fold(p)) }
    expect(f('jon')).toBeGreaterThan(f('van'))
  })
  test('going forward straightens the rig', () => {
    let p = { ...at, t: 0.8 }
    for (let i = 0; i < 1200; i++) p = move(RIGS.camper, p, 1.5, STEP)
    expect(Math.abs(fold(p))).toBeLessThan(0.02)
  })
  test('past the mark, full counter-steer cannot open the fold; before it, it can', () => {
    const r = RIGS.utility, m = noReturn(r)
    expect(m).toBeLessThan(r.maxFold)
    for (const [g, opens] of [[m - 0.08, true], [m + 0.08, false]] as const) {
      const p = move(r, { ...at, h: g, d: r.maxSteer }, -1, STEP)
      expect(fold(p) < g).toBe(opens)
    }
  })
  test('sliding the tandems keeps the box in place', () => {
    const r = RIGS.van, a = trailerBox(r, at), b = trailerBox(slid(r, 3), at)
    expect(b.x).toBeCloseTo(a.x); expect(b.l).toBeCloseTo(a.l)
  })
})

describe('jobs', () => {
  for (const l of LEVELS) test(`${l.id} can be done clean, and its demo touches nothing`, () => {
    const p = plan(l), r = l.tandem ? slid(rigOf(l), TANDEM_SLIDE) : rigOf(l)
    expect(p.clean).toBe(true)
    for (const q of p.demo) for (const b of [towBox(r, q), trailerBox(r, q)]) for (const c of l.cones) {
      const [u, w] = local(b, c)
      expect(Math.abs(u) > b.l / 2 + 0.1 || Math.abs(w) > b.w / 2 + 0.1).toBe(true)
    }
    const s = new Session(l)
    expect(autoDrive(s)).toBe(true)
    expect(s.touches).toBe(0)
    expect(s.pulls).toBeLessThanOrEqual(l.pulls)
    expect(s.stamps()).toEqual({ parked: true, clean: true, smooth: true, mirrors: true })
    expect(demoFrames(l)!.length).toBeGreaterThan(50)
  })
  test('ids are unique and every place has jobs', () => {
    expect(new Set(LEVELS.map(l => l.id)).size).toBe(LEVELS.length)
    for (const a of AREAS) expect(LEVELS.filter(l => l.area === a.id).length).toBeGreaterThanOrEqual(5)
  })
})

describe('rules', () => {
  const get = (id: string) => LEVELS.find(l => l.id === id)!
  test('a job that starts too folded needs a pull forward', () => {
    const s = new Session(get('folded'))
    expect(s.stuckFold).toBe(true)
    run(s, 8, -1, 1)
    expect(s.done).toBe(false)
  })
  test('hitting something solid stops the rig and counts once', () => {
    const l = get('straight-back')
    const s = new Session({ ...l, solids: [{ k: 'wall', x: 0, y: 2, a: 0, w: 0.4, l: 9 }] })
    run(s, 30, -1, 0)
    expect(s.v).toBe(0); expect(s.touches).toBe(1)
    const x = s.p.x; run(s, 3, 1); expect(s.p.x).not.toBe(x); expect(s.touches).toBe(1)
  })
  test('a pull-up is reversing and then going forward, not the first move', () => {
    const s = new Session(get('straight-back'))
    run(s, 2, 1); expect(s.pulls).toBe(0)
    run(s, 4, -1); run(s, 2, 1); expect(s.pulls).toBe(1)
    run(s, 2, 1); expect(s.pulls).toBe(1)
  })
  test('something moving never drives into a stopped rig', () => {
    const s = new Session(get('forklift-shift'))
    for (let i = 0; i < 6 / STEP; i++) s.step({ gas: -1, wheel: 0, turn: 0 })
    run(s, 60, 0)
    expect(s.touches).toBe(0)
  })
  test('tandems only slide when stopped, and only where the job allows', () => {
    const s = new Session(get('slide-them'))
    run(s, 2, -1); expect(s.slideTandems()).toBe(false)
    run(s, 3, 0); expect(s.slideTandems()).toBe(true)
    expect(new Session(get('door-14')).slideTandems()).toBe(false)
  })
})

describe('your own spot', () => {
  test('survives a round trip through a link', () => {
    const o: Own = { ...OWN_DEFAULT, rig: 'camper', angle: 60, w: 3.45, road: 7.2, side: 'blind', sides: 'wall', across: false, name: "Mom's. drive & gate" }
    expect(decodeOwn(encodeOwn(o))).toEqual(o)
  })
  test('rejects junk and clamps wild numbers', () => {
    for (const j of ['', 'abc', '9.90.300.800.0.1.1.x', '1.2.3']) expect(decodeOwn(j)).toBeNull()
    const o = decodeOwn('0.900.99999.1.0.1.1.%E0%A4%A')!
    expect([o.angle, o.w, o.road]).toEqual([90, 6, 4])
  })
  test('every combination gives a start that touches nothing', { timeout: 120000 }, () => {
    let clean = 0, all = 0
    for (const rig of Object.keys(RIGS) as Own['rig'][]) for (const angle of [90, 60, 45]) for (const side of ['sight', 'blind'] as const) for (const sides of ['open', 'car', 'wall', 'tree'] as const) for (const k of [0, 1]) {
      const l = ownLevel({ rig, angle, side, sides, across: true, w: RIGS[rig].tw + (k ? 1.4 : 0.7), road: (k ? 11 : 7) * (RIGS[rig].truck === 'semi' ? 2.2 : 1), name: 'x' })
      const s = new Session(l); all++
      if (!ownTight(l)) clean++
      s.step({ gas: 1, wheel: 0, turn: 0 }); s.step({ gas: 1, wheel: 0, turn: 0 })
      expect(s.touches, JSON.stringify([rig, angle, side, sides, k])).toBe(0)
      expect(s.v, JSON.stringify([rig, angle, side, sides, k])).toBeGreaterThan(0)
    }
    console.log(`own spots with a clean one-shot path: ${clean}/${all}`)
    expect(clean / all).toBeGreaterThan(0.4)
  })
  test('the default spot is clean', () => expect(ownTight(ownLevel(OWN_DEFAULT))).toBe(false))
})

describe('a beginner who only follows the wheel mark, half a second late, with keys', () => {
  for (const id of ['straight-back', 'over-one', 'the-corner', 'folded', 'site-4', 'empty-ramp', 'range-straight', 'range-alley', 'door-3', 'door-14', 'forklift-shift', 'last-load'])
    test(`parks ${id}`, () => {
      const s = new Session(LEVELS.find(l => l.id === id)!, 0.65), q: [boolean, number][] = []
      for (let i = 0; i < 100 * 60 && !s.done; i++) {
        if (i % 6 === 0) { const f = s.retry(); q.push([f, s.mark(f ? 1 : -1)]) }
        const [f, m] = q[Math.max(0, q.length - 6)], e = m - s.p.d
        s.step({ gas: !f && s.lined.in && s.lined.angle < 0.08 ? 0 : f ? 1 : -1, wheel: null, turn: e > 0.07 ? 1 : e < -0.07 ? -1 : 0 })
      }
      expect(s.done).toBe(true); expect(s.pulls).toBeLessThanOrEqual(3)
    })
})
