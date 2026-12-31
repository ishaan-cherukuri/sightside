import { boxLen, hits, RIGS, rigLen, slid, towBox, trailerBox, type Box, type Pose, type Pt, type Rig, type RigId } from './sim'
import { parked, planDemo } from './plan'

const D = Math.PI / 180
export type Kind = 'tree' | 'camper' | 'car' | 'pickup' | 'van' | 'wall' | 'dock' | 'table' | 'fire' | 'booth' | 'pier' | 'rock' | 'fence' | 'post' | 'speaker' | 'crate'
export interface Solid extends Box { k: Kind }
export interface Hazard { k: 'forklift' | 'dog' | 'cart'; path: Pt[]; speed: number; wait: number }
export type AreaId = 'drivein' | 'camp' | 'ramp' | 'range' | 'docks'
export interface Level {
  id: string; area: AreaId; name: string; rig: RigId
  say: string // the dispatcher's note
  tip: string
  spot: Box; whole?: boolean; deep?: number; tol?: number // deep: metres the demo parks past centre; tol: degrees
  out: Pt[]
  solids: Solid[]; cones: Pt[]; lines: [Pt, Pt][]
  hazards?: Hazard[]
  start?: Pose // only when the job begins in trouble
  pulls: number; looks: number; view: 'over' | 'cab'
  spotter?: boolean; tandem?: boolean; honk?: boolean; night?: boolean; rain?: boolean; dusk?: boolean
  custom?: boolean
}
export const AREAS: { id: AreaId; name: string; rig: string; about: string }[] = [
  { id: 'drivein', name: 'The Starlite', rig: 'Pickup and utility trailer', about: 'A closed drive-in with a lot of empty gravel.' },
  { id: 'camp', name: 'Pine Loop', rig: 'Pickup and travel trailer', about: 'Tight campsites, trees, and a helper on the ground.' },
  { id: 'ramp', name: 'Heron Landing', rig: 'Pickup and boat', about: 'Short trailers, a slope, and a line behind you.' },
  { id: 'range', name: 'The Range', rig: "Semi and 53' trailer", about: 'CDL-style lanes. Cones, lines, pull-ups, looks.' },
  { id: 'docks', name: 'Dock Row', rig: "Semi, 28' and 53'", about: 'Night work. Real doors, real neighbors.' },
]
const box = (k: Kind, x: number, y: number, a: number, w: number, l: number): Solid => ({ k, x, y, a: a * D, w, l })
const tree = (x: number, y: number) => box('tree', x, y, 0, 0.7, 0.7)
const spot = (x: number, y: number, a: number, w: number, l: number): Box => ({ x, y, a: a * D, w, l })
const row = (a: Pt, b: Pt, n: number): Pt[] => Array.from({ length: n }, (_, i) => [a[0] + ((b[0] - a[0]) * i) / (n - 1), a[1] + ((b[1] - a[1]) * i) / (n - 1)])
const lane = (x0: number, x1: number, y0: number, y1: number): [Pt, Pt][] => [[[x0, y0], [x0, y1]], [[x1, y0], [x1, y1]]]
const door = (x: number) => box('van', x, 0.1, 90, 2.55, 16.15)
const dock = (y = -8.6) => box('dock', 0, y, 0, 1, 70)

export const LEVELS: Level[] = [
  // ---------- The Starlite
  { id: 'straight-back', area: 'drivein', name: 'Straight back', rig: 'utility', view: 'over', pulls: 2, looks: 9,
    say: 'Nobody around but the crickets. Put it between the cones.',
    tip: 'Hold reverse. When the trailer drifts, move the bottom of the wheel the way you want its tail to go. The white mark shows how far.',
    spot: spot(0, 0, 90, 3.4, 5.2), out: [[0, 14], [-1.2, 22]], solids: [],
    cones: [...row([-1.9, -2.6], [-1.9, 8], 5), ...row([1.9, -2.6], [1.9, 8], 5)], lines: [] },
  { id: 'over-one', area: 'drivein', name: 'One row over', rig: 'utility', view: 'over', pulls: 2, looks: 9,
    say: 'Same spot, but you start a row over. Bend it, then follow it.',
    tip: 'Turn to bend the trailer. Then turn the other way so the truck follows it around.',
    spot: spot(0, 0, 90, 3.3, 5), out: [[0, 8], [-4.5, 17], [-4.5, 25]],
    solids: [box('speaker', -2.6, 0, 0, 0.4, 0.4), box('speaker', 2.6, 0, 0, 0.4, 0.4), box('speaker', -9, 6, 0, 0.4, 0.4), box('speaker', 7, 9, 0, 0.4, 0.4)],
    cones: [[-1.8, -2.6], [1.8, -2.6], [-1.8, 2.6], [1.8, 2.6]], lines: [] },
  { id: 'the-corner', area: 'drivein', name: 'Around the corner', rig: 'utility', view: 'over', pulls: 2, looks: 9,
    say: 'Ninety degrees, on your side of the truck. You can see it out your window. That is the good side: the sight side.',
    tip: 'Start the bend early. If it folds too far, stop and pull forward. Pulling forward is not failing.',
    spot: spot(0, 0, 90, 3.4, 5), out: [[0, 8], [-2, 14], [-8, 17], [-21, 17]],
    solids: [box('fence', -7.2, -1, 0, 0.3, 9), box('fence', 7.2, -1, 0, 0.3, 9)],
    cones: [[-1.9, -2.6], [1.9, -2.6], [-1.9, 2.8], [1.9, 2.8]], lines: [] },
  { id: 'folded', area: 'drivein', name: 'Already folded', rig: 'utility', view: 'over', pulls: 3, looks: 9,
    say: 'Last fella left it like this. No amount of steering fixes it in reverse. You know what does.',
    tip: 'The fold gauge is past the mark. Drive forward until the rig is straight, then back in.',
    spot: spot(0, 0, 90, 3.4, 5), out: [[0, 10], [0.6, 36]], start: { x: 1.4, y: 13.4, h: 30 * D, t: 94 * D, d: 0 },
    solids: [box('fence', -6, 1, 90, 0.3, 11), box('fence', 7, 1, 90, 0.3, 11)],
    cones: [[-1.9, -2.6], [1.9, -2.6], [-1.9, 2.8], [1.9, 2.8]], lines: [] },
  { id: 'ticket-booth', area: 'drivein', name: 'Ticket booth', rig: 'utility', view: 'cab', pulls: 2, looks: 3,
    say: 'Back between the booths and around the bend. Use your mirrors this time. They were always the point.',
    tip: 'Find the trailer in both mirrors. When one side disappears, the rig is bending toward the other.',
    spot: spot(0, 0, 90, 3.4, 5.2), out: [[0, 9], [3.5, 15], [9, 19], [22, 20.5]],
    solids: [box('booth', -3, 5.6, 90, 2, 2.4), box('booth', 3.6, 3.6, 90, 2, 2.4), box('fence', -4.4, -1, 90, 0.3, 7), box('fence', 4.4, -1, 90, 0.3, 7)],
    cones: [], lines: [] },
  // ---------- Pine Loop
  { id: 'site-4', area: 'camp', name: 'Site 4', rig: 'camper', view: 'over', pulls: 2, looks: 9, spotter: true,
    say: 'Longer trailer. It reacts slower, and then it keeps going. Dee is on the ground. Watch her arms.',
    tip: 'An arm out to one side means swing the tail that way. Crossed arms mean stop and pull forward.',
    spot: spot(0, 0, 90, 4.2, 8.4), out: [[0, 13], [-6, 15.4], [-26, 14.6]],
    solids: [tree(-4.6, -4), tree(-4.8, 5), tree(5, -3), tree(5.4, 5.4), box('table', 4, 0.5, 90, 1.6, 2), tree(-12, 6), tree(12, 7), tree(-14, 20.5), tree(2, 21.5)], cones: [], lines: [] },
  { id: 'site-9', area: 'camp', name: 'Site 9', rig: 'camper', view: 'over', pulls: 2, looks: 9, spotter: true,
    say: 'They cut this one at an angle so it would be easy. It is, nearly.',
    tip: 'An angled site needs less bend. Straighten up sooner than feels right.',
    spot: spot(0, 0, 125, 4, 8.2), out: [[-7.2, 10.3], [-13, 14], [-32, 14]],
    solids: [tree(-5.2, -0.5), tree(1, 6.8), tree(5, 1), tree(-1.6, -5.6), box('fire', 4.4, -3.4, 0, 1.2, 1.2), tree(-13, 6), tree(7, 9.6), tree(-20, 20), tree(-6, 20.6)], cones: [], lines: [] },
  { id: 'site-12', area: 'camp', name: 'Site 12, blind side', rig: 'camper', view: 'over', pulls: 3, looks: 9, spotter: true,
    say: 'It is on the passenger side and the loop is one way. This is what Dee is for.',
    tip: 'On the blind side your mirror shows trees, not the trailer. Trust the spotter, or get out and look.',
    spot: spot(0, 0, 90, 4.3, 8.4), out: [[0, 13], [6, 15.4], [26, 14.6]],
    solids: [tree(-4.8, 4.6), tree(4.9, 5), tree(-4.6, -3), tree(4.7, -4), box('table', -4, 0.6, 90, 1.6, 2), tree(13, 6.5), tree(-12, 8), tree(12, 21)], cones: [], lines: [] },
  { id: 'the-neighbors', area: 'camp', name: 'The neighbors', rig: 'camper', view: 'over', pulls: 3, looks: 9, spotter: true, honk: true,
    say: 'Both neighbors have chairs out to watch. They cannot touch you. Go slow anyway.',
    tip: 'People watching costs you nothing here. Taking longer costs you nothing either.',
    spot: spot(0, 0, 90, 3.7, 8), out: [[0, 13.4], [-6, 16], [-27, 15]],
    solids: [box('camper', -4.7, -0.4, 90, 2.5, 7), box('camper', 4.7, -0.4, 90, 2.5, 7), tree(-9, 6.4), tree(8.6, 6.6), tree(-15, 21.4), tree(3, 22.4)],
    cones: [], lines: [], hazards: [{ k: 'dog', path: [[-14, 9.5], [14, 9]], speed: 1.6, wait: 6 }] },
  { id: 'after-dark', area: 'camp', name: 'After dark', rig: 'camper', view: 'cab', pulls: 3, looks: 4, spotter: true, dusk: true,
    say: 'You got in late. Everyone does once. Dee has a flashlight.',
    tip: 'When you are not sure, stop. Get out and look. The site is not going anywhere.',
    spot: spot(0, 0, 65, 4, 8.2), out: [[5.7, 12.3], [12, 16.6], [33, 16.4]],
    solids: [tree(-3.8, 3), tree(5.8, 2.4), tree(1.8, -6.6), box('table', 4.4, -2.2, 60, 1.6, 2), box('fire', -4.8, -1.6, 0, 1.2, 1.2), tree(12.6, 7.6), tree(-3, 12.6), tree(16, 23.4)], cones: [], lines: [] },
  // ---------- Heron Landing
  { id: 'empty-ramp', area: 'ramp', name: 'Tuesday morning', rig: 'boat', view: 'over', pulls: 2, looks: 9,
    say: 'Come down here on a weekday first. Get the stern in the water and stop.',
    tip: 'Aim with small moves. The slope does not change the steering, only your nerves.',
    spot: spot(0, 0, 90, 3.8, 7), out: [[0, 16], [1.6, 27]],
    solids: [box('pier', -3.6, -2, 90, 1.4, 15), box('pier', 6.8, -2, 90, 1.4, 15)], cones: [], lines: [] },
  { id: 'short-fuse', area: 'ramp', name: 'Short fuse', rig: 'jon', view: 'over', pulls: 3, looks: 9,
    say: 'Little boat, little trailer. The short ones are the hard ones. It turns the second you breathe on it.',
    tip: 'A short trailer folds fast. Quarter turns only, and pull forward early.',
    spot: spot(0, 0, 90, 3, 5), out: [[0, 14], [-2.4, 24]],
    solids: [box('pier', -3, -2, 90, 1.4, 14), box('pier', 3, -2, 90, 1.4, 14)], cones: [], lines: [] },
  { id: 'off-the-lot', area: 'ramp', name: 'Off the lot', rig: 'boat', view: 'over', pulls: 3, looks: 9,
    say: 'Now from the parking lot, around the corner and down. Get straight before the water, not in it.',
    tip: 'Finish the turn at the top. The whole ramp is for being straight.',
    spot: spot(0, 0, 90, 3.8, 7), out: [[0, 17.4], [-6, 19.4], [-24, 18.8]],
    solids: [box('pier', -3.8, -2, 90, 1.4, 15), box('pier', 3.8, -2, 90, 1.4, 15), box('post', -5.6, 9, 0, 0.4, 0.4), box('post', 5.6, 9, 0, 0.4, 0.4), box('pickup', -14, 10.6, 90, 2, 5.6), box('pickup', -10.4, 10.6, 90, 2, 5.6)], cones: [], lines: [] },
  { id: 'saturday', area: 'ramp', name: 'Saturday line', rig: 'boat', view: 'cab', pulls: 3, looks: 3, honk: true,
    say: 'Six trucks behind you and one of them found his horn. They can wait. Every one of them has been you.',
    tip: 'The horn is noise. Watch your mirrors, and watch for the cart crossing the ramp.',
    spot: spot(0, 0, 90, 3.6, 6.8), out: [[0, 17.4], [6, 19.4], [24, 18.8]],
    solids: [box('pier', -3.6, -2, 90, 1.4, 15), box('pier', 3.6, -2, 90, 1.4, 15), box('pickup', -9, 13, 20, 2, 5.6), box('pickup', -9, 17.6, 0, 2, 5.6), box('pickup', -16, 17.8, 0, 2, 5.6), box('post', 6, 9, 0, 0.4, 0.4)],
    cones: [], lines: [], hazards: [{ k: 'cart', path: [[-7, 9.6], [9, 10.4]], speed: 1.1, wait: 7 }] },
  { id: 'the-dogleg', area: 'ramp', name: 'The dogleg', rig: 'jon', view: 'cab', pulls: 4, looks: 3, dusk: true,
    say: 'Old ramp, built around a rock nobody wanted to move. Short trailer, last light. One bend, then the other.',
    tip: 'Set up the second bend while you finish the first.',
    spot: spot(0, 0, 90, 3.2, 5.2), out: [[0, 9], [4.4, 16.5], [4.4, 21], [-1, 30], [-1, 36]],
    solids: [box('rock', -1.8, 16.4, 20, 2.6, 3), box('rock', 8, 13, 0, 2, 2.4), box('pier', -3.1, -2, 90, 1.4, 12), box('pier', 3.1, -2, 90, 1.4, 12), box('rock', 5.8, 28, 40, 2, 2.6)], cones: [], lines: [] },
  // ---------- The Range
  { id: 'range-straight', area: 'range', name: 'Straight line', rig: 'van', view: 'over', pulls: 1, looks: 1,
    say: 'Seventy feet of rig. Everything takes longer to start and longer to stop turning. Small moves, early.',
    tip: 'See drift in a mirror? Turn toward that mirror, a little, then take it back out.',
    spot: spot(0, 0, 90, 3.66, 17.6), out: [[0, 30], [0.9, 44]], solids: [],
    cones: [...row([-1.95, -9], [-1.95, 21], 6), ...row([1.95, -9], [1.95, 21], 6)], lines: lane(-1.83, 1.83, -9, 21) },
  { id: 'range-offset-left', area: 'range', name: 'Offset, sight side', rig: 'van', view: 'over', pulls: 2, looks: 2,
    say: 'One lane over, on your side. Bend it, follow it, straighten it. Same as the little trailer, in slow motion.',
    tip: 'Four moves: tail over, follow, tail back, straighten.',
    spot: spot(0, 0, 90, 3.8, 17.8), out: [[0, 18], [4.4, 34], [4.4, 54]], solids: [],
    cones: [[-2.15, -9], [2.15, -9], [-2.15, 0], [2.15, 0], [-2.15, 9], [2.15, 9]], lines: [...lane(-2, 2, -9, 9)] },
  { id: 'range-offset-right', area: 'range', name: 'Offset, blind side', rig: 'van', view: 'cab', pulls: 2, looks: 2,
    say: 'Now the other way. You lose sight of the tail halfway. Know where it is before you lose it.',
    tip: 'Use a look while the trailer still has room to be wrong.',
    spot: spot(0, 0, 90, 3.8, 17.8), out: [[0, 18], [-4.4, 34], [-4.4, 54]], solids: [],
    cones: [[-2.15, -9], [2.15, -9], [-2.15, 0], [2.15, 0], [-2.15, 9], [2.15, 9]], lines: [...lane(-2, 2, -9, 9)] },
  { id: 'range-parallel', area: 'range', name: 'Parallel, sight side', rig: 'van', view: 'over', pulls: 3, looks: 2, whole: true, tol: 6,
    say: 'Whole rig in the box, tractor and all. Tail in first, and the tractor follows it home.',
    tip: 'Get the trailer tail deep before you bring the tractor in.',
    spot: spot(0, 0, 90, 4.2, 27.5), deep: 2, out: [[7, 12], [7, 24], [6, 34], [6, 48]], solids: [],
    cones: [[-2.25, -13.9], [2.25, -13.9], [-2.25, 0], [-2.25, 13.9], [2.25, 13.9]], lines: [[[-2.1, -13.75], [-2.1, 13.75]], [[-2.1, -13.75], [2.1, -13.75]], [[-2.1, 13.75], [2.1, 13.75]]] },
  { id: 'range-alley', area: 'range', name: 'Alley dock', rig: 'van', view: 'over', pulls: 2, looks: 2,
    say: 'This is the one that keeps people up at night. It is the corner from the Starlite with a longer trailer. You have done it.',
    tip: 'Watch the trailer tandems, not the back doors. They go where you are sending them.',
    spot: spot(0, 0, 90, 4.2, 17.8), out: [[0, 22], [-8, 29], [-46, 25.6]], solids: [],
    cones: [[-2.25, -9], [2.25, -9], [-2.25, 0], [2.25, 0], [-2.25, 9], [2.25, 9]], lines: [...lane(-2.1, 2.1, -9, 9)] },
  // ---------- Dock Row
  { id: 'door-3', area: 'docks', name: 'Door 3', rig: 'pup', view: 'over', pulls: 2, looks: 3, night: true,
    say: 'Short box to get you started. It turns quicker than the long one, so ask it nicely.',
    tip: 'Square to the door, then straight back until you feel the bumpers.',
    spot: spot(0, -3.6, 90, 3.6, 9), out: [[0, 16], [-7, 20], [-30, 18.6]],
    solids: [dock(), door(-8.4), door(8.4)], cones: [], lines: lane(-1.8, 1.8, -8, 3) },
  { id: 'door-14', area: 'docks', name: 'Door 14', rig: 'van', view: 'over', pulls: 3, looks: 3, night: true,
    say: 'Door 14, between two sleepers. Drivers asleep in both. Let us keep it that way.',
    tip: 'Line up your tandems with the opening first. The nose sorts itself out after.',
    spot: spot(0, 0.1, 90, 3.7, 16.8), out: [[0, 23], [-8, 30.4], [-48, 26.4]],
    solids: [dock(), door(-4.3), door(4.3), door(-12.6), door(12.6)], cones: [], lines: lane(-1.85, 1.85, -8, 9) },
  { id: 'slide-them', area: 'docks', name: 'Slide the tandems', rig: 'van', view: 'over', pulls: 4, looks: 3, night: true, tandem: true,
    say: 'Tight yard, wall across from you. Slide the tandems up and the trailer turns shorter. Mind the tail, it swings wider.',
    tip: 'Stop, then slide the axles. Forward turns shorter. Back steadies the trailer.',
    spot: spot(0, 0.1, 90, 3.9, 16.8), out: [[0, 20.6], [-7, 26.6], [-46, 24]],
    solids: [dock(), door(-4.5), door(4.5), box('wall', 0, 34.5, 0, 0.6, 90)], cones: [], lines: lane(-1.95, 1.95, -8, 9) },
  { id: 'blind-rain', area: 'docks', name: 'Blind side, raining', rig: 'van', view: 'cab', pulls: 4, looks: 4, night: true, rain: true,
    say: 'Yard is backwards tonight, so it is the wrong side and it is wet. Get out and look. Get wet. It is cheaper.',
    tip: 'Looks are not weakness. Use them all.',
    spot: spot(0, 0.1, 90, 4.1, 16.8), out: [[0, 23], [8, 30.4], [48, 26.4]],
    solids: [dock(), door(-4.7), door(4.7), door(13)], cones: [], lines: lane(-2.05, 2.05, -8, 9) },
  { id: 'forklift-shift', area: 'docks', name: 'Shift change', rig: 'pup', view: 'cab', pulls: 3, looks: 3, night: true,
    say: 'Forklifts everywhere at two in the morning. They will stop for you. Be the one who stops first.',
    tip: 'If something moves behind you, you do not. Wait, then go.',
    spot: spot(0, -3.6, 90, 3.4, 9), out: [[0, 16], [7, 20], [30, 18.6]],
    solids: [dock(), door(-4.2), door(4.2), box('crate', -9, 14, 10, 1.4, 1.4)], cones: [], lines: lane(-1.7, 1.7, -8, 3),
    hazards: [{ k: 'forklift', path: [[-20, 12.2], [20, 11.8]], speed: 2, wait: 4 }] },
  { id: 'last-load', area: 'docks', name: 'Last load', rig: 'van', view: 'cab', pulls: 5, looks: 5, night: true, tandem: true, honk: true,
    say: 'The old plant. Down the alley, around the tank, into the only door. I did it every Friday for thirty-one years. Your turn.',
    tip: 'It is only the things you already know, one after another.',
    spot: spot(0, 0.1, 90, 4.1, 16.8), out: [[0, 24], [-9, 40], [-9, 58], [-3, 74], [-3, 96]],
    solids: [dock(), door(-4.9), door(4.9), box('crate', 1.5, 45, 15, 4, 4), box('wall', -17, 48, 90, 0.6, 46), box('wall', 8, 66, 90, 0.6, 60), box('crate', -13, 66, 0, 2, 2)], cones: [], lines: lane(-2.05, 2.05, -8, 9) },
]
export const rigOf = (l: Level): Rig => RIGS[l.rig]
export const TANDEM_SLIDE = 3

export interface Plan { start: Pose; demo: Pose[]; ref: Pt[]; clean: boolean }
const cache = new WeakMap<Level, Plan>()
/** Start pose, demo frames and the trailer-axle path for a level. */
export function plan(l: Level): Plan {
  let c = cache.get(l)
  if (!c) {
    const r = l.tandem ? slid(rigOf(l), TANDEM_SLIDE) : rigOf(l)
    const at = parked(r, l.spot, l.whole), q = l.deep ?? 0
    const demo = planDemo(r, { ...at, x: at.x - q * Math.cos(l.spot.a), y: at.y - q * Math.sin(l.spot.a) }, l.out)
    const clean = demo.every(p => !blocked(r, p, l))
    const ref = demo.filter((_, i) => i % 12 === 0 || i === demo.length - 1).map((p): Pt => {
      const hx = p.x - r.hitch * Math.cos(p.h), hy = p.y - r.hitch * Math.sin(p.h)
      return [hx - r.len * Math.cos(p.t), hy - r.len * Math.sin(p.t)]
    })
    cache.set(l, (c = { start: l.start ?? demo[0], demo, ref, clean }))
  }
  return c
}
export function blocked(r: Rig, p: Pose, l: Level): boolean {
  const a = towBox(r, p), b = trailerBox(r, p)
  return l.solids.some(s => hits(a, s) || hits(b, s))
}

// ---------- Your own spot
export interface Own { rig: RigId; angle: number; w: number; road: number; side: 'sight' | 'blind'; sides: 'open' | 'car' | 'wall' | 'tree'; across: boolean; name: string }
export const OWN_DEFAULT: Own = { rig: 'utility', angle: 90, w: 3.2, road: 11, side: 'sight', sides: 'car', across: true, name: 'My driveway' }
/** Straight-line metres of spot in front of the trailer body. */
const FRONT = 1
export function ownLevel(o: Own): Level {
  const r = RIGS[o.rig], len = boxLen(r) + 1, m = o.side === 'sight' ? 1 : -1
  // The spot faces up the screen and leans toward the driver's exit direction when the angle is under 90.
  const lean = (90 - o.angle) * D * m
  const a = Math.PI / 2 + lean
  const mouth = len / 2 + FRONT, c = Math.cos(a), s = Math.sin(a)
  const near = mouth * s + (o.w / 2) * Math.abs(c), mid = near + o.road / 2, far = near + o.road
  const side = (j: number, k: Kind, w: number, l: number, along = 0): Solid => ({ k, x: along * c - j * s, y: along * s + j * c, a: k === 'tree' ? 0 : a, w, l })
  const solids: Solid[] = []
  for (const q of [-1, 1]) {
    const e = q * (o.w / 2)
    if (o.sides === 'car') solids.push(side(e + q * 1.05, 'car', 1.9, 4.6, len / 2 - 2.4))
    if (o.sides === 'wall') solids.push(side(e + q * 0.2, 'wall', 0.3, len, 0))
    if (o.sides === 'tree') solids.push(side(e + q * 0.4, 'tree', 0.7, 0.7, len / 2), side(e + q * 0.4, 'tree', 0.7, 0.7, -len / 2 + 1))
  }
  if (o.across) solids.push(box('fence', 0, far + 0.2, 0, 0.3, 80))
  const base: Level = {
    id: 'own', area: r.truck === 'semi' ? 'range' : 'drivein', name: o.name || 'My spot', rig: o.rig, view: 'over', pulls: 4, looks: 9, custom: true,
    say: 'Your spot, your numbers. Do it here until it is boring.', tip: 'Take as many pull-ups as you like.',
    spot: { x: 0, y: 0, a, w: o.w, l: len }, out: [], solids, cones: [], lines: [],
  }
  // Try a few ways of leaving and keep the first that touches nothing.
  let best: Level | undefined
  const reach = rigLen(r) * 1.5 + 8, p0 = parked(r, base.spot)
  for (const turnAt of [0.45, 0.6, 0.75, 0.9, 0.3]) for (const up of [0, 1, 2.2, 3.6, 5.5, 8, 11]) for (const over of [1.5, 3.5]) {
    const y1 = Math.min(near + turnAt * o.road, far - r.w / 2 - 0.3)
    if (p0.y + up * s > y1) continue
    const k = r.wb / 3.7, qx = p0.x + up * c, y2 = Math.min(y1, mid + 0.05 * o.road)
    const l = { ...base, out: [[qx, p0.y + up * s], [qx - m * over * k, y1], [qx - m * (over + 6) * k, y2], [p0.x - m * reach, y2]] as Pt[] }
    best ??= l
    if (plan(l).clean) return l
  }
  // Nothing goes in clean: start straight on the road and expect pull-ups.
  const x = -m * (rigLen(r) * 0.75 + 3)
  return { ...best!, pulls: 8, start: { x, y: mid, h: m === 1 ? Math.PI : 0, t: m === 1 ? Math.PI : 0, d: 0 } }
}
export const ownTight = (l: Level) => !!l.custom && !!l.start
const SIDES: Own['sides'][] = ['open', 'car', 'wall', 'tree'], RIG_IDS = Object.keys(RIGS) as RigId[]
export const encodeOwn = (o: Own) =>
  [RIG_IDS.indexOf(o.rig), o.angle, Math.round(o.w * 100), Math.round(o.road * 100), o.side === 'sight' ? 0 : 1, SIDES.indexOf(o.sides), o.across ? 1 : 0].join('.') + '.' + encodeURIComponent(o.name.slice(0, 40))
export function decodeOwn(s: string): Own | null {
  const p = s.split('.'), n = p.slice(0, 7).map(Number)
  if (p.length < 7 || n.some(v => !Number.isFinite(v)) || !RIG_IDS[n[0]] || !SIDES[n[5]]) return null
  const lim = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v))
  let name = p.slice(7).join('.')
  try { name = decodeURIComponent(name) } catch { /* keep the raw text */ }
  return { rig: RIG_IDS[n[0]], angle: lim(Math.round(n[1] / 5) * 5, 30, 90), w: lim(n[2] / 100, 2.4, 6), road: lim(n[3] / 100, 4, 30), side: n[4] ? 'blind' : 'sight', sides: SIDES[n[5]], across: !!n[6], name: name.slice(0, 40) }
}
