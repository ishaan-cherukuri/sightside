import '@fontsource/shrikhand/400.css'
import '@fontsource/barlow/500.css'
import '@fontsource/barlow/600.css'
import '@fontsource/barlow/700.css'
import '@fontsource/barlow-semi-condensed/600.css'
import '@fontsource/barlow-semi-condensed/700.css'
import './style.css'
import * as audio from './audio'
import { AREAS, decodeOwn, encodeOwn, LEVELS, OWN_DEFAULT, ownLevel, ownTight, plan, rigOf, TANDEM_SLIDE, type Level, type Own } from './levels'
import { autoDrive, demoFrames, Session, STEP, type Hint } from './session'
import { clamp, fold, noReturn, RIGS, slid, type Pose, type Rig } from './sim'
import { ACTIONS, keyName, KEYS, persist, save, type Action } from './store'
import { World, type Rect } from './world'

const $ = <T extends HTMLElement>(q: string, r: ParentNode = document) => r.querySelector(q) as T
const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)
const canvas = $<HTMLCanvasElement>('#view'), hud = $('#hud'), screen_ = $('#screen'), live = $('#live')
const ISSUES = 'https://github.com/ishaan-cherukuri/sightside/issues/new?title=What%27s%20still%20annoying%20about%20this%3F'
const set = save.settings
const TURNS = 120 // degrees of on-screen wheel from centre to lock: under a half turn, so the bottom grip never shows up on the wrong side

let world: World
try { world = new World(canvas) } catch {
  screen_.innerHTML = `<section class="sheet title"><h1>Sightside</h1><p class="lead">This browser can't draw 3D graphics, so the game can't start.</p><p>Try a current version of Chrome, Safari, Firefox or Edge, or turn on hardware acceleration in your browser settings.</p></section>`
  throw new Error('WebGL unavailable')
}

type Mode = 'title' | 'own' | 'play' | 'demo'
let mode: Mode = 'title', level: Level = LEVELS[2], ses: Session | null = null, paused = false
let film: { f: Pose[]; at: number; rig: Rig; play: boolean; back: () => void; own: boolean } | null = null
let offered = false, aim = 0, hint: Hint = 'back', hintAt = 0, moved = false, sayUntil = 0, path = false, over: 'over' | 'cab' = 'over', horn = 0, lastP: Pose | null = null
let ownNow: Own = save.own ?? OWN_DEFAULT

// ---------- driving controls
const held = new Set<Action>(), pedal = { r: false, f: false }
let drag: { id: number; last: number; deg: number } | null = null, padWheel: number | null = null, padGas = 0
/** Backing up, keys and stick move the bottom of the wheel, so right sends the tail right. Forward, they steer as usual. */
let gear = -1
const flip = () => (set.hand && gear < 0 ? -1 : 1)
const semi = () => rigOf(level).truck === 'semi'
const wheelSvg = `<svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="42" fill="rgb(20 32 31 / .55)" stroke="#14201F" stroke-width="13"/><circle cx="50" cy="50" r="42" fill="none" stroke="#3a4b49" stroke-width="7"/><path d="M50 50V88M50 50L15 38M50 50l35-12" stroke="#14201F" stroke-width="9"/><circle cx="50" cy="50" r="13" fill="#0E3B35" stroke="#14201F" stroke-width="3"/><path d="M36.500 89.800A42 42 0 0 0 63.500 89.800" fill="none" stroke="#FFC72C" stroke-width="11" stroke-linecap="round"/></svg>`
const arrow = (d: number) => `<svg viewBox="0 0 30 30" aria-hidden="true"><path transform="rotate(${d} 15 15)" d="M15 4l10 11h-6v11h-8V15H5z" fill="currentColor"/></svg>`

hud.innerHTML = `
<div class="mirror l"><span>Driver side</span></div><div class="mirror r"><span>Passenger side</span></div>
<div class="mid"><div class="tools">
<button data-a="pause">Pause<kbd></kbd></button><button data-a="view"></button><button data-a="look">Get out and look<kbd></kbd></button>
<button data-a="path" aria-pressed="false">Guide<kbd></kbd></button><button data-a="demo">Show me<kbd></kbd></button><button data-a="slide">Slide tandems<kbd></kbd></button></div>
<div class="hand" hidden></div><div class="say"></div></div>
<div id="wheel" role="slider" tabindex="0" aria-label="Steering wheel" aria-valuemin="-100" aria-valuemax="100" aria-valuenow="0">${wheelSvg}<svg class="mark" viewBox="0 0 100 100" aria-hidden="true"><path d="M50 79L42 63H58Z" fill="#F3F1E7" stroke="#14201F" stroke-width="3" stroke-linejoin="round"/></svg></div>
<div class="gauge"><svg viewBox="0 0 92 74" role="img" aria-label="Fold gauge"><g class="zone"></g><g class="tr"><rect x="-6" y="3" width="12" height="42" rx="2" fill="#F3F1E7"/></g><rect x="39" y="4" width="14" height="22" rx="4" fill="#F0602A"/><circle cx="46" cy="27" r="3.500" fill="#FFC72C"/></svg>
<dl><dt>Fold</dt><dd class="f"></dd><dt>Touches</dt><dd class="t"></dd><dt>Pull-ups</dt><dd class="p"></dd></dl></div>
<div class="pedals"><button class="r" data-p="r">${arrow(180)}Reverse</button><button class="f" data-p="f">${arrow(0)}Forward</button></div>
<div class="player"><input type="range" class="scrub" min="0" max="1000" value="0" aria-label="Position in the replay"><div class="rowb"><button data-f="play">Pause</button><button data-f="view"></button><button data-f="done" class="go">My turn</button></div></div>`
const el = { say: $('.say', hud), hand: $('.hand', hud), wheel: $('#wheel'), wsvg: $('#wheel svg'), mark: $('#wheel .mark'), tr: hud.querySelector('.tr') as SVGGElement, zone: hud.querySelector('.zone') as SVGGElement, f: $('.gauge .f'), t: $('.gauge .t'), p: $('.gauge .p'), scrub: $<HTMLInputElement>('.scrub'), L: $('.mirror.l'), R: $('.mirror.r') }

function say(html: string, warn = false, secs = 0) {
  if (el.say.innerHTML !== html) { el.say.innerHTML = html; if (html) live.textContent = el.say.textContent }
  el.say.classList.toggle('warn', warn)
  sayUntil = secs ? performance.now() + secs * 1000 : 0
}
const act: Record<Action, (down: boolean) => void> = {
  left: () => {}, right: () => {}, reverse: () => {}, forward: () => {},
  view: d => { if (d) toggleView() },
  look: d => { if (d) look() },
  path: d => { if (d && mode === 'play') { path = !path; world.showPath(path); pace(); tools() } },
  demo: d => { if (d && mode === 'play') showMe() },
  slide: d => { if (d && ses?.slideTandems()) { audio.sfx('slide'); say(ses.tandemFwd ? 'Axles <b>forward</b>. Turns shorter, tail swings wider.' : 'Axles <b>back</b>. Slower to turn, steadier.', false, 5); tools() } else if (d && ses?.level.tandem && mode === 'play') say('Stop first, then slide the axles.', false, 3) },
  restart: d => { if (d && mode === 'play') start(level) },
  pause: d => { if (d) { if (mode === 'demo') film?.back(); else if (mode === 'play') pause() } },
}
function toggleView() {
  if (mode !== 'play' && mode !== 'demo') return
  over = over === 'over' ? 'cab' : 'over'; world.view = over; audio.sfx('click'); tools()
}
function look() {
  if (mode !== 'play' || !ses) return
  if (world.view === 'look') { world.view = over; audio.sfx('door'); tools(); return }
  if (over === 'over') { say('You can already see it from above. Switch to the cab to use your looks.', false, 4); return }
  if (Math.abs(ses.v) > 0.02) { say('Stop first. Then get out.', false, 3); return }
  ses.looks++; world.view = 'look'; audio.sfx('door'); tools()
  say(ses.looks <= level.looks ? 'Walk around it. Climb back in when you know where it is.' : 'Look as often as you need. Past the limit, this run just won\'t earn the Mirrors stamp.', false, 6)
}
function tools() {
  const kb = (a: Action) => `<kbd>${keyName(set.keys[a][0])}</kbd>`
  for (const b of hud.querySelectorAll<HTMLButtonElement>('.tools button')) {
    const a = b.dataset.a as Action
    if (a === 'view') b.innerHTML = (over === 'over' ? 'Cab view' : 'Overhead') + kb(a)
    if (a === 'look') { b.hidden = over === 'over'; b.innerHTML = (world.view === 'look' ? 'Climb back in' : `Get out and look${ses ? ` ${Math.min(ses.looks, 99)}/${level.looks}` : ''}`) + kb(a); b.setAttribute('aria-pressed', String(world.view === 'look')) }
    if (a === 'path') b.setAttribute('aria-pressed', String(path))
    if (a === 'slide') { b.hidden = !level.tandem; b.innerHTML = `Tandems ${ses?.tandemFwd ? 'forward' : 'back'}` + kb(a) }
    if (['pause', 'path', 'demo'].includes(a)) $('kbd', b).textContent = keyName(set.keys[a][0])
    if (mode === 'demo') b.hidden = true; else if (['pause', 'path', 'demo', 'view'].includes(a)) b.hidden = false
  }
  $('[data-f=view]').textContent = over === 'over' ? 'Cab view' : 'Overhead'
  hud.classList.toggle('cab', world.view === 'cab'); hud.classList.toggle('demo', mode === 'demo')
  requestAnimationFrame(measure)
}
hud.addEventListener('click', e => { const b = (e.target as HTMLElement).closest<HTMLElement>('[data-a]'); if (b) { act[b.dataset.a as Action](true); b.blur() } })
for (const b of hud.querySelectorAll<HTMLButtonElement>('.pedals button')) {
  const k = b.dataset.p as 'r' | 'f', go = (on: boolean) => { pedal[k] = on; b.classList.toggle('on', on) }
  b.onpointerdown = e => { b.setPointerCapture(e.pointerId); go(true); e.preventDefault() }
  b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => go(false)
  b.onkeydown = e => { if (e.code === 'Space' || e.code === 'Enter') go(true) }; b.onkeyup = b.onblur = () => go(false)
  b.oncontextmenu = e => e.preventDefault()
}
const ang = (e: PointerEvent) => { const r = el.wheel.getBoundingClientRect(); return (Math.atan2(e.clientY - r.top - r.height / 2, e.clientX - r.left - r.width / 2) * 180) / Math.PI }
el.wheel.onpointerdown = e => { if (!ses) return; el.wheel.setPointerCapture(e.pointerId); drag = { id: e.pointerId, last: ang(e), deg: (-ses.p.d / ses.rig.maxSteer) * TURNS }; e.preventDefault() }
el.wheel.onpointermove = e => { if (!drag || e.pointerId !== drag.id) return; const a = ang(e); let q = a - drag.last; if (q > 180) q -= 360; if (q < -180) q += 360; drag.last = a; drag.deg = clamp(drag.deg + q, -TURNS, TURNS) }
el.wheel.onpointerup = el.wheel.onpointercancel = el.wheel.onlostpointercapture = () => { drag = null }

let listen: { a: Action; done: () => void } | null = null
addEventListener('keydown', e => {
  if (listen) {
    e.preventDefault(); e.stopPropagation()
    if (e.code !== 'Escape' || listen.a === 'pause') { for (const k of Object.keys(set.keys) as Action[]) set.keys[k] = set.keys[k].filter(c => c !== e.code); set.keys[listen.a] = [e.code]; persist() }
    const d = listen.done; listen = null; d(); return
  }
  if (e.ctrlKey || e.metaKey || e.altKey || $('dialog[open]')) return
  if (mode !== 'play' && mode !== 'demo') return
  const a = (Object.keys(set.keys) as Action[]).find(k => set.keys[k].includes(e.code)); if (!a) return
  if ((e.target as HTMLElement).matches('input') && e.code.startsWith('Arrow')) return
  audio.wake()
  e.preventDefault(); if (!e.repeat) { held.add(a); act[a](true) }
}, true)
addEventListener('keyup', e => { for (const k of Object.keys(set.keys) as Action[]) if (set.keys[k].includes(e.code)) held.delete(k) })
const letGo = () => { held.clear(); pedal.r = pedal.f = false; drag = null; hud.querySelectorAll('.pedals .on').forEach(b => b.classList.remove('on')) }
addEventListener('blur', letGo)
document.addEventListener('visibilitychange', () => { if (document.hidden) { letGo(); audio.hush(true); if (mode === 'play' && !paused && ses && !ses.done) pause() } else audio.hush(false) })
addEventListener('pointerdown', () => audio.wake(), { capture: true })
canvas.addEventListener('wheel', e => { world.zoom = clamp(world.zoom * Math.exp(e.deltaY * 0.001), 0.55, 1.7) }, { passive: true })
const fingers = new Map<number, [number, number]>(); let pinch = 0
canvas.addEventListener('pointerdown', e => { fingers.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0 })
canvas.addEventListener('pointermove', e => {
  if (!fingers.has(e.pointerId)) return
  fingers.set(e.pointerId, [e.clientX, e.clientY]); if (fingers.size !== 2) return
  const [a, b] = [...fingers.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (pinch) world.zoom = clamp((world.zoom * pinch) / d, 0.55, 1.7); pinch = d
})
for (const k of ['pointerup', 'pointercancel'] as const) addEventListener(k, e => { fingers.delete(e.pointerId); pinch = 0 })

let padHeld: boolean[] = []
function gamepad() {
  const g = navigator.getGamepads?.().find(q => q); padWheel = null; padGas = 0
  if (!g) return
  const b = g.buttons.map(q => q.pressed), hit = (i: number) => b[i] && !padHeld[i]
  if (Math.abs(g.axes[0]) > 0.08) padWheel = -Math.sign(g.axes[0]) * ((Math.abs(g.axes[0]) - 0.08) / 0.92) ** 1.4 * flip()
  padGas = (g.buttons[7]?.value ?? 0) - (g.buttons[6]?.value ?? 0); if (Math.abs(padGas) < 0.05) padGas = 0
  const menu = $('dialog[open]') ?? (mode === 'title' || mode === 'own' ? screen_ : null)
  if (menu) {
    const f = [...menu.querySelectorAll<HTMLElement>('button:not(:disabled),input,a')].filter(q => q.offsetParent), at = f.indexOf(document.activeElement as HTMLElement)
    if (hit(13) || hit(15)) f[(at + 1) % f.length]?.focus()
    if (hit(12) || hit(14)) f[(at - 1 + f.length) % f.length]?.focus()
    if (hit(0)) (document.activeElement as HTMLElement)?.click()
  } else { if (hit(3)) toggleView(); if (hit(2)) look(); if (hit(1)) act.path(true); if (hit(9)) act.pause(true) }
  padHeld = b
}

// ---------- layout
let W = 1, H = 1, free: Rect = { x: 0, y: 0, w: 1, h: 1 }, mir: (Rect | null)[] = [null, null]
const portrait = () => W / H < 0.8
function resize() {
  const was = portrait(); W = innerWidth; H = innerHeight
  world.size(W, H); if (was !== portrait() && lastP) world.frameJob(portrait())
  measure()
}
function measure() {
  const r = (q: HTMLElement): Rect => { const b = q.getBoundingClientRect(); return { x: b.left + 5, y: b.top + 5, w: b.width - 10, h: b.height - 10 } }
  if (mode === 'title' || mode === 'own') {
    mir = [null, null]
    const s = screen_.querySelector('.sheet')?.getBoundingClientRect()
    free = !s || s.width > W * 0.9 ? { x: 10, y: 10, w: W - 20, h: Math.max(80, (s?.top ?? H) - 20) } : { x: s.width + 20, y: 30, w: W - s.width - 40, h: H - 60 }
    return
  }
  mir = [r(el.L), r(el.R)]
  // Room for two lines of talk, so it never sits on the truck.
  const talk = (mode === 'demo' ? 2.6 : (level.spotter ? 2.8 : 0) + (portrait() ? 5.6 : 4.3)) * 17 * set.text
  if (portrait()) { const t = $('.tools', hud).getBoundingClientRect().bottom + 12 + talk, b = (mode === 'demo' ? $('.player') : $('.gauge', hud)).getBoundingClientRect().top - 8; free = { x: 8, y: t, w: W - 16, h: Math.max(120, b - t) } }
  else {
    const x = Math.max(mir[0]!.w + 34, mode === 'play' ? el.wheel.getBoundingClientRect().right + 8 : 0), x1 = Math.min(W - mir[1]!.w - 34, mode === 'play' ? $('.pedals').getBoundingClientRect().left - 8 : W), t = $('.tools', hud).getBoundingClientRect().bottom + 10 + talk, b = (mode === 'demo' ? $('.player') : $('.gauge', hud)).getBoundingClientRect().top - 8; free = { x, y: t, w: x1 - x, h: Math.max(100, b - t) }
  }
}
addEventListener('resize', resize)

// ---------- running a job
const unit = (m: number) => (set.metric ? `${m.toFixed(1)} m` : `${(m * 3.281).toFixed(m < 6 ? 1 : 0)} ft`)
function start(l: Level) {
  level = l; ses = new Session(l); mode = 'play'; paused = false; film = null; moved = false; horn = 0; hint = 'back'; gear = -1; offered = false
  over = l.view; path = guided(l); pace(); letGo()
  document.querySelectorAll('dialog').forEach(d => d.remove()); screen_.innerHTML = ''; hud.hidden = false; hud.inert = false
  world.zoom = 1; world.calm = set.calm; world.load(l, portrait()); world.view = over; world.showPath(path)
  lastP = ses.p; world.pose(ses.p, ses.rig, 0)
  audio.place(l.area); zone(); tools()
  const first = l.id === LEVELS[0].id && !save.stamps[l.id]
  if (first) say(startLine()); else say(l.custom ? esc(l.say) : `<b>Odell:</b> ${esc(l.say)}`, false, path ? 5 : 9)
  history.replaceState(null, '', l.custom ? `?spot=${encodeOwn(ownNow)}` : `?job=${l.id}`)
  el.wheel.focus({ preventScroll: true })
}
/** The guide (path, wheel mark, slower pace) starts on while someone is learning a rig: the Starlite and the first job in each area. */
const guided = (l: Level) => l.view === 'over' && !save.stamps[l.id] && (l.area === 'drivein' || l.id === 'range-alley' || LEVELS.find(q => q.area === l.area) === l)
function pace() { if (ses) ses.speed = (set.slow ? 0.6 : 1) * (path ? 0.65 : 1) }
const startLine = () => matchMedia('(hover: none)').matches ? 'Hold <b>Reverse</b> and roll back between the cones.' : `Hold <b>${keyName(set.keys.reverse[set.keys.reverse.length - 1])}</b> or the Reverse pedal, and roll back between the cones.`
function zone() {
  const m = (noReturn(ses!.rig) * 180) / Math.PI, x = (ses!.rig.maxFold * 180) / Math.PI + 12
  const pt = (a: number, r: number) => `${(46 - r * Math.sin((a * Math.PI) / 180)).toFixed(1)} ${(27 + r * Math.cos((a * Math.PI) / 180)).toFixed(1)}`
  el.zone.innerHTML = [1, -1].map(s => `<path d="M${pt(s * m, 40)}A40 40 0 0 ${s > 0 ? 1 : 0} ${pt(s * Math.min(x, 95), 40)}L${pt(s * Math.min(x, 95), 29)}A29 29 0 0 ${s > 0 ? 0 : 1} ${pt(s * m, 29)}Z" fill="#F0602A"/><path d="M${pt(s * m, 25)}L${pt(s * m, 43)}" stroke="#FFC72C" stroke-width="2.500"/>`).join('')
}
const HAND: Record<Hint, [string, number]> = { left: ['Tail to the left', -90], right: ['Tail to the right', 90], back: ['Straight back', 180], stop: ['Stop. Pull forward', 0] }
function coach() {
  if (!ses || ses.done) return
  if (ses.stuckFold) { say('Folded past the mark. Steering can\'t open it in reverse. <b>Go forward</b> to straighten out.', true); return }
  if (el.say.classList.contains('warn') && !sayUntil) say('')
  if (ses.lined.in && ses.lined.angle < ((level.tol ?? 5) * Math.PI) / 180) { say('That\'s in. <b>Let go</b> to set the brake.'); return }
  if (sayUntil && performance.now() < sayUntil) return
  if (!moved) { if (sayUntil) say(`<b>Try this:</b> ${esc(level.tip)}`); sayUntil = 0; return }
  if (!path && !offered && !level.custom && (ses.touches > 1 || ses.pulls > level.pulls)) { offered = true; say('Rough one? <b>Guide</b> shows the path and where to hold the wheel. <b>Show me</b> drives it once.', false, 8); return }
  if (path && level.whole) { say(moved && ses.time < 25 ? 'The whole rig has to fit, so there is no wheel mark here. <b>Show me</b> drives it once.' : ''); return }
  if (path) {
    const e = aim - ses.p.d, way = e > 0 ? 'right' : 'left'
    if (hint === 'stop') say(gear > 0 ? `Keep going forward${Math.abs(e) > 0.09 ? `, steering <b>${e > 0 ? 'left' : 'right'}</b>` : ''}.` : 'Getting away from you. <b>Go forward</b> and try again. No penalty.')
    else if (gear > 0) say('Enough room. <b>Reverse</b> again.')
    else say(Math.abs(e) > 0.09 ? `Bottom of the wheel <b>${way}</b>, to the white mark.` : Math.abs(ses.p.d) > 0.12 ? 'Good. Hold it there.' : 'Good. Straight back.')
  } else if (sayUntil || el.say.textContent?.startsWith('That\'s in')) say('')
}
function events() {
  if (!ses) return
  for (const e of ses.events.splice(0)) {
    if (e.k === 'bump') { audio.sfx('bump'); world.bump(0.75); const n: Record<string, string> = { tree: 'a tree', camper: 'the camper', car: 'a parked car', pickup: 'a parked truck', van: 'the next trailer', wall: 'the wall', dock: 'the dock', table: 'the picnic table', fire: 'the fire ring', booth: 'the booth', pier: 'the dock', rock: 'the rock', fence: 'the fence', post: 'the post', speaker: 'a speaker post', crate: 'the crate' }; say(`Touched ${n[e.what ?? ''] ?? 'something'}. Pull forward and give it more room.`, true, 4) }
    if (e.k === 'cone') { audio.sfx('cone'); world.bump(0.3); ses.coneDown.forEach((d, i) => d && world.knock(i, ses!.p)); say('Clipped a cone.', true, path ? 0.7 : 1.5) }
    if (e.k === 'line') { audio.sfx('line'); say('Over the line. On a test that counts as an encroachment.', true, 3.5) }
    if (e.k === 'fold') { audio.sfx('fold'); world.bump(0.55); say('That\'s as far as it bends. <b>Go forward</b>.', true, 3) }
    if (e.k === 'wait') { audio.sfx('horn'); say('Someone\'s behind you. Hold there until they pass.', true, 3) }
    if (e.k === 'near') { audio.sfx('horn'); say('They stopped for you.', false, 2.5) }
    if (e.k === 'pull' && !path) say(ses.pulls <= level.pulls ? `Pull-up ${ses.pulls} of ${level.pulls} free. That's what they're for.` : 'Another pull-up. Fine out here. Take what you need.', false, 3)
    if (e.k === 'set') { audio.sfx('brake'); if (level.area === 'ramp') { audio.sfx('splash'); world.splash() } say(''); setTimeout(result, set.calm ? 350 : 900) }
  }
}
const HONKS = ['[horn behind you] They can wait.', '[horn] Not your problem. Watch the mirrors.', '[horn, longer] Every one of them has been you.']
function tick() {
  if (!ses || paused) return
  if (ses.done) return events()
  const turn = (held.has('left') ? 1 : 0) - (held.has('right') ? 1 : 0)
  let gas = (held.has('forward') || pedal.f ? 1 : 0) - (held.has('reverse') || pedal.r ? 1 : 0) || padGas
  if (world.view === 'look') { if (gas) { world.view = over; audio.sfx('door'); tools() } gas = 0 }
  if (gas) gear = Math.sign(gas)
  const h = flip(), wheel = drag ? -drag.deg / TURNS : padWheel ?? (set.center && !turn ? 0 : null)
  if (gas && !moved) { moved = true; if (path) sayUntil = Math.min(sayUntil, performance.now() + 900); if (!sayUntil) say(''); if (el.say.textContent?.startsWith('Hold')) sayUntil = 1 }
  ses.step({ gas, wheel, turn: turn * h })
  if (over === 'over' && ses.v) ses.cabOnly = false
  events()
}
function frameHud(now: number) {
  const p = film ? filmPose() : ses?.p, r = film?.rig ?? ses?.rig
  if (!p || !r) return
  el.wsvg.style.transform = `rotate(${drag ? drag.deg : (-p.d / r.maxSteer) * TURNS}deg)`
  el.wheel.setAttribute('aria-valuenow', String(Math.round((-p.d / r.maxSteer) * 100)))
  if (!ses || film) { el.mark.style.opacity = '0'; return }
  el.tr.setAttribute('transform', `translate(46 27) rotate(${(ses.fold * 180) / Math.PI})`)
  const put = (q: HTMLElement, s: string) => { if (q.textContent !== s) q.textContent = s }
  put(el.f, `${Math.round((Math.abs(ses.fold) * 180) / Math.PI)}°`); put(el.t, String(ses.touches)); put(el.p, `${ses.pulls}/${level.pulls}`)
  if (now - hintAt > 100) {
    hintAt = now; hint = ses.hint(); aim = ses.mark(hint === 'stop' ? 1 : gear)
    el.mark.style.transform = `rotate(${(-aim / ses.rig.maxSteer) * TURNS}deg)`; el.mark.style.opacity = path && !level.whole && !ses.done ? '1' : '0'
    if (level.spotter && moved && !ses.done) { const [t, a] = HAND[hint]; el.hand.hidden = false; el.hand.classList.toggle('stop', hint === 'stop'); const s = `${arrow(a)}Dee: ${t}`; if (el.hand.dataset.k !== hint) { el.hand.dataset.k = hint; el.hand.innerHTML = s } } else el.hand.hidden = true
    coach()
    if (level.honk && moved && !ses.done && ses.time > 12 + horn * 17 && horn < 3) { audio.sfx('horn'); if (set.captions) say(HONKS[horn], false, 4); horn++ }
  }
}

// ---------- watching: demo and replay
function filmPose(): Pose {
  const f = film!.f, i = Math.min(f.length - 1, Math.floor(film!.at)), a = f[i], b = f[Math.min(f.length - 1, i + 1)], k = film!.at - i
  const m = (x: number, y: number) => x + (y - x) * k
  return { x: m(a.x, b.x), y: m(a.y, b.y), h: m(a.h, b.h), t: m(a.t, b.t), d: m(a.d, b.d) }
}
function showFilm(f: Pose[], rig: Rig, back: () => void, own = false) {
  mode = 'demo'; film = { f, at: 0, rig, play: true, back, own }; world.clearTrail(); letGo()
  if (world.view === 'look') world.view = over
  $('[data-f=done]').textContent = own ? 'Done' : 'My turn'; $('[data-f=play]').textContent = 'Pause'; el.hand.hidden = true; tools()
}
function showMe() {
  const f = demoFrames(level)
  if (!f) { say('This one has no single clean way in. Work it in with pull-ups.', false, 5); return }
  const s = ses!, l = level
  showFilm(f, l.tandem && !l.start ? slid(rigOf(l), TANDEM_SLIDE) : rigOf(l), () => { film = null; mode = 'play'; ses = s; world.clearTrail(); lastP = s.p; world.pose(s.p, s.rig, 0); say(''); tools(); el.wheel.focus() })
}
function explain() {
  const { f, at } = film!, i = Math.floor(at), a = f[Math.max(0, i - 6)], b = f[Math.min(f.length - 1, i + 10)], p = f[Math.min(i, f.length - 1)]
  const fwd = (b.x - a.x) * Math.cos(p.h) + (b.y - a.y) * Math.sin(p.h) > 0, grow = Math.abs(fold(b)) - Math.abs(fold(a)), hand = p.d > 0 ? 'right' : 'left', deg = Math.round((Math.abs(fold(p)) * 180) / Math.PI)
  let s: string
  if (i >= f.length - 3) s = 'In. Brake set.'
  else if (fwd) s = '<b>Pull forward.</b> The rig straightens by itself.'
  else if (Math.abs(p.d) < 0.05 && deg < 4) s = '<b>Straight back.</b> Small corrections only.'
  else if (grow > 0.012) s = `<b>Bend it.</b> Bottom of the wheel ${hand}, and the tail goes ${hand}.`
  else if (grow < -0.012) s = `<b>Straighten.</b> Bottom of the wheel ${hand}. The truck swings back in line.`
  else s = `<b>Follow it around.</b> Hold the bend at about ${deg}°.`
  if (el.say.innerHTML !== s) say(s)
}
hud.addEventListener('click', e => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-f]'); if (!b || !film) return
  if (b.dataset.f === 'done') film.back()
  if (b.dataset.f === 'view') toggleView()
  if (b.dataset.f === 'play') { if (film.at >= film.f.length - 1) { film.at = 0; film.play = true; world.clearTrail() } else film.play = !film.play; b.textContent = film.play ? 'Pause' : 'Play' }
})
el.scrub.oninput = () => { if (film) { film.at = (Number(el.scrub.value) / 1000) * (film.f.length - 1); film.play = false; world.clearTrail(); $('[data-f=play]').textContent = 'Play' } }

// ---------- menus
function dialog(html: string, onclose: () => void): HTMLDialogElement {
  const d = document.createElement('dialog'); d.innerHTML = `<div class="stripes"></div><div class="in">${html}</div>`
  document.body.append(d); letGo()
  d.addEventListener('cancel', e => { e.preventDefault(); if (!listen) { d.remove(); onclose() } })
  d.addEventListener('click', e => { if ((e.target as HTMLElement).closest('button')) audio.sfx('click') })
  d.showModal(); ($('.go', d) ?? $('button', d))?.focus({ preventScroll: true }); d.scrollTop = 0; return d
}
const on = (r: ParentNode, q: string, f: (e: Event) => void) => r.querySelectorAll<HTMLElement>(q).forEach(b => (b.onclick = f))
function pause() {
  paused = true; audio.engine(false)
  const d = dialog(`<h2>${esc(level.name)}</h2><p>${esc(level.tip)}</p><div class="col"><button class="go" data-x="go">Keep going</button><button data-x="re">Start over</button><button data-x="set">Settings</button><button data-x="jobs">All jobs</button></div>`, () => { paused = false })
  on(d, '[data-x=go]', () => { d.remove(); paused = false; el.wheel.focus() }); on(d, '[data-x=re]', () => start(level)); on(d, '[data-x=set]', () => settings()); on(d, '[data-x=jobs]', () => { d.remove(); jobs() })
}
const NAMES = [['Parked', 'It\'s in the spot'], ['Clean', 'Touched nothing'], ['Smooth', 'Few pull-ups'], ['Mirrors', 'Done from the cab']]
function result() {
  if (!ses?.done || mode !== 'play') return
  const s = ses, st = s.stamps(), got = [st.parked, st.clean, st.smooth, st.mirrors].map(Number) as [number, number, number, number]
  if (!level.custom) { const was = save.stamps[level.id] ?? [0, 0, 0, 0]; save.stamps[level.id] = got.map((g, i) => Math.max(g, was[i])) as typeof got; persist() }
  audio.sfx('bell'); got.forEach((g, i) => g && setTimeout(() => audio.sfx('stamp'), 100 + i * 130))
  const i = LEVELS.indexOf(level), last = level.id === 'last-load', nxt = level.custom ? null : LEVELS[i + 1]
  const d = dialog(`<h2>${st.clean ? 'Set the brake. That\'s parked.' : 'Parked, with a mark or two.'}</h2>
<div class="stamps">${NAMES.map(([a, b], k) => `<div class="${got[k] ? 'on' : ''}" style="--i:${k}">${a}<small>${got[k] ? b : k === 3 ? 'Stay in the cab' : k === 2 ? `${level.pulls} or fewer pull-ups` : 'Touch nothing'}</small></div>`).join('')}</div>
<p class="facts"><span><b>${s.touches}</b> touches</span><span><b>${s.pulls}</b> pull-ups</span><span><b>${Math.round((s.maxFold * 180) / Math.PI)}°</b> deepest fold</span></p><p>${s.advice()}</p>
<div class="col"><button class="go" data-x="next">${last ? 'Finish the shift' : nxt ? `Next: ${esc(nxt.name)}` : 'Do it again'}</button><div class="rowb"><button data-x="re">Again</button><button data-x="back">Watch it back</button><button data-x="send">Copy link to this ${level.custom ? 'spot' : 'job'}</button><button data-x="jobs">${level.custom ? 'Change the spot' : 'All jobs'}</button></div></div>`, () => (level.custom ? own() : jobs()))
  on(d, '[data-x=next]', () => { if (last) { d.remove(); ending() } else start(nxt ?? level) }); on(d, '[data-x=re]', () => start(level))
  on(d, '[data-x=back]', () => { d.remove(); showFilm(s.frames, s.rig, () => { film = null; mode = 'play'; ses = s; tools(); result() }, true) })
  on(d, '[data-x=send]', e => copy(e.currentTarget as HTMLElement, location.href)); on(d, '[data-x=jobs]', () => { d.remove(); if (level.custom) own(); else jobs() })
}
async function copy(b: HTMLElement, url: string) {
  try { await navigator.clipboard.writeText(url); b.textContent = 'Link copied' } catch { prompt_(b, url) }
}
function prompt_(b: HTMLElement, url: string) { const i = document.createElement('input'); i.type = 'text'; i.readOnly = true; i.value = url; i.setAttribute('aria-label', 'Link'); b.replaceWith(i); i.select() }
function settings(done: () => void = () => {}) {
  const pct = (v: number) => `${Math.round(v * 100)}%`
  const chk = (k: 'calm' | 'captions' | 'center' | 'hand' | 'slow' | 'metric', t: string) => `<label class="check"><input type="checkbox" data-c="${k}" ${set[k] ? 'checked' : ''}><span>${t}</span></label>`
  const d = dialog(`<h2>Settings</h2>
<label class="field"><span>Music <output>${pct(set.music)}</output></span><input type="range" min="0" max="1" step=".05" value="${set.music}" data-r="music"></label>
<label class="field"><span>Truck and other sounds <output>${pct(set.sfx)}</output></span><input type="range" min="0" max="1" step=".05" value="${set.sfx}" data-r="sfx"></label>
<label class="field"><span>Text size <output>${pct(set.text)}</output></span><input type="range" min="1" max="1.5" step=".1" value="${set.text}" data-r="text"></label>
<div>${chk('slow', 'Slower driving')}${chk('center', 'Wheel returns to center when released')}${chk('hand', 'In reverse, steer keys move the bottom of the wheel')}${chk('calm', 'Reduce motion')}${chk('captions', 'Captions for sounds')}${chk('metric', 'Use meters')}</div>
<h3>Keys</h3><div class="keys">${ACTIONS.map(([a, n]) => `<span>${n}</span><button data-k="${a}" aria-label="Change key for ${n}">${set.keys[a].map(keyName).join(' or ') || 'None'}</button>`).join('')}</div>
<p class="small">A game controller works too: left stick steers, triggers drive.</p>
<div class="rowb"><button class="go" data-x="ok">Done</button><button data-x="reset">Reset keys</button></div>`, () => { finish() })
  const finish = () => { persist(); apply(); if (mode === 'play') tools(); done() }
  d.querySelectorAll<HTMLInputElement>('[data-r]').forEach(i => (i.oninput = () => { set[i.dataset.r as 'music'] = Number(i.value); $('output', i.parentElement!).textContent = pct(Number(i.value)); apply() }))
  d.querySelectorAll<HTMLInputElement>('[data-c]').forEach(i => (i.onchange = () => { set[i.dataset.c as 'calm'] = i.checked; apply() }))
  const names = () => d.querySelectorAll<HTMLButtonElement>('[data-k]').forEach(b => (b.textContent = set.keys[b.dataset.k as Action].map(keyName).join(' or ') || 'None'))
  on(d, '[data-k]', e => { const b = e.currentTarget as HTMLElement; names(); b.textContent = 'Press a key'; listen = { a: b.dataset.k as Action, done: names } })
  on(d, '[data-x=reset]', () => { set.keys = structuredClone(KEYS); names() }); on(d, '[data-x=ok]', () => { listen = null; d.remove(); finish() })
}
function apply() {
  document.documentElement.style.setProperty('--text', String(set.text)); document.documentElement.classList.toggle('calm', set.calm)
  world.calm = set.calm; audio.volumes(); pace()
  requestAnimationFrame(measure)
}
function sheet(cls: string, html: string) {
  document.querySelectorAll('dialog').forEach(d => d.remove()); hud.hidden = true; ses = null; film = null; paused = false; audio.engine(false); letGo()
  screen_.innerHTML = `<section class="sheet ${cls}">${html}</section>`
  screen_.onclick = e => { if ((e.target as HTMLElement).closest('button')) audio.sfx('click') }
  ;($('.go', screen_) ?? $('button', screen_))?.focus({ preventScroll: true }); measure()
}
/** A job driving itself behind the menus. */
function backdrop(l: Level) {
  const same = level === l && lastP && film?.own === false && mode === 'title'
  mode = 'title'; level = l; world.view = over = 'over'; world.zoom = 1; world.calm = set.calm
  if (!same) world.load(l, portrait())
  film = { f: demoFrames(l)!, at: 0, rig: rigOf(l), play: true, back: () => {}, own: false }; lastP = film.f[0]; world.pose(lastP, film.rig, 0); audio.place(l.area)
}
const nextJob = () => LEVELS.find(l => !save.stamps[l.id]) ?? LEVELS[0]
const byId = (id: string) => LEVELS.find(l => l.id === id)!
function title() {
  const n = nextJob(), begun = Object.keys(save.stamps).length
  sheet('title', `<h1>Sightside</h1><div class="stripes"></div><p class="lead">Learn to back up a trailer, without a trailer.</p>
<button class="go big" data-x="go">${begun ? `Next job: ${esc(n.name)}` : 'Start backing'}</button>
<div class="quick"><p>Or go straight to what you drive:</p><div class="rowb"><button data-j="the-corner">Utility trailer</button><button data-j="site-4">Camper</button><button data-j="empty-ramp">Boat</button><button data-j="range-alley">Semi, alley dock</button></div></div>
<div class="rowb"><button data-x="own">Build your own spot</button><button data-x="jobs">All ${LEVELS.length} jobs</button><button data-x="set">Settings</button></div>
<p class="small">Free. No account, no ads. A practice game, not driving instruction: real rigs, real lots and a real spotter still come next.</p>
<p class="small"><a href="${ISSUES}" target="_blank" rel="noopener">What's still annoying about this?</a></p>`)
  backdrop(byId('site-4')); measure(); history.replaceState(null, '', location.pathname)
  on(screen_, '[data-x=go]', () => start(n)); on(screen_, '[data-j]', e => start(byId((e.currentTarget as HTMLElement).dataset.j!)))
  on(screen_, '[data-x=own]', () => own()); on(screen_, '[data-x=jobs]', jobs); on(screen_, '[data-x=set]', () => settings())
}
function jobs() {
  let n = 0
  const got = Object.values(save.stamps).flat().reduce((a, b) => a + b, 0)
  sheet('', `<div class="top"><h1>Jobs</h1><button data-x="home">Back</button></div><p>Nothing is locked. ${got} of ${LEVELS.length * 4} stamps: <b>P</b>arked, <b>C</b>lean, <b>S</b>mooth, <b>M</b>irrors.</p>
<button data-x="own">Build your own spot</button>
${AREAS.map(a => `<h2 class="place">${a.name}</h2><p>${a.rig}. ${a.about}</p><ol class="jobs">${LEVELS.filter(l => l.area === a.id).map(l => { const s = save.stamps[l.id] ?? [0, 0, 0, 0]; return `<li><button data-j="${l.id}"><span class="n">${++n}</span><b>${esc(l.name)}</b><span class="marks" aria-label="${s.reduce((x, y) => x + y, 0)} of 4 stamps">${['P', 'C', 'S', 'M'].map((c, i) => `<i class="${s[i] ? 'on' : ''}" aria-hidden="true">${c}</i>`).join('')}</span></button></li>` }).join('')}</ol>`).join('')}
<p class="small">The Range uses CDL-style layouts for practice. Lanes and scoring differ by state, and this is not affiliated with any licensing agency.</p>
${save.ended ? '<button data-x="end">Odell\'s last note</button>' : ''}`)
  backdrop(byId('site-4')); measure(); history.replaceState(null, '', location.pathname)
  on(screen_, '[data-j]', e => start(byId((e.currentTarget as HTMLElement).dataset.j!))); on(screen_, '[data-x=home]', title); on(screen_, '[data-x=own]', () => own()); on(screen_, '[data-x=end]', ending)
  $(`[data-j="${nextJob().id}"]`, screen_)?.focus({ preventScroll: true })
}
function own() {
  const o = ownNow
  const seg = (k: keyof Own, t: string, list: [string, string][]) => `<fieldset><legend>${t}</legend><div class="seg">${list.map(([v, n]) => `<label><input type="radio" name="${k}" value="${v}" ${String(o[k]) === v ? 'checked' : ''}><span>${n}</span></label>`).join('')}</div></fieldset>`
  sheet('own', `<div class="top"><h1>Your spot</h1><button data-x="home">Back</button></div><p>Measure the real one, or guess. Then practice it before you're in it.</p>
<div class="note" role="status"></div><div class="rowb"><button class="go" data-x="go">Drive it</button><button data-x="link">Copy link</button></div>
${seg('rig', 'What are you backing?', Object.values(RIGS).map(r => [r.id, r.name]))}
${seg('side', 'Which side is it on?', [['sight', 'Driver side'], ['blind', 'Passenger side']])}
<label class="field"><span>Width of the spot <output data-o="w"></output></span><input type="range" name="w" min="2.4" max="6" step=".1" value="${o.w}"></label>
<label class="field"><span>Room in front, to the far side <output data-o="road"></output></span><input type="range" name="road" min="4" max="30" step=".5" value="${o.road}"></label>
<label class="field"><span>Angle to the road <output data-o="angle"></output></span><input type="range" name="angle" min="30" max="90" step="5" value="${o.angle}"></label>
${seg('sides', 'What\'s beside it?', [['open', 'Nothing'], ['car', 'Parked cars'], ['wall', 'Walls'], ['tree', 'Trees']])}
${seg('across', 'Far side of the road', [['true', 'Fence or wall'], ['false', 'Open']])}
<label class="field"><span>Name</span><input type="text" name="name" maxlength="40" value="${esc(o.name)}"></label>`)
  mode = 'own'; world.view = over = 'over'; world.zoom = 1
  const box = $('.note', screen_), go = $<HTMLButtonElement>('[data-x=go]', screen_)
  let l: Level
  const show = () => {
    for (const k of ['w', 'road'] as const) $(`[data-o=${k}]`, screen_).textContent = unit(ownNow[k])
    $('[data-o=angle]', screen_).textContent = `${ownNow.angle}°`
    l = ownLevel(ownNow); level = l; world.load(l, portrait()); lastP = plan(l).start; world.pose(lastP, RIGS[ownNow.rig], 0)
    const room = ownNow.w - RIGS[ownNow.rig].tw
    go.disabled = room < 0.25
    box.textContent = room < 0.25 ? `Too narrow. This trailer is ${unit(RIGS[ownNow.rig].tw)} wide.` : ownTight(l) ? 'Tight. We couldn\'t find a way in without pull-ups, so expect to work it in.' : `It fits in one move, with ${unit(room / 2)} on each side.`
    save.own = ownNow; persist(); measure()
  }
  let t = 0
  $('.sheet', screen_).oninput = e => {
    const i = e.target as HTMLInputElement, k = i.name as keyof Own
    ownNow = { ...ownNow, [k]: ['w', 'road', 'angle'].includes(k) ? Number(i.value) : k === 'across' ? i.value === 'true' : i.value } as Own
    if (k === 'w' || k === 'road') $(`[data-o=${k}]`, screen_).textContent = unit(ownNow[k]); if (k === 'angle') $('[data-o=angle]', screen_).textContent = `${ownNow.angle}°`
    clearTimeout(t); t = window.setTimeout(show, k === 'name' ? 400 : 130)
  }
  show(); history.replaceState(null, '', location.pathname)
  on(screen_, '[data-x=home]', title); on(screen_, '[data-x=go]', () => { clearTimeout(t); show(); start(l) }); on(screen_, '[data-x=link]', e => copy(e.currentTarget as HTMLElement, `${location.origin}/?spot=${encodeOwn(ownNow)}`))
}
function ending() {
  save.ended = true; persist()
  const s = Object.values(save.stamps), done = s.length, m = s.filter(q => q[3]).length
  sheet('title end', `<h1>Good night, driver</h1><div class="stripes"></div>
<p>The light over the door goes green. It's ten to six and the sky has started.</p>
<p><b>Odell:</b> That's the last one on the board. I kept waiting for you to call and ask me something. You didn't.</p>
<p><b>Odell:</b> Truck's yours if you want her. Keys are where they always are. When some kid folds one up in front of everybody, get out and walk back there and stand where they can see you.</p>
<p>${done} of ${LEVELS.length} jobs parked. ${m} from the mirrors alone.</p>
<div class="rowb"><button class="go" data-x="jobs">${m < LEVELS.length ? 'Go back for the mirrors' : 'All jobs'}</button><button data-x="own">Build your own spot</button></div>
<p class="small">Next, try it in an empty lot with a real trailer and a real spotter.</p>`)
  backdrop(byId('after-dark')); measure(); on(screen_, '[data-x=jobs]', jobs); on(screen_, '[data-x=own]', () => own())
}

// ---------- loop
let prev = 0, acc = 0, slowSum = 0, slowN = 0
function loop(now: number) {
  requestAnimationFrame(loop)
  const dt = Math.min(0.1, (now - prev) / 1000 || 0.016); prev = now
  gamepad()
  if (mode === 'play') { acc += dt; let n = 0; while (acc >= STEP && n++ < 8) { tick(); acc -= STEP } if (n >= 8) acc = 0 }
  if (film) {
    if (film.play) { film.at += dt * 20 * (mode === 'demo' ? 1.35 : 1); if (film.at >= film.f.length - 1) { if (mode === 'title') { if (film.at > film.f.length + 40) { film.at = 0; world.clearTrail() } } else { film.at = film.f.length - 1; film.play = false; $('[data-f=play]').textContent = 'Play again' } } }
    if (mode === 'demo') { explain(); el.scrub.value = String((film.at / (film.f.length - 1)) * 1000) }
  }
  const p = film ? filmPose() : (ses?.p ?? lastP), r = film?.rig ?? ses?.rig ?? rigOf(level)
  if (p) {
    const m = lastP ? (p.x - lastP.x) * Math.cos(p.h) + (p.y - lastP.y) * Math.sin(p.h) : 0
    world.pose(p, r, Math.abs(m) < 2 ? m : 0); lastP = p
    if (mode === 'play' && !paused && ses) audio.engine(!ses.done, semi(), ses.v, held.has('reverse') || held.has('forward') || pedal.r || pedal.f || padGas ? 1 : 0)
    else audio.engine(false)
  }
  if (!hud.hidden) frameHud(now)
  world.things(ses, film ? null : level.spotter && moved ? hint : null, paused ? 0 : dt)
  world.render(W, H, free, mir, dt)
  if (document.visibilityState === 'visible' && dt < 0.1) { slowSum += dt * 1000; if (++slowN === 90) { if (world.pace(slowSum / 90)) resize(); slowSum = slowN = 0 } }
}

async function boot() {
  await Promise.race([Promise.all([document.fonts.load('40px Shrikhand'), document.fonts.load('700 40px "Barlow Semi Condensed"')]), new Promise(r => setTimeout(r, 2500))]).catch(() => {})
  apply(); resize()
  const q = new URLSearchParams(location.search), job = LEVELS.find(l => l.id === q.get('job')), spot = decodeOwn(q.get('spot') ?? '')
  if (spot) { ownNow = spot; start(ownLevel(spot)) } else if (job) start(job); else title()
  requestAnimationFrame(loop)
}
void boot()
// Test hook: lets the browser tests read state and drive.
Object.assign(window, { __s: { get ses() { return ses }, get mode() { return mode }, start: (id: string) => start(byId(id)), auto: () => autoDrive(ses!, 400, 0), audio, LEVELS, world, get slow() { return world.renderer.info } } })
