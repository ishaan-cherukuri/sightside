// Every model is built here from simple shapes. Local axes: +x forward, +y up, +z to the right.
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { Kind } from './levels'
import { boxLen, type Rig } from './sim'

export const C = {
  green: 0x0e3b35, yellow: 0xffc72c, orange: 0xf0602a, paper: 0xf3f1e7, asphalt: 0x22282a, steel: 0x5b6568, dark: 0x1a1e20,
  glass: 0x27434d, wood: 0xb98a55, teal: 0x2f8f8a, sky: 0x86b9c9, bark: 0x6b4b34, leaf: 0x3f7a4c, leaf2: 0x5c8f45, rust: 0xa8472a,
}
type G = THREE.BufferGeometry
/** Collects coloured shapes and merges them into one mesh per layer, so scenery costs few draw calls. */
export class Kit {
  private parts = new Map<number, G[]>()
  put(g: G, color: number, m: THREE.Matrix4, layer = 0) {
    const n = g.index ? g.toNonIndexed() : g.clone()
    n.applyMatrix4(m)
    const c = new THREE.Color(color), k = n.attributes.position.count, a = new Float32Array(k * 3)
    for (let i = 0; i < k; i++) c.toArray(a, i * 3)
    n.setAttribute('color', new THREE.BufferAttribute(a, 3))
    for (const q of Object.keys(n.attributes)) if (!['position', 'normal', 'color'].includes(q)) n.deleteAttribute(q)
    if (!this.parts.has(layer)) this.parts.set(layer, [])
    this.parts.get(layer)!.push(n)
  }
  box(x: number, y: number, z: number, l: number, h: number, w: number, color: number, o: { r?: number; ry?: number; rz?: number; layer?: number } = {}) {
    const g = o.r ? new RoundedBoxGeometry(l, h, w, 2, Math.min(o.r, l / 2.01, h / 2.01, w / 2.01)) : new THREE.BoxGeometry(l, h, w)
    this.put(g, color, at(x, y, z, o.ry, o.rz), o.layer)
    return this
  }
  cyl(x: number, y: number, z: number, r: number, h: number, color: number, o: { r2?: number; rx?: number; rz?: number; n?: number; layer?: number } = {}) {
    const m = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(o.rx ?? 0, 0, o.rz ?? 0)).setPosition(x, y, z)
    this.put(new THREE.CylinderGeometry(o.r2 ?? r, r, h, o.n ?? 14), color, m, o.layer)
    return this
  }
  ball(x: number, y: number, z: number, r: number, color: number, sy = 1, layer = 0) {
    this.put(new THREE.IcosahedronGeometry(r, 1), color, new THREE.Matrix4().makeScale(1, sy, 1).setPosition(x, y, z), layer)
    return this
  }
  /** Copy another kit in at a place and heading. */
  add(k: Kit, x: number, y: number, z: number, ry: number, layer?: number) {
    const m = at(x, y, z, ry)
    for (const [l, gs] of k.parts) for (const g of gs) {
      const n = g.clone().applyMatrix4(m), t = layer ?? l
      if (!this.parts.has(t)) this.parts.set(t, [])
      this.parts.get(t)!.push(n)
    }
    return this
  }
  build(mat: THREE.Material | Record<number, THREE.Material>, shadow = true): THREE.Group {
    const g = new THREE.Group()
    for (const [l, gs] of this.parts) {
      const m = new THREE.Mesh(mergeGeometries(gs), mat instanceof THREE.Material ? mat : (mat[l] ?? mat[0]))
      m.layers.set(l); m.castShadow = m.receiveShadow = shadow
      g.add(m)
    }
    return g
  }
}
const at = (x: number, y: number, z: number, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(0, ry, rz)).setPosition(x, y, z)
export const paint = () => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.42, metalness: 0.05 })
export const matte = () => new THREE.MeshLambertMaterial({ vertexColors: true })

export function sign(text: string, w: number, h: number, o: { bg?: string; fg?: string; font?: string; lines?: string[] } = {}): THREE.Mesh {
  const c = document.createElement('canvas'); c.width = 1024; c.height = Math.round((1024 * h) / w)
  const g = c.getContext('2d')!
  if (o.bg) { g.fillStyle = o.bg; g.fillRect(0, 0, c.width, c.height) }
  g.fillStyle = o.fg ?? '#0E3B35'; g.textAlign = 'center'; g.textBaseline = 'middle'
  const rows = o.lines ?? [text]
  let size = (c.height / rows.length) * 0.78
  const f = (s: number) => `${s}px ${o.font ?? 'Shrikhand'}`
  g.font = f(size)
  const widest = Math.max(...rows.map(r => g.measureText(r).width))
  if (widest > c.width * 0.9) size *= (c.width * 0.9) / widest
  g.font = f(size)
  rows.forEach((r, i) => g.fillText(r, c.width / 2, (c.height * (i + 0.54)) / rows.length))
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshLambertMaterial({ map: t, transparent: !o.bg }))
}

function wheels(k: Kit, x: number, r: number, half: number, dual = false) {
  for (const s of [-1, 1]) {
    k.cyl(x, r, s * (half - (dual ? 0.28 : 0.13)), r, dual ? 0.56 : 0.26, C.dark, { rx: Math.PI / 2, n: 18 })
    k.cyl(x, r, s * (half + 0.005), r * 0.55, 0.03, C.paper, { rx: Math.PI / 2, n: 12 })
  }
}
function steerWheel(r: number): THREE.Group {
  const k = new Kit()
  k.cyl(0, 0, 0, r, 0.28, C.dark, { rx: Math.PI / 2, n: 18 })
  for (const s of [-1, 1]) k.cyl(0, 0, s * 0.145, r * 0.55, 0.02, C.paper, { rx: Math.PI / 2, n: 12 })
  return k.build(paint())
}
export interface TowModel { group: THREE.Group; steer: THREE.Group[]; mirror: THREE.Vector3; eye: THREE.Vector3 }
export function towModel(r: Rig): TowModel {
  const k = new Kit(), h = r.w / 2, L = r.wb + r.front
  let mirror: THREE.Vector3, eye: THREE.Vector3, wr: number
  if (r.truck === 'pickup') {
    wr = 0.42
    k.box((L - r.back) / 2, 0.62, 0, L + r.back - 0.1, 0.42, r.w - 0.06, C.orange, { r: 0.14 })
    k.box(L - 0.85, 0.95, 0, 1.6, 0.42, r.w - 0.14, C.orange, { r: 0.16 }) // hood
    k.box(2.35, 1.32, 0, 2, 0.95, r.w - 0.2, C.orange, { r: 0.24 }) // cab
    k.box(2.35, 1.42, 0, 1.75, 0.5, r.w - 0.16, C.glass, { r: 0.12 })
    k.box(2.35, 1.42, 0, 2.03, 0.48, r.w - 0.5, C.glass, { r: 0.12 })
    k.box(0.12, 0.98, h - 0.1, 2.35, 0.4, 0.1, C.orange).box(0.12, 0.98, -h + 0.1, 2.35, 0.4, 0.1, C.orange).box(-r.back + 0.08, 0.95, 0, 0.1, 0.46, r.w - 0.12, C.orange)
    k.box(0.12, 0.82, 0, 2.3, 0.06, r.w - 0.3, C.dark)
    for (const s of [-1, 1]) {
      k.box((L - r.back) / 2, 0.8, s * (h - 0.025), L + r.back - 0.5, 0.05, 0.02, C.yellow).box((L - r.back) / 2, 0.71, s * (h - 0.025), L + r.back - 0.5, 0.05, 0.02, C.paper)
      k.box(L - 0.04, 0.78, s * 0.72, 0.08, 0.2, 0.3, 0xfff4cf).box(-r.back + 0.02, 0.86, s * 0.86, 0.06, 0.3, 0.14, 0xd23a2a)
      k.box(3.02, 1.3, s * (h + 0.12), 0.1, 0.28, 0.2, C.dark, { r: 0.04 })
    }
    k.box(L + 0.02, 0.5, 0, 0.14, 0.2, r.w - 0.1, C.steel, { r: 0.05 }).box(-r.back - 0.12, 0.45, 0, 0.35, 0.1, 0.1, C.dark)
    wheels(k, 0, wr, h)
    mirror = new THREE.Vector3(2.9, 1.38, h + 0.2); eye = new THREE.Vector3(3.42, 1.72, -0.4)
  } else {
    wr = 0.52
    k.box((L - r.back) / 2, 0.78, 0, L + r.back - 0.2, 0.28, 1, C.dark)
    k.box(L - 1.15, 1.45, 0, 2.2, 1.15, 2, C.green, { r: 0.2 }) // hood
    k.box(L - 0.04, 1.35, 0, 0.12, 0.95, 1.2, 0xc9cfcc, { r: 0.05 }) // grille
    k.box(3.25, 1.95, 0, 2.3, 2.1, 2.35, C.green, { r: 0.2 }) // cab
    k.box(1.6, 2.15, 0, 1.4, 2.7, 2.4, C.green, { r: 0.2 }) // sleeper
    k.box(4.36, 2.5, 0, 0.12, 0.75, 2.05, C.glass, { r: 0.05 }).box(3.7, 2.45, 0, 0.95, 0.65, 2.39, C.glass, { r: 0.08 })
    k.box(0, 1.02, 0, 1.3, 0.14, 1, C.steel)
    for (const s of [-1, 1]) {
      k.cyl(0.72, 2.3, s * 1.08, 0.09, 3, 0xc9cfcc).box(L - 0.75, 1, s * 1.02, 1.15, 0.5, 0.4, C.green, { r: 0.16 })
      k.box(2.6, 1.5, s * 1.215, 3.4, 0.07, 0.02, C.yellow).box(2.6, 1.38, s * 1.215, 3.4, 0.07, 0.02, C.paper).box(2.6, 1.26, s * 1.215, 3.4, 0.07, 0.02, C.orange)
      k.box(L + 0.02, 1.05, s * 0.86, 0.1, 0.24, 0.32, 0xfff4cf).cyl(3, 0.72, s * 0.95, 0.32, 1.3, 0xc9cfcc, { rz: Math.PI / 2 })
      k.box(4.1, 2.35, s * 1.5, 0.12, 0.75, 0.24, C.dark, { r: 0.04 }).box(4.1, 2.5, s * 1.3, 0.05, 0.05, 0.3, C.dark)
      k.box(-r.back + 0.05, 0.8, s * 0.7, 0.06, 0.16, 0.3, 0xd23a2a)
    }
    k.box(L + 0.05, 0.6, 0, 0.2, 0.34, 2.4, 0xc9cfcc, { r: 0.08 })
    wheels(k, 0.05, wr, 1.24, true); wheels(k, -0.62 - 0.45 + 0.4, wr, 1.24, true)
    mirror = new THREE.Vector3(4, 2.45, 1.52); eye = new THREE.Vector3(4.5, 2.85, -0.5)
  }
  const group = k.build(paint()), steer: THREE.Group[] = []
  for (const s of [-1, 1]) { const w = steerWheel(wr); w.position.set(r.wb, wr, s * (h - 0.16)); group.add(w); steer.push(w) }
  return { group, steer, mirror, eye }
}

/** Trailer with its origin at the hitch, body behind it. The axle group moves when the tandems slide. */
export function trailerModel(r: Rig): { group: THREE.Group; axles: THREE.Group } {
  const k = new Kit(), a = new Kit(), len = boxLen(r), mid = -r.nose - len / 2, h = r.tw / 2, group = new THREE.Group()
  if (r.id === 'utility') {
    k.box(mid, 0.62, 0, len, 0.12, r.tw - 0.1, C.wood)
    for (const s of [-1, 1]) {
      k.box(mid, 0.72, s * (h - 0.05), len, 0.12, 0.08, C.dark).box(mid, 1.05, s * (h - 0.05), len, 0.06, 0.06, C.dark)
      for (let i = 0; i <= 4; i++) k.box(mid - len / 2 + 0.04 + (i * (len - 0.08)) / 4, 0.86, s * (h - 0.05), 0.06, 0.4, 0.06, C.dark)
      k.box(-r.nose * 0.55, 0.52, s * 0.42, 1.5, 0.08, 0.08, C.dark, { ry: s * 0.62 })
      k.box(-r.nose - len + 0.02, 0.72, s * 0.8, 0.05, 0.14, 0.2, 0xd23a2a)
      a.box(0, 0.88, s * (h - 0.02), 0.95, 0.06, 0.3, C.dark)
    }
    k.box(-r.nose + 0.02, 0.95, 0, 0.06, 0.4, r.tw - 0.1, C.dark)
    // Load: straw bales and a spare tyre.
    for (const [x, y, z] of [[0.5, 0, -0.45], [0.5, 0, 0.45], [-0.55, 0, -0.45], [0.5, 0.45, 0]]) k.box(mid + 0.6 + x, 0.92 + y, z, 0.95, 0.44, 0.75, 0xd8b45a, { r: 0.06 })
    k.cyl(mid - 0.75, 0.8, 0.3, 0.4, 0.24, C.dark)
    wheels(a, 0, 0.36, h + 0.02)
  } else if (r.id === 'camper') {
    k.box(mid, 1.62, 0, len, 2.1, r.tw, C.paper, { r: 0.32 }).box(mid, 0.66, 0, len - 0.4, 0.3, r.tw - 0.2, C.dark)
    for (const s of [-1, 1]) {
      k.box(mid, 1.18, s * (h - 0.0), len - 0.7, 0.14, 0.03, C.teal).box(mid, 1.0, s * h, len - 0.7, 0.08, 0.03, C.yellow)
      k.box(mid + 1.6, 1.85, s * h, 1.3, 0.62, 0.03, C.glass, { r: 0.01 }).box(mid - 2, 1.85, s * h, 0.9, 0.62, 0.03, C.glass, { r: 0.01 })
      k.box(-r.nose - len, 1.3, s * 0.95, 0.05, 0.4, 0.2, 0xd23a2a)
      k.box(-r.nose * 0.5, 0.55, s * 0.35, 1.5, 0.1, 0.1, C.dark, { ry: s * 0.45 })
    }
    k.box(mid - 0.2, 1.55, h, 0.75, 1.75, 0.04, 0xdedccf).box(-r.nose - len - 0.005, 1.9, 0, 0.03, 0.6, 1.4, C.glass)
    k.box(mid + 0.5, 2.75, 0, 0.8, 0.2, 0.7, 0xd6d4c8, { r: 0.08 }).cyl(-0.55, 0.85, 0, 0.17, 0.6, C.paper)
    wheels(a, 0.42, 0.38, h - 0.02); wheels(a, -0.42, 0.38, h - 0.02)
  } else if (r.id === 'boat' || r.id === 'jon') {
    const jon = r.id === 'jon', bl = len + 0.35, s0 = new THREE.Shape()
    const w = r.tw * (jon ? 0.44 : 0.46), bow = jon ? 0.62 : 0.05
    s0.moveTo(-bl / 2, -w); s0.lineTo(bl * 0.1, -w); s0.quadraticCurveTo(bl * 0.38, -w * 0.9, bl / 2, -w * bow); s0.lineTo(bl / 2, w * bow); s0.quadraticCurveTo(bl * 0.38, w * 0.9, bl * 0.1, w); s0.lineTo(-bl / 2, w); s0.closePath()
    const hullH = jon ? 0.5 : 0.85, y = 0.62
    const layer = (scale: number, hh: number, y0: number, col: number) => {
      const g = new THREE.ExtrudeGeometry(s0, { depth: hh, bevelEnabled: false })
      k.put(g, col, new THREE.Matrix4().makeRotationX(-Math.PI / 2).premultiply(new THREE.Matrix4().makeScale(1, 1, scale)).setPosition(mid + 0.1, y0, 0))
    }
    layer(0.72, hullH * 0.45, y, jon ? 0x56684f : C.paper); layer(1, hullH * 0.55, y + hullH * 0.45, jon ? 0x6f8464 : C.teal)
    layer(0.86, 0.02, y + hullH + 0.005, jon ? 0x8b9a7d : 0xe6e0cd)
    if (jon) for (const x of [-0.9, 0.3]) k.box(mid + x, y + hullH + 0.08, 0, 0.35, 0.14, w * 1.7, C.wood)
    else k.box(mid - 0.1, y + hullH + 0.4, 0, 0.8, 0.8, 0.7, C.paper, { r: 0.1 }).box(mid + 0.32, y + hullH + 0.85, 0, 0.06, 0.4, 0.9, C.glass, { rz: 0.3 }).box(mid - 1.1, y + hullH + 0.25, 0, 0.5, 0.5, 0.9, C.orange, { r: 0.1 })
    k.box(mid - bl / 2 - 0.05, y + hullH * 0.75, 0, 0.35, jon ? 0.55 : 0.85, 0.36, C.dark, { r: 0.1 })
    for (const s of [-1, 1]) {
      k.box(mid, 0.5, s * 0.55, len, 0.09, 0.09, C.steel).box(-r.nose * 0.5, 0.5, s * 0.28, 1.05, 0.08, 0.08, C.steel, { ry: s * 0.5 })
      k.box(-r.nose - len + 0.02, 0.55, s * (h - 0.2), 0.06, 0.12, 0.26, 0xd23a2a)
      k.cyl(-r.nose - len + 0.15, 1.05, s * (h - 0.05), 0.03, 1.1, C.paper)
      a.box(0, 0.76, s * (h - 0.1), 0.85, 0.05, 0.26, C.steel)
    }
    k.box(-0.25, 0.5, 0, 0.6, 0.1, 0.1, C.steel)
    wheels(a, 0, 0.33, h)
  } else {
    k.box(mid, 2.55, 0, len, 2.85, r.tw, C.paper, { r: 0.04 }).box(mid, 1.08, 0, len, 0.12, r.tw, C.steel)
    for (const s of [-1, 1]) {
      k.box(mid, 1.3, s * (h + 0.005), len - 0.4, 0.1, 0.02, C.green).box(mid, 1.45, s * (h + 0.005), len - 0.4, 0.1, 0.02, C.yellow).box(mid, 1.6, s * (h + 0.005), len - 0.4, 0.1, 0.02, C.orange)
      k.box(-2.6, 0.55, s * 0.85, 0.12, 1, 0.12, C.steel).box(-r.nose - len, 1.05, s * 1, 0.06, 0.14, 0.4, 0xd23a2a)
      const t = sign('Sightside', Math.min(6.4, len * 0.55), Math.min(1.5, len * 0.13)); t.position.set(mid + len * 0.08, 2.85, s * (h + 0.02)); t.rotation.y = s > 0 ? 0 : Math.PI; group.add(t)
    }
    k.box(-r.nose - len - 0.01, 2.55, 0, 0.03, 2.6, 0.05, C.steel).box(-r.nose - len + 0.05, 0.6, 0, 0.1, 0.1, 2.3, C.steel)
    for (const x of r.id === 'van' ? [0.62, -0.62] : [0]) wheels(a, x, 0.5, h - 0.01, true)
    a.box(0, 0.86, 0, 1.9, 0.16, 1.1, C.dark)
  }
  group.add(k.build(paint()))
  const axles = a.build(paint()); axles.position.x = -r.len; group.add(axles)
  return { group, axles }
}

/** Scenery for a solid obstacle, centred, +x along its length. Layer 1 is only drawn from the cab, layer 2 only from above. */
export function solidKit(k: Kind, w: number, l: number, seed: number): Kit {
  const g = new Kit(), pick = (...a: number[]) => a[seed % a.length]
  switch (k) {
    case 'tree': {
      const c = pick(C.leaf, C.leaf2, 0x35694a), s = 1 + (seed % 5) * 0.09
      g.cyl(0, 1.2, 0, 0.24, 2.4, C.bark, { r2: 0.17, n: 8 })
      for (const y of [1, 2]) for (const [yy, r] of [[2.8, 1.7], [4.1, 1.3], [5.3, 0.8]]) if (y === 1) g.cyl(0, yy * s, 0, r * s, 1.7, c, { r2: 0.06, n: 9, layer: 1 }); else g.cyl(0, yy * s, 0, r * s * 0.9, 1.6, c, { r2: 0.06, n: 9, layer: 2 })
      break
    }
    case 'camper': g.box(0, 1.65, 0, l, 2.1, w, pick(0xe9e4d2, 0xd9e2df), { r: 0.3 }).box(0, 0.6, 0, l - 0.4, 0.4, w - 0.3, C.dark)
      for (const s of [-1, 1]) g.box(0, 1.25, (s * w) / 2, l - 0.6, 0.18, 0.03, pick(C.rust, C.teal)).box(1, 1.9, (s * w) / 2, 1.4, 0.55, 0.03, C.glass)
      break
    case 'car': case 'pickup': {
      const c = pick(0x3c6e8f, 0x8b9398, 0x9c3d2e, 0x4d5b46, 0xc9b27a)
      g.box(0, 0.62, 0, l, 0.55, w, c, { r: 0.18 }).box(k === 'car' ? -0.15 : 0.5, 1.12, 0, k === 'car' ? l * 0.52 : 1.9, 0.62, w - 0.22, c, { r: 0.2 }).box(k === 'car' ? -0.15 : 0.5, 1.16, 0, (k === 'car' ? l * 0.52 : 1.9) + 0.03, 0.36, w - 0.18, C.glass, { r: 0.1 })
      for (const x of [l * 0.31, -l * 0.31]) wheels(g, x, 0.36, w / 2)
      for (const s of [-1, 1]) g.box(l / 2, 0.68, s * w * 0.34, 0.06, 0.16, 0.3, 0xfff4cf).box(-l / 2, 0.72, s * w * 0.36, 0.06, 0.16, 0.26, 0xd23a2a)
      break
    }
    case 'van': {
      const c = pick(0xc3ccc9, 0xb8b09a, 0x9fb3b8, 0xd8d2c0)
      g.box(0, 2.55, 0, l, 2.85, w, c, { r: 0.05 }).box(0, 1.08, 0, l, 0.12, w, C.steel)
      for (const x of [-l / 2 + 2, -l / 2 + 3.25]) wheels(g, x, 0.5, w / 2, true)
      for (const s of [-1, 1]) g.box(l / 2 - 2.4, 0.55, s * 0.85, 0.12, 1.1, 0.12, C.steel).box(0, 1.35, (s * w) / 2 + 0.01, l - 0.5, 0.12, 0.02, pick(C.rust, C.teal, C.steel))
      break
    }
    case 'wall': g.box(0, 1.1, 0, l, 2.2, w, 0xa9aca2).box(0, 2.24, 0, l, 0.12, w + 0.12, 0x8c9087); break
    case 'dock': break
    case 'table': g.box(0, 0.75, 0, l, 0.08, 0.8, C.wood).box(0, 0.45, 0.68, l, 0.06, 0.28, C.wood).box(0, 0.45, -0.68, l, 0.06, 0.28, C.wood)
      for (const x of [-l * 0.34, l * 0.34]) g.box(x, 0.38, 0, 0.1, 0.72, 1.3, C.bark); break
    case 'fire': g.cyl(0, 0.16, 0, w / 2, 0.32, 0x83817a, { n: 10 }).cyl(0, 0.33, 0, w * 0.36, 0.02, C.dark, { n: 10 }).ball(0, 0.42, 0, 0.2, C.orange, 1.5); break
    case 'booth': g.box(0, 1.2, 0, l, 2.4, w, C.paper, { r: 0.06 }).box(0, 1.55, 0, l + 0.03, 0.7, w - 0.5, C.glass).box(0, 1.55, 0, l - 0.5, 0.7, w + 0.03, C.glass).box(0, 2.5, 0, l + 0.5, 0.18, w + 0.5, C.orange, { r: 0.05 }).box(0, 0.35, 0, l + 0.04, 0.3, w + 0.04, C.teal); break
    case 'pier': g.box(0, 0.15, 0, l, 0.14, w, C.wood)
      for (let x = -l / 2 + 0.4; x < l / 2; x += 2.4) for (const s of [-1, 1]) g.cyl(x, 0, s * (w / 2 - 0.08), 0.12, 1.5, C.bark, { n: 8 })
      for (let x = -l / 2 + 0.5; x < l / 2; x += 0.5) g.box(x, 0.225, 0, 0.03, 0.01, w, C.bark); break
    case 'rock': g.ball(0, 0.45, 0, Math.min(w, l) * 0.62, 0x85877f, 0.75).ball(l * 0.2, 0.3, w * 0.2, Math.min(w, l) * 0.42, 0x76786f, 0.8).ball(-l * 0.25, 0.3, -w * 0.15, Math.min(w, l) * 0.4, 0x8f9188, 0.8); break
    case 'fence': g.box(0, 0.95, 0, l, 0.1, 0.06, C.paper).box(0, 0.5, 0, l, 0.1, 0.06, C.paper)
      for (let x = -l / 2; x <= l / 2 + 0.01; x += Math.max(1.6, l / 40)) g.box(x, 0.55, 0, 0.12, 1.15, 0.12, C.paper); break
    case 'post': g.cyl(0, 0.55, 0, 0.16, 1.1, C.yellow, { n: 12 }).cyl(0, 0.8, 0, 0.165, 0.18, C.dark, { n: 12 }); break
    case 'speaker': g.cyl(0, 0.6, 0, 0.05, 1.2, C.steel, { n: 8 }).box(0, 1.2, 0.12, 0.2, 0.28, 0.16, C.steel, { r: 0.04 }).box(0, 1.2, -0.12, 0.2, 0.28, 0.16, C.steel, { r: 0.04 }).cyl(0, 0.08, 0, 0.2, 0.16, 0x8c9087); break
    case 'crate': g.box(0, 0.7, 0, l, 1.4, w, C.wood, { r: 0.04 }).box(0, 0.7, 0, l + 0.04, 0.14, w + 0.04, C.bark).box(0, 1.3, 0, l + 0.04, 0.12, w + 0.04, C.bark); break
  }
  return g
}
export interface Person { group: THREE.Group; arms: THREE.Group[] }
export function person(shirt: number, o: { sit?: boolean; vest?: boolean; light?: boolean } = {}): Person {
  const k = new Kit(), y = o.sit ? -0.35 : 0
  if (o.sit) k.box(0, 0.42, 0, 0.5, 0.06, 0.55, C.teal).box(-0.26, 0.72, 0, 0.06, 0.6, 0.55, C.teal).box(0.25, 0.5, 0, 0.5, 0.16, 0.36, 0x3b4a5a, { r: 0.06 })
  else for (const s of [-1, 1]) k.box(0, 0.42, s * 0.11, 0.17, 0.84, 0.16, 0x3b4a5a, { r: 0.05 })
  k.box(0, 1.13 + y, 0, 0.27, 0.64, 0.46, o.vest ? C.yellow : shirt, { r: 0.11 }).ball(0, 1.62 + y, 0, 0.17, 0xc08a63).cyl(0, 1.75 + y, 0, 0.18, 0.1, o.vest ? C.orange : shirt).box(0.13, 1.71 + y, 0, 0.2, 0.03, 0.26, o.vest ? C.orange : shirt)
  if (o.vest) k.box(0, 1.13, 0, 0.29, 0.08, 0.48, C.paper)
  const group = k.build(matte()), arms: THREE.Group[] = []
  for (const s of [-1, 1]) {
    const a = new Kit().box(0, -0.3, 0, 0.13, 0.62, 0.13, shirt, { r: 0.05 }).ball(0, -0.64, 0, 0.085, 0xc08a63)
    if (o.light) a.cyl(0, -0.82, 0, 0.05, 0.3, 0xffb347)
    const g = a.build(matte()); g.position.set(0, 1.38 + y, s * 0.29); g.rotation.x = -s * 0.12; group.add(g); arms.push(g)
  }
  return { group, arms }
}
export function mover(k: string): THREE.Group {
  const g = new Kit()
  if (k === 'forklift') {
    g.box(-0.2, 0.7, 0, 1.7, 0.75, 1.1, C.yellow, { r: 0.12 }).box(-0.85, 0.85, 0, 0.5, 0.8, 1.05, C.dark, { r: 0.1 }).box(-0.1, 2.1, 0, 1.1, 0.06, 1, C.dark)
    for (const x of [-0.6, 0.4]) for (const s of [-1, 1]) g.box(x, 1.55, s * 0.46, 0.06, 1.1, 0.06, C.dark)
    for (const s of [-1, 1]) g.box(0.8, 1.2, s * 0.35, 0.1, 2.3, 0.1, C.steel).box(1.35, 0.12, s * 0.28, 1.05, 0.06, 0.12, C.steel)
    wheels(g, 0.4, 0.3, 0.6); wheels(g, -0.75, 0.25, 0.55)
    const f = g.build(paint()), p = person(C.teal, { sit: true, vest: true }); p.group.position.set(-0.15, 0.7, 0); f.add(p.group); return f
  }
  if (k === 'dog') g.box(0, 0.42, 0, 0.62, 0.24, 0.22, 0xb07a45, { r: 0.09 }).box(0.38, 0.6, 0, 0.26, 0.2, 0.18, 0xb07a45, { r: 0.07 }).box(-0.38, 0.55, 0, 0.26, 0.06, 0.06, 0x8b5e34, { rz: -0.6 }).box(0.2, 0.17, 0.07, 0.07, 0.34, 0.07, 0x8b5e34).box(0.2, 0.17, -0.07, 0.07, 0.34, 0.07, 0x8b5e34).box(-0.22, 0.17, 0.07, 0.07, 0.34, 0.07, 0x8b5e34).box(-0.22, 0.17, -0.07, 0.07, 0.34, 0.07, 0x8b5e34)
  else {
    g.box(0.1, 0.55, 0, 1, 0.4, 0.62, C.orange, { r: 0.05 }).box(0.1, 0.85, 0, 0.6, 0.35, 0.45, C.paper, { r: 0.05 }); wheels(g, 0.1, 0.24, 0.42)
    const f = g.build(paint()), p = person(C.rust); p.group.position.set(-0.95, 0, 0); f.add(p.group); return f
  }
  return g.build(matte())
}
