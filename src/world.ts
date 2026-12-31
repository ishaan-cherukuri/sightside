import * as THREE from 'three'
import type { Level } from './levels'
import { plan } from './levels'
import { C, Kit, matte, mover, person, sign, solidKit, towModel, trailerModel, type Person, type TowModel } from './models'
import type { Hint, Session } from './session'
import { axlePt, hitchPt, towBox, trailerBox, corners, type Pose, type Pt, type Rig } from './sim'

export type View = 'over' | 'cab' | 'look'
export interface Rect { x: number; y: number; w: number; h: number }
const PITCH = 1.17
const SKY: Record<string, { sky: number; hemi: number; ground: number; sun: number; si: number; hi: number }> = {
  day: { sky: 0xa9cdd3, hemi: 0xdff0f0, ground: 0x8a8f74, sun: 0xfff1d2, si: 2.5, hi: 1.7 },
  dusk: { sky: 0xd79a72, hemi: 0xb7a3b8, ground: 0x5a5548, sun: 0xffc596, si: 1.8, hi: 1.25 },
  night: { sky: 0x1b2d3b, hemi: 0x6d8ba0, ground: 0x25302f, sun: 0xa9c4e6, si: 1, hi: 1.75 },
}
const rng = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647)

export class World {
  renderer: THREE.WebGLRenderer
  scene = new THREE.Scene()
  cam = new THREE.PerspectiveCamera(32, 1, 0.12, 700)
  view: View = 'over'
  zoom = 1
  calm = false
  trauma = 0
  private mirrors: { cam: THREE.PerspectiveCamera; rt: THREE.WebGLRenderTarget; quad: THREE.Mesh; side: number }[] = []
  private flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  private root = new THREE.Group()
  private rigRoot = new THREE.Group()
  private tow!: TowModel
  private trailer!: { group: THREE.Group; axles: THREE.Group }
  private hitchAxles = 0
  private hemi = new THREE.HemisphereLight()
  private sun = new THREE.DirectionalLight()
  private rear = new THREE.SpotLight(0xfff0d0, 0, 26, 0.75, 0.7, 1.2)
  private level!: Level
  private rig!: Rig
  private spotter?: Person
  private movers: THREE.Group[] = []
  private cones: { g: THREE.Object3D; v: number; dir: number }[] = []
  private spotMat = new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 })
  private trail!: THREE.InstancedMesh
  private trailN = 0
  private trailAt: Pt = [1e9, 0]
  private pathDots?: THREE.InstancedMesh
  private rain?: THREE.LineSegments
  private dust!: THREE.InstancedMesh
  private puffs: { x: number; y: number; z: number; t: number; s: number }[] = []
  private water?: THREE.Mesh
  private roll = 0
  private smooth = { x: 0, z: 0, d: 40, az: 0, pitch: PITCH, on: false }
  private az = 0
  private ratio = 1
  private slow = 0
  private frame = 0
  private t = 0

  constructor(canvas: HTMLCanvasElement) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.autoUpdate = false
    this.renderer.toneMapping = THREE.NeutralToneMapping
    this.ratio = Math.min(devicePixelRatio, 2)
    this.sun.castShadow = true
    this.sun.shadow.mapSize.set(2048, 2048)
    this.sun.shadow.bias = -0.0006; this.sun.shadow.normalBias = 0.04
    for (const side of [-1, 1]) {
      const rt = new THREE.WebGLRenderTarget(320, 420, { samples: 4, type: THREE.HalfFloatType })
      const g = new THREE.PlaneGeometry(2, 2), uv = g.attributes.uv
      for (let i = 0; i < uv.count; i++) uv.setX(i, 1 - uv.getX(i)) // a mirror flips left and right
      this.mirrors.push({ cam: new THREE.PerspectiveCamera(38, 0.76, 0.1, 160), rt, quad: new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: rt.texture, depthTest: false })), side })
    }
    this.scene.add(this.root, this.rigRoot, this.hemi, this.sun, this.sun.target)
  }
  size(w: number, h: number) {
    this.renderer.setPixelRatio(this.ratio)
    this.renderer.setSize(w, h, false)
    this.cam.aspect = w / h
  }
  private height(y: number) { return this.level.area === 'ramp' && y < 8 ? -(8 - y) * 0.11 * Math.min(1, (8 - y) / 4) : 0 }

  load(level: Level, portrait: boolean) {
    this.level = level
    this.root.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh || (o as THREE.LineSegments).isLineSegments) { m.geometry.dispose(); for (const q of [m.material].flat()) { (q as THREE.MeshLambertMaterial).map?.dispose(); if (q !== this.spotMat) q.dispose() } } })
    this.root.clear(); this.movers = []; this.cones = []; this.spotter = undefined; this.pathDots = undefined; this.rain = undefined; this.water = undefined; this.puffs = []
    const p = plan(level), start = p.start
    this.frameJob(portrait)
    this.smooth.on = false
    const time = level.night ? 'night' : level.dusk ? 'dusk' : 'day', s = SKY[time]
    this.scene.background = new THREE.Color(s.sky)
    this.scene.fog = new THREE.Fog(s.sky, 70, 230)
    this.hemi.color.set(s.hemi); this.hemi.groundColor.set(s.ground); this.hemi.intensity = s.hi
    this.sun.color.set(s.sun); this.sun.intensity = s.si
    this.ground(level, start)
    const k = new Kit(), rnd = rng(level.id.length * 7919 + 13)
    level.solids.forEach((o, i) => {
      if (o.k === 'dock') { this.dock(k, o.y + o.w / 2); return }
      const kit = solidKit(o.k, o.w, o.l, i + level.id.length)
      k.add(kit, o.x, o.k === 'pier' ? -0.75 : this.height(o.y), -o.y, o.a)
    })
    this.scenery(k, level, rnd)
    const clear = matte(); clear.transparent = true; clear.opacity = 0.42; clear.depthWrite = false
    const g = k.build({ 0: matte(), 1: matte(), 2: clear })
    this.root.add(g)
    for (const [x, y] of level.cones) {
      const c = new Kit().cyl(0, 0.36, 0, 0.17, 0.68, C.orange, { r2: 0.03, n: 12 }).cyl(0, 0.4, 0, 0.125, 0.14, C.paper, { r2: 0.095, n: 12 }).box(0, 0.03, 0, 0.42, 0.06, 0.42, C.dark).build(matte())
      c.position.set(x, 0, -y); this.root.add(c); this.cones.push({ g: c, v: 0, dir: 0 })
    }
    for (const h of level.hazards ?? []) { const m = mover(h.k); this.root.add(m); this.movers.push(m) }
    if (level.spotter) {
      const q = person(C.rust, { vest: true, light: level.dusk }), sp = level.spot, c = Math.cos(sp.a), n = Math.sin(sp.a)
      // Behind the spot on the driver's side, where a mirror can find her.
      const i = -sp.l / 2 - 1.4, j = sp.w / 2 + 0.2
      q.group.position.set(sp.x + i * c - j * n, 0, -(sp.y + i * n + j * c)); q.group.rotation.y = sp.a
      this.root.add(q.group); this.spotter = q
    }
    this.spotMark(level)
    this.trail = new THREE.InstancedMesh(new THREE.CircleGeometry(0.09, 6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: level.night ? 0x9fb0b4 : 0x30393b, transparent: true, opacity: 0.5, depthWrite: false }), 1400)
    this.trail.count = 0; this.trail.frustumCulled = false; this.trailN = 0; this.trailAt = [1e9, 0]; this.root.add(this.trail)
    this.dust = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.3, 1), new THREE.MeshLambertMaterial({ color: level.area === 'ramp' || level.rain ? 0xdfeaea : 0xcdbf9f, transparent: true, opacity: 0.35, depthWrite: false }), 40)
    this.dust.count = 0; this.dust.frustumCulled = false; this.root.add(this.dust)
    if (level.rain) {
      const a = new Float32Array(900 * 6)
      for (let i = 0; i < 900; i++) { const x = (rnd() - 0.5) * 44, y = rnd() * 16, z = (rnd() - 0.5) * 44; a.set([x, y, z, x + 0.05, y + 0.6, z], i * 6) }
      const b = new THREE.BufferGeometry(); b.setAttribute('position', new THREE.BufferAttribute(a, 3))
      this.rain = new THREE.LineSegments(b, new THREE.LineBasicMaterial({ color: 0xb9d3df, transparent: true, opacity: 0.45 })); this.rain.frustumCulled = false; this.root.add(this.rain)
    }
    this.renderer.shadowMap.needsUpdate = true
  }
  frameJob(portrait: boolean) {
    // On a tall screen, turn the map so the truck starts out pointing up.
    const h = plan(this.level).start.h
    this.az = portrait ? Math.round((h - Math.PI / 2) / (Math.PI / 2)) * (Math.PI / 2) : 0
    this.smooth.on = false
  }
  setRig(r: Rig) {
    if (this.rig?.id !== r.id || !this.tow) {
      this.rigRoot.traverse(o => { const m = o as THREE.Mesh; if (m.isMesh) m.geometry.dispose() }); this.rigRoot.clear()
      this.tow = towModel(r); this.trailer = trailerModel(r); this.hitchAxles = r.len
      this.rear.target.position.set(-r.len - 9, 0, 0); this.rear.position.set(-r.len - r.rear + 0.1, 2.2, 0)
      this.trailer.group.add(this.rear, this.rear.target)
      this.rigRoot.add(this.tow.group, this.trailer.group)
      for (const m of this.mirrors) {
        const v = this.tow.mirror
        m.cam.position.set(v.x - 0.12, v.y, m.side * (v.z + 0.02))
        m.cam.fov = r.truck === 'semi' ? 34 : 38
        m.cam.rotation.order = 'YXZ'
        m.cam.rotation.set(r.truck === 'semi' ? -0.15 : -0.13, Math.PI / 2 + m.side * (r.truck === 'semi' ? 0.1 : 0.12), 0)
        m.cam.layers.set(0); m.cam.layers.enable(1)
        this.tow.group.add(m.cam)
      }
    }
    this.rig = r
    this.rear.intensity = this.level.night || this.level.dusk ? 60 : 0
  }

  private spotMark(l: Level) {
    const s = l.spot, c = document.createElement('canvas'), px = 40
    c.width = Math.round(s.l * px); c.height = Math.round(s.w * px)
    const g = c.getContext('2d')!
    g.strokeStyle = 'rgba(255,199,44,.34)'; g.lineWidth = 11
    for (let x = -c.height; x < c.width; x += 44) { g.beginPath(); g.moveTo(x, c.height); g.lineTo(x + c.height, 0); g.stroke() }
    g.strokeStyle = '#FFC72C'; g.lineWidth = 12; g.strokeRect(6, 6, c.width - 12, c.height - 12)
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
    this.spotMat.map = t; this.spotMat.color.set(0xffffff); this.spotMat.needsUpdate = true
    const m = new THREE.Mesh(new THREE.PlaneGeometry(s.l, s.w, 12, 1).rotateX(-Math.PI / 2), this.spotMat)
    m.rotation.y = s.a; m.position.set(s.x, 0.03, -s.y); m.renderOrder = 2
    if (l.area === 'ramp') { // drape along the slope
      const p = m.geometry.attributes.position
      for (let i = 0; i < p.count; i++) p.setY(i, Math.max(this.height(s.y + p.getX(i)), -0.92))
      p.needsUpdate = true
    }
    this.root.add(m)
  }

  private ground(l: Level, start: Pose) {
    const cx = (start.x + l.spot.x) / 2, cy = (start.y + l.spot.y) / 2, S = Math.max(90, Math.abs(start.x) + 60, Math.abs(start.y) + 60)
    const N = 2048, c = document.createElement('canvas'); c.width = c.height = N
    const g = c.getContext('2d')!, k = N / S, X = (x: number) => (x - cx) * k + N / 2, Y = (y: number) => N / 2 - (y - cy) * k
    const rect = (x0: number, y0: number, x1: number, y1: number, col: string) => { g.fillStyle = col; g.fillRect(X(x0), Y(y1), (x1 - x0) * k, (y1 - y0) * k) }
    const base = { drivein: '#b8a986', camp: '#6f8a55', ramp: '#8a9a62', range: '#5d6566', docks: '#71777a' }[l.area]
    g.fillStyle = base; g.fillRect(0, 0, N, N)
    const rnd = rng(99), ry = l.out[l.out.length - 1][1]
    const speck = (n: number, cols: string[], test?: (x: number, y: number) => boolean) => {
      for (let i = 0; i < n; i++) { const x = rnd() * N, y = rnd() * N; if (test && !test((x - N / 2) / k + cx, (N / 2 - y) / k + cy)) continue; g.fillStyle = cols[(rnd() * cols.length) | 0]; const q = 1 + rnd() * 3; g.fillRect(x, y, q, q) }
    }
    const pad = (w: number, len: number, col: string) => { g.save(); g.translate(X(l.spot.x), Y(l.spot.y)); g.rotate(-l.spot.a); g.fillStyle = col; g.beginPath(); g.roundRect((-len / 2) * k, (-w / 2) * k, len * k, w * k, 0.8 * k); g.fill(); g.restore() }
    if (l.area === 'drivein') {
      g.strokeStyle = 'rgba(150,134,98,.55)'; g.lineWidth = 2.4 * k
      for (let y = -40; y < 70; y += 9) { g.beginPath(); g.moveTo(0, Y(y)); g.quadraticCurveTo(N / 2, Y(y + 3), N, Y(y)); g.stroke() }
      speck(26000, ['#a5946d', '#cdbf9d', '#978863', '#c2b38f'])
    } else if (l.area === 'camp') {
      speck(24000, ['#5f7a49', '#7d9760', '#668350', '#86a068'])
      rect(cx - S, ry - 3.6, cx + S, ry + 3.6, '#b3a58a')
      pad(l.spot.w + 1.4, l.spot.l + 1, '#aa9c80')
      g.save(); g.translate(X(l.spot.x), Y(l.spot.y)); g.rotate(-l.spot.a); g.fillStyle = '#aa9c80'; g.fillRect(0, (-(l.spot.w + 1.4) / 2) * k, (ry / Math.max(0.5, Math.sin(l.spot.a))) * k, (l.spot.w + 1.4) * k); g.restore()
      speck(14000, ['#9d8f73', '#c4b799', '#8f8268'], (x, y) => Math.abs(y - ry) < 3.5 || (Math.abs((x - l.spot.x) * Math.sin(l.spot.a) - (y - l.spot.y) * Math.cos(l.spot.a)) < l.spot.w / 2 + 0.6 && y < ry && y > -4))
    } else if (l.area === 'ramp') {
      speck(20000, ['#7a8a55', '#98a86f', '#a49b6d'])
      const n = l.solids.filter(q => q.k === 'pier').map(q => Math.abs(q.x)), w = Math.max(...n)
      if (l.id === 'the-dogleg') { g.strokeStyle = '#8f938d'; g.lineWidth = 8 * k; g.lineJoin = 'round'; g.beginPath(); g.moveTo(X(0), Y(-14)); for (const q of [[0, 8], [4.4, 16.5], [4.4, 21], [-1, 30], [-1, 60]]) g.lineTo(X(q[0]), Y(q[1])); g.stroke() }
      else { rect(-w - 0.5, -20, w + 0.5, 13, '#a3a69d'); rect(cx - S, 11.5, cx + S, cy + S, '#626a6b'); g.fillStyle = '#e9e6d8'; for (let x = -60; x < 60; x += 3.4) if (Math.abs(x) > w + 2) g.fillRect(X(x), Y(15.8), 0.12 * k, 4.2 * k) }
      g.strokeStyle = 'rgba(70,76,74,.35)'; g.lineWidth = 0.06 * k; for (let y = -16; y < 11; y += 0.7) { g.beginPath(); g.moveTo(X(-w), Y(y)); g.lineTo(X(w), Y(y)); g.stroke() }
    } else if (l.area === 'range') {
      speck(30000, ['#555d5e', '#677071', '#4f5758', '#6d7677'])
      g.strokeStyle = 'rgba(40,46,47,.5)'; g.lineWidth = 0.08 * k
      for (let i = 0; i < 16; i++) { g.beginPath(); let x = rnd() * N, y = rnd() * N; g.moveTo(x, y); for (let j = 0; j < 9; j++) g.lineTo((x += (rnd() - 0.5) * 130), (y += (rnd() - 0.5) * 130)); g.stroke() }
    } else {
      speck(22000, ['#696f72', '#7b8184', '#656b6e'])
      g.strokeStyle = 'rgba(45,52,55,.5)'; g.lineWidth = 0.07 * k
      for (let q = -90; q < 130; q += 6) { g.beginPath(); g.moveTo(X(q), 0); g.lineTo(X(q), N); g.moveTo(0, Y(q)); g.lineTo(N, Y(q)); g.stroke() }
      g.fillStyle = '#e8c04a'; for (let x = -63; x < 64; x += 4.2) if (Math.abs(x) > 3) g.fillRect(X(x + 2.1) - 0.06 * k, Y(8.6), 0.12 * k, 16.6 * k)
    }
    g.lineWidth = 0.13 * k; g.strokeStyle = l.area === 'docks' ? '#FFC72C' : '#f3f1e7'
    for (const [a, b] of l.lines) { g.beginPath(); g.moveTo(X(a[0]), Y(a[1])); g.lineTo(X(b[0]), Y(b[1])); g.stroke() }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = this.renderer.capabilities.getMaxAnisotropy()
    const geo = new THREE.PlaneGeometry(S, S, 1, l.area === 'ramp' ? 180 : 1).rotateX(-Math.PI / 2)
    if (l.area === 'ramp') { const p = geo.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, this.height(cy - p.getZ(i))); geo.computeVertexNormals() }
    const m = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: t })); m.position.set(cx, 0, -cy); m.receiveShadow = true
    this.root.add(m)
    const far = new THREE.Mesh(new THREE.PlaneGeometry(700, 700).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: base })); far.position.set(0, l.area === 'ramp' ? -6 : -0.06, 0); this.root.add(far)
    if (l.area === 'ramp') {
      far.geometry.dispose(); far.geometry = new THREE.PlaneGeometry(700, 350).rotateX(-Math.PI / 2); far.position.set(0, -0.06, -(8 + 175))
      this.water = new THREE.Mesh(new THREE.PlaneGeometry(400, 160, 60, 24).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: l.dusk ? 0x6d6f86 : 0x4f97a3, roughness: 0.25, transparent: true, opacity: 0.86, flatShading: true }))
      this.water.position.set(0, -0.95, 80); this.water.receiveShadow = true; this.root.add(this.water)
    }
  }
  private dock(k: Kit, y: number) {
    // Platform and bumpers are always drawn; the building only from the cab, so it never covers the map.
    k.box(0, 0.6, -y + 3.5, 74, 1.2, 7, 0x8d9290)
    for (const x of [-12.6, -8.4, -4.3, 0, 4.3, 8.4, 12.6, 17, 21, -17, -21]) {
      k.box(x - 0.9, 1, -y - 0.06, 0.3, 0.5, 0.14, C.dark).box(x + 0.9, 1, -y - 0.06, 0.3, 0.5, 0.14, C.dark)
      k.box(x, 2.7, -y + 0.32, 2.7, 2.9, 0.1, 0xd9d6c8, { layer: 1 }).box(x, 4.35, -y + 0.1, 3.4, 0.5, 0.6, C.dark, { layer: 1 }).box(x - 1.5, 2.7, -y + 0.1, 0.45, 3, 0.6, C.dark, { layer: 1 }).box(x + 1.5, 2.7, -y + 0.1, 0.45, 3, 0.6, C.dark, { layer: 1 })
      k.box(x, 5.35, -y + 0.05, 0.5, 0.16, 0.3, 0xfff0c0, { layer: 1 })
    }
    k.box(0, 5, -y + 4, 74, 8.6, 7.2, 0x7c5a46, { layer: 1 }).box(0, 9.4, -y + 4, 75, 0.4, 7.8, C.dark, { layer: 1 })
    const s = sign('', 14, 2.4, { lines: ['SIGHTSIDE HAULING'], bg: '#0E3B35', fg: '#FFC72C', font: '700 1px "Barlow Semi Condensed"' })
    s.position.set(-24, 7, -y - 0.05 + 0.4); s.rotation.y = Math.PI; s.layers.set(1); this.root.add(s)
    for (const x of [-15, 0.01, 15]) { const p = new THREE.PointLight(0xffd9a0, 90, 34, 1.5); p.position.set(x, 6, -y - 5); this.root.add(p) }
  }

  private scenery(k: Kit, l: Level, rnd: () => number) {
    const p = plan(l), keep: Pt[] = [...p.demo.filter((_, i) => i % 40 === 0).map((q): Pt => [q.x, q.y]), ...p.ref, [l.spot.x, l.spot.y], ...(l.hazards ?? []).flatMap(h => h.path)]
    const free = (x: number, y: number, r: number) => keep.every(q => Math.hypot(q[0] - x, q[1] - y) > r) && l.solids.every(s => s.k === 'dock' || Math.hypot(s.x - x, s.y - y) > 2.6 + (s.l > 30 ? 0 : s.l / 2))
    const put = (kit: Kit, x: number, y: number, a = 0) => k.add(kit, x, this.height(y), -y, a)
    const tree = (x: number, y: number) => {
      const c = [C.leaf, C.leaf2, 0x35694a, 0x4b7a3c][(rnd() * 4) | 0], s = 0.85 + rnd() * 0.7, near = !free(x, y, 11)
      const t = new Kit().cyl(0, 1.2, 0, 0.24, 2.4, C.bark, { r2: 0.17, n: 7 })
      for (const [yy, r] of [[2.8, 1.8], [4.2, 1.35], [5.5, 0.85]]) if (near) t.cyl(0, yy * s, 0, r * s, 1.7 * s, c, { r2: 0.06, n: 8, layer: 1 }).cyl(0, yy * s, 0, r * s * 0.9, 1.7 * s, c, { r2: 0.06, n: 8, layer: 2 }); else t.cyl(0, yy * s, 0, r * s, 1.7 * s, c, { r2: 0.06, n: 8 })
      put(t, x, y)
    }
    const scatter = (n: number, r: number, f: (x: number, y: number) => void, ok?: (x: number, y: number) => boolean) => {
      for (let i = 0; i < n; i++) { const x = (rnd() - 0.5) * 130 + p.start.x / 2, y = (rnd() - 0.5) * 120 + p.start.y / 2; if (free(x, y, r) && (!ok || ok(x, y))) f(x, y) }
    }
    const people = (list: [number, number, number][], sit = true) => list.forEach(([x, y, a], i) => {
      const q = person([C.rust, C.teal, 0x3c6e8f, 0xc9b27a][i % 4], { sit }); q.group.position.set(x, this.height(y), -y); q.group.rotation.y = a; this.root.add(q.group)
    })
    if (l.area === 'drivein') {
      const south = -26
      k.box(0, 7, -south, 24, 12, 0.6, C.paper).box(0, 7, -south + 0.45, 25, 13, 0.3, C.dark)
      for (const x of [-10, -3.5, 3.5, 10]) k.box(x, 0.8, -south + 0.6, 0.5, 13, 0.5, C.steel)
      const s = sign('', 20, 8, { lines: ['Starlite', 'closed for the season'] }); s.position.set(0, 7.2, -south - 0.35); s.rotation.y = Math.PI; this.root.add(s)
      for (let y = -14; y < 50; y += 9) for (let x = -58; x <= 58; x += 6.4) if (free(x, y, 6.5)) put(solidKit('speaker', 0.4, 0.4, 0), x, y)
      const b = new Kit().box(0, 1.5, 0, 9, 3, 6, C.teal).box(0, 3.1, 0, 10, 0.25, 7, C.orange).box(0, 1.8, 3.01, 5, 1, 0.05, C.glass).box(0, 1.8, -3.01, 5, 1, 0.05, C.glass)
      for (const [x, y] of [[24, -10], [-26, -12], [30, 34]] as Pt[]) if (free(x, y, 13)) { put(b, x, y); break }
      scatter(110, 24, tree)
    } else if (l.area === 'camp') {
      const ry = l.out[l.out.length - 1][1]
      scatter(170, 8.4, tree, (_, y) => Math.abs(y - ry) > 6)
      for (const x of [-22, 21, -38, 38]) for (const y of [ry - 12, ry + 13]) if (free(x, y, 9)) {
        put(solidKit('camper', 2.5, 6.4, Math.abs(x)), x, y, Math.PI / 2); put(solidKit('fire', 1.2, 1.2, 0), x + 3.4, y + 1)
      }
      put(new Kit().cyl(0, 1.2, 0, 1.9, 2.3, C.orange, { r2: 0.08, n: 4 }), l.spot.x - 9.5, l.spot.y - 5.5)
      if (l.honk) people([[-7.4, 3.4, 0.2], [-7.6, 1.8, 0.1], [7.4, 3.2, 3], [7.6, 1.6, 3.1]])
    } else if (l.area === 'ramp') {
      scatter(130, 13, tree, (_, y) => y > 24)
      for (const [x, y, a] of [[-14, -14, 0.4], [16, -18, 2.4], [30, -9, 1], [-31, -20, 0.2]] as const) {
        const b = new Kit().box(0, 0.35, 0, 5, 0.6, 1.9, C.paper, { r: 0.3 }).box(0.3, 0.9, 0, 1.2, 0.8, 1.1, C.teal, { r: 0.12 }); k.add(b, x, -0.95, -y, a)
      }
      if (l.id !== 'the-dogleg') for (let i = 0; i < 12; i++) { const x = -54 + i * 10.2; if (free(x, 29, 8)) put(solidKit(i % 3 ? 'pickup' : 'car', 2, 5, i), x, 29, Math.PI / 2) }
      if (l.honk) people([[-6.4, 7.6, 0], [-6.6, 6.2, 0.2], [6.4, 6.4, 3.1]], false)
    } else if (l.area === 'range') {
      const o = new Kit().box(0, 1.6, 0, 11, 2.6, 3.2, C.paper).box(0, 2.95, 0, 11.4, 0.16, 3.6, C.steel).box(-2, 1.8, 1.62, 1.6, 0.9, 0.04, C.glass).box(2, 1.8, 1.62, 1.6, 0.9, 0.04, C.glass).box(4.4, 1.4, 1.62, 0.9, 2, 0.04, C.green)
      put(o, 26, -16); for (let i = 0; i < 5; i++) put(solidKit('car', 1.9, 4.5, i), 14 + i * 3, -24, Math.PI / 2)
      for (const x of [-24, -29]) put(solidKit('van', 2.55, 16.15, -x), x, -12, Math.PI / 2)
      for (let x = -70; x <= 70; x += 4) k.cyl(x, 1, 30, 0.05, 2, C.steel, { n: 6 }); k.box(0, 1.9, 30, 140, 0.06, 0.06, C.steel).box(0, 1, 30, 140, 0.04, 0.04, C.steel)
      scatter(120, 26, tree, (x, y) => y < -34 || Math.abs(x) > 52)
      people([[4.8, 1, Math.PI], [5.6, 2, Math.PI]].filter(q => free(q[0], q[1], 4)) as [number, number, number][], false)
    } else {
      for (const x of [-25, -33.6, 21, 29.4]) if (free(x, 0.1, 8)) put(solidKit('van', 2.55, 16.15, Math.abs(Math.round(x))), x, 0.1, Math.PI / 2)
      for (const [x, y] of [[-30, 42], [0, 44], [30, 42], [-30, 80], [28, 84]] as Pt[]) if (free(x, y, 5)) k.cyl(x, 4.5, -y, 0.14, 9, C.steel, { n: 8 }).box(x, 9, -y, 1.6, 0.18, 0.5, 0xfff0c0)
      for (let i = 0; i < 9; i++) { const x = -60 + i * 15, y = 52; if (free(x, y, 11)) put(solidKit('van', 2.55, 14, i), x, y, 0.05) }
      if (l.id === 'last-load') { const q = new THREE.PointLight(0xffd9a0, 120, 40, 1.5); q.position.set(-4, 8, -52); this.root.add(q) }
    }
  }

  showPath(on: boolean) {
    if (on && !this.pathDots) {
      const r = plan(this.level).ref.filter((_, i) => i % 3 === 0), m = new THREE.InstancedMesh(new THREE.CircleGeometry(0.17, 10).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: C.yellow, depthWrite: false, transparent: true, opacity: 0.9 }), r.length)
      r.forEach(([x, y], i) => m.setMatrixAt(i, new THREE.Matrix4().setPosition(x, Math.max(this.height(y), -0.9) + 0.05, -y)))
      m.frustumCulled = false; m.renderOrder = 3; this.pathDots = m; this.root.add(m)
    }
    if (this.pathDots) this.pathDots.visible = on
  }
  clearTrail() { this.trailN = 0; this.trail.count = 0; this.trailAt = [1e9, 0] }
  bump(k: number) { if (!this.calm) this.trauma = Math.min(1, this.trauma + k) }
  knock(i: number, p: Pose) { const c = this.cones[i]; if (c && !c.v) { c.v = 1; c.dir = p.t } }
  splash() { const [x, y] = axlePt(this.rig, this.last); for (let i = 0; i < 8; i++) this.puff(x + Math.cos(i) * 1.2, -0.8, -y + Math.sin(i) * 1.2) }
  private puff(x: number, y: number, z: number) { if (!this.calm && this.puffs.length < 40) this.puffs.push({ x, y, z, t: 0, s: 0.6 + Math.random() * 0.7 }) }
  private last!: Pose

  pose(p: Pose, r: Rig, moved: number) {
    this.setRig(r); this.last = p
    const [hx, hy] = hitchPt(r, p), [ax, ay] = axlePt(r, p)
    const fy = p.y + r.wb * Math.sin(p.h), h0 = this.height(p.y), hh = this.height(hy), ha = this.height(ay)
    const lift = r.truck === 'semi' ? 0 : 0.02
    this.tow.group.rotation.order = this.trailer.group.rotation.order = 'YZX'
    this.tow.group.position.set(p.x, h0, -p.y); this.tow.group.rotation.set(0, p.h, Math.atan2(this.height(fy) - h0, r.wb))
    this.trailer.group.position.set(hx, hh + lift, -hy); this.trailer.group.rotation.set(0, p.t, Math.atan2(hh - ha, r.len))
    this.trailer.axles.position.x += (-r.len - this.trailer.axles.position.x) * (this.hitchAxles === r.len ? 1 : 0.12)
    if (Math.abs(this.trailer.axles.position.x + r.len) < 0.01) this.hitchAxles = r.len
    this.roll -= moved / 0.45
    for (const w of this.tow.steer) { w.rotation.order = 'YZX'; w.rotation.set(0, p.d, this.roll) }
    if (Math.hypot(ax - this.trailAt[0], ay - this.trailAt[1]) > 0.32) {
      this.trailAt = [ax, ay]
      const s = Math.sin(p.t), c = Math.cos(p.t), e = r.tw / 2 - 0.12
      for (const q of [-e, e]) { const y = ay + q * c; this.trail.setMatrixAt(this.trailN++ % 1400, new THREE.Matrix4().setPosition(ax - q * s, this.height(y) + 0.025, -y)) }
      this.trail.count = Math.min(1400, this.trailN); this.trail.instanceMatrix.needsUpdate = true
      if (['drivein', 'camp'].includes(this.level.area)) this.puff(ax, 0.15, -ay)
      else if (this.level.area === 'ramp' && ay < -0.2) this.puff(ax, -0.85, -ay)
    }
  }
  things(s: Session | null, hint: Hint | null, dt: number) {
    this.t += dt
    s?.movers.forEach((m, i) => { const g = this.movers[i]; g.position.set(m.x, this.height(m.y), -m.y); g.rotation.y = m.a })
    for (const c of this.cones) if (c.v > 0 && c.v < 2) { c.v = Math.min(2, c.v + dt * 5); c.g.rotation.order = 'YZX'; c.g.rotation.set(0, c.dir, (c.v - 1) * 1.5); c.g.position.y = 0.1 * (c.v - 1) }
    if (this.spotter) {
      const [L, R] = this.spotter.arms, w = this.calm ? 0.5 : 0.5 + 0.5 * Math.sin(this.t * 5)
      const goal: [number, number, number, number] = hint === 'left' ? [Math.PI / 2 + w * 0.15, 0, -0.12, 0] : hint === 'right' ? [0.12, 0, -Math.PI / 2 - w * 0.15, 0] : hint === 'stop' ? [Math.PI + 0.45, 0, -Math.PI - 0.45, 0] : [0.1, 1.1 + w * 0.9, -0.1, 1.1 + w * 0.9]
      const e = 1 - Math.exp(-dt * 9)
      L.rotation.x += (goal[0] - L.rotation.x) * e; L.rotation.z += (goal[1] - L.rotation.z) * e; R.rotation.x += (goal[2] - R.rotation.x) * e; R.rotation.z += (goal[3] - R.rotation.z) * e
    }
    if (this.water && !this.calm) { const p = this.water.geometry.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, Math.sin(p.getX(i) * 0.3 + this.t) * 0.05 + Math.cos(p.getZ(i) * 0.4 + this.t * 0.8) * 0.05); p.needsUpdate = true }
    if (this.rain) { this.rain.visible = !this.calm; this.rain.position.set(this.cam.position.x, -((this.t * 14) % 8), this.cam.position.z - (this.view === 'cab' ? 0 : 6)) }
    this.puffs = this.puffs.filter(q => (q.t += dt) < 1.1)
    const m = new THREE.Matrix4()
    this.puffs.forEach((q, i) => { const k = q.s * Math.sin(Math.min(1, q.t / 1.1) * Math.PI) * 1.2; this.dust.setMatrixAt(i, m.makeScale(k, k * 0.7, k).setPosition(q.x, q.y + q.t * 0.35, q.z)) })
    this.dust.count = this.puffs.length; this.dust.instanceMatrix.needsUpdate = true
    const u = this.last; if (u) { this.sun.position.set(u.x + 22, 46, -u.y + 20); this.sun.target.position.set(u.x, 0, -u.y) }
    const sc = this.sun.shadow.camera; if (sc.right !== 34) { sc.left = sc.bottom = -34; sc.right = sc.top = 34; sc.near = 1; sc.far = 120; sc.updateProjectionMatrix() }
    if (this.trauma) this.trauma = Math.max(0, this.trauma - dt * 1.8)
  }

  /** Map camera: keep the rig and the spot inside the part of the screen the controls leave free. */
  private aim(free: Rect, W: number, H: number, dt: number) {
    const r = this.rig, p = this.last, look = this.view === 'look', pitch = look ? 0.72 : PITCH
    const pts: Pt[] = [...corners(towBox(r, p)), ...corners(trailerBox(r, p)), ...corners(this.level.spot)]
    const c = Math.cos(this.az), s = Math.sin(this.az), us: number[] = [], vs: number[] = []
    for (const [x, y] of look ? [...corners(trailerBox(r, p)), ...corners(this.level.spot)] : pts) { us.push(x * c + y * s); vs.push(-x * s + y * c) }
    // Pad by a truck's height or so, then settle distance and centre against the real projection.
    const pad = 1.6, lo = (a: number[]) => Math.min(...a) - pad, hi = (a: number[]) => Math.max(...a) + pad
    const box = [[lo(us), lo(vs)], [hi(us), lo(vs)], [lo(us), hi(vs)], [hi(us), hi(vs)]]
    const f = H / 2 / Math.tan((this.cam.fov * Math.PI) / 360), sp = Math.sin(pitch), cq = Math.cos(pitch)
    let u = (box[0][0] + box[3][0]) / 2, v = (box[0][1] + box[3][1]) / 2, d = 40
    for (let i = 0; i < 9; i++) {
      const X = box.map(([bu, bv]) => W / 2 + (f * (bu - u)) / Math.max(4, d + (bv - v) * cq)), Y = box.map(([, bv]) => H / 2 - (f * (bv - v) * sp) / Math.max(4, d + (bv - v) * cq))
      const x0 = Math.min(...X), x1 = Math.max(...X), y0 = Math.min(...Y), y1 = Math.max(...Y)
      d = Math.max(24, Math.min(420, d * Math.max((x1 - x0) / free.w, (y1 - y0) / free.h)))
      u += (((x0 + x1) / 2 - free.x - free.w / 2) * d) / f; v -= (((y0 + y1) / 2 - free.y - free.h / 2) * d) / f / sp
    }
    d *= this.zoom
    const x = u * c - v * s, y = u * s + v * c, q = this.smooth
    const e = q.on && !this.calm ? 1 - Math.exp(-dt * 3.2) : 1
    q.x += (x - q.x) * e; q.z += (-y - q.z) * e; q.d += (d - q.d) * e; q.pitch += (pitch - q.pitch) * e; q.on = true
    const cp = Math.cos(q.pitch) * q.d
    this.cam.position.set(q.x + cp * s, Math.sin(q.pitch) * q.d, q.z + cp * c)
    this.cam.up.set(0, 1, 0); this.cam.lookAt(q.x, 0, q.z)
  }

  render(W: number, H: number, free: Rect, mirrors: (Rect | null)[], dt: number) {
    const R = this.renderer, cab = this.view === 'cab'
    this.frame++
    if (cab) {
      this.cam.fov = W / H < 0.8 ? 74 : 56
      const e = this.tow.eye.clone(); this.tow.group.updateMatrixWorld(); this.tow.group.localToWorld(e)
      this.cam.position.copy(e)
      const f = this.tow.group.localToWorld(this.tow.eye.clone().add(new THREE.Vector3(10, -0.9, 0))); this.cam.up.set(0, 1, 0); this.cam.lookAt(f)
      this.smooth.on = false
    } else { this.cam.fov = 32; this.aim(free, W, H, dt) }
    if (this.trauma) { const k = this.trauma * this.trauma * (cab ? 0.03 : 0.012), a = this.t * 40; this.cam.rotateZ(Math.sin(a * 1.1) * k); this.cam.rotateX(Math.sin(a * 1.7) * k) }
    this.cam.layers.set(0); this.cam.layers.enable(cab ? 1 : 2)
    this.cam.updateProjectionMatrix()
    R.shadowMap.needsUpdate = true
    const fog = this.scene.fog as THREE.Fog
    if (!cab) { fog.near = 900; fog.far = 1000 } // haze belongs to the horizon, not the map
    R.setRenderTarget(null); R.setViewport(0, 0, W, H); R.setScissorTest(false)
    R.render(this.scene, this.cam)
    fog.near = 70; fog.far = 230
    this.mirrors.forEach((m, i) => {
      const q = mirrors[i]
      if (!q || q.w < 4) return
      if (this.slow < 2 || this.frame % 2 === i) {
        const k = Math.min(this.ratio, 1.75), w = Math.round(q.w * k), h = Math.round(q.h * k)
        if (m.rt.width !== w || m.rt.height !== h) m.rt.setSize(w, h)
        m.cam.aspect = q.w / q.h; m.cam.updateProjectionMatrix()
        R.setRenderTarget(m.rt); R.render(this.scene, m.cam); R.setRenderTarget(null)
      }
      R.setScissorTest(true); R.setScissor(q.x, H - q.y - q.h, q.w, q.h); R.setViewport(q.x, H - q.y - q.h, q.w, q.h)
      const auto = R.autoClear; R.autoClear = false; R.render(m.quad, this.flat); R.autoClear = auto
      R.setScissorTest(false)
    })
  }
  /** Drop resolution, then mirror rate, when a device can't keep up. */
  pace(ms: number) {
    if (ms > 27 && this.slow < 3) { this.slow++; this.ratio = Math.max(0.75, this.ratio * 0.75); return true }
    return false
  }
}
