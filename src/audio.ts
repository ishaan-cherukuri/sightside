// All sound is synthesised, so there is nothing to download or license.
import type { AreaId } from './levels'
import { save } from './store'

let ac: AudioContext | undefined, out: GainNode, mus: GainNode, fx: GainNode, noise: AudioBuffer
let eng: { a: OscillatorNode; b: OscillatorNode; g: GainNode; f: BiquadFilterNode; semi: boolean } | undefined
let beepAt = 0, timer = 0, next = 0, step = 0
// Per place: tempo, root note, chord steps, feel.
const SONG: Record<AreaId, { bpm: number; root: number; ch: number[][]; soft: boolean }> = {
  drivein: { bpm: 84, root: 43, ch: [[0, 4, 7, 11], [5, 9, 12, 16], [0, 4, 7, 11], [7, 11, 14, 17]], soft: false },
  camp: { bpm: 76, root: 45, ch: [[0, 4, 7, 9], [9, 12, 16, 19], [5, 9, 12, 14], [7, 11, 14, 16]], soft: false },
  ramp: { bpm: 92, root: 41, ch: [[0, 4, 7, 14], [5, 9, 12, 16], [2, 5, 9, 12], [7, 11, 14, 17]], soft: false },
  range: { bpm: 88, root: 40, ch: [[0, 7, 10, 16], [5, 12, 15, 21], [0, 7, 10, 16], [7, 14, 17, 23]], soft: false },
  docks: { bpm: 66, root: 38, ch: [[0, 7, 10, 15], [8, 12, 15, 19], [3, 7, 10, 14], [5, 8, 12, 15]], soft: true },
}
let song = SONG.drivein, quiet = false
export function wake() {
  if (ac) { if (ac.state === 'suspended') void ac.resume(); return }
  try { ac = new AudioContext() } catch { return }
  out = ac.createGain(); const c = ac.createDynamicsCompressor(); out.connect(c).connect(ac.destination)
  mus = ac.createGain(); fx = ac.createGain(); mus.connect(out); fx.connect(out)
  noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
  volumes()
  timer = window.setInterval(music, 90); void timer
}
/** For the browser test: the final output, ready to measure. */
export const tap = () => { const a = ac!.createAnalyser(); a.fftSize = 32768; out.connect(a); return a }
export function volumes() { if (!ac) return; mus.gain.setTargetAtTime(quiet ? 0 : save.settings.music * 0.42, ac.currentTime, 0.2); fx.gain.setTargetAtTime(quiet ? 0 : save.settings.sfx, ac.currentTime, 0.05) }
export function hush(on: boolean) { quiet = on; volumes() }
export function place(a: AreaId) { song = SONG[a]; step = 0 }

function tone(f: number, t: number, len: number, vol: number, type: OscillatorType, to: AudioNode, cut = 6000, slide = 1) {
  const o = ac!.createOscillator(), g = ac!.createGain(), l = ac!.createBiquadFilter()
  o.type = type; o.frequency.setValueAtTime(f, t); if (slide !== 1) o.frequency.exponentialRampToValueAtTime(f * slide, t + len)
  l.type = 'lowpass'; l.frequency.setValueAtTime(cut, t); l.frequency.exponentialRampToValueAtTime(Math.max(120, cut * 0.25), t + len)
  g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + len)
  o.connect(l).connect(g).connect(to); o.start(t); o.stop(t + len + 0.02)
}
function hiss(t: number, len: number, vol: number, freq: number, q: number, to: AudioNode, type: BiquadFilterType = 'bandpass') {
  const s = ac!.createBufferSource(), g = ac!.createGain(), f = ac!.createBiquadFilter()
  s.buffer = noise; f.type = type; f.frequency.value = freq; f.Q.value = q
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len)
  s.connect(f).connect(g).connect(to); s.start(t, Math.random() * 0.5, len + 0.02)
}
const hz = (n: number) => 440 * 2 ** ((n - 69) / 12)
function music() {
  if (!ac || ac.state !== 'running' || !save.settings.music || quiet) { next = 0; return }
  const s8 = 30 / song.bpm
  if (next < ac.currentTime) next = ac.currentTime + 0.05
  while (next < ac.currentTime + 0.3) {
    const bar = Math.floor(step / 8) % 16, b = step % 8, ch = song.ch[bar % 4], t = next + (b % 2 ? s8 * 0.14 : 0), rest = bar >= 12 && bar % 2 === 1
    if (b === 0 || b === 5) tone(hz(song.root + (b ? ch[1] % 12 : ch[0]) - (b ? 0 : 0)), t, s8 * 2.6, 0.34, 'triangle', mus, 520)
    if (song.soft) { if (b === 0) for (const n of ch) tone(hz(song.root + 24 + n), t + Math.random() * 0.03, s8 * 7, 0.07, 'sine', mus, 2200); if (b === 4 && !rest) tone(hz(song.root + 36 + ch[(bar * 3 + 1) % 4]), t, s8 * 4, 0.09, 'sine', mus, 2600) }
    else {
      const pick = [0, 2, 1, 3, 2, 1, 3, 2][b]
      if (!(rest && b > 3)) tone(hz(song.root + 12 + ch[pick]), t, s8 * 3, 0.13, 'sawtooth', mus, 1700)
      if (bar % 8 >= 4 && (b === 0 || b === 3 || b === 6)) tone(hz(song.root + 24 + ch[(b + bar) % 4]), t, s8 * 4, 0.1, 'triangle', mus, 2400, b === 6 ? 1.02 : 1)
    }
    if (b % 2 === 1) hiss(t, 0.05, song.soft ? 0.03 : 0.06, 6500, 0.8, mus)
    if (b === 2 || b === 6) hiss(t, 0.11, song.soft ? 0.04 : 0.09, 1900, 0.7, mus)
    step++; next += s8
  }
}
export function engine(on: boolean, semi = false, v = 0, gas = 0) {
  if (!ac) return
  if (!on) { eng?.g.gain.setTargetAtTime(0, ac.currentTime, 0.12); return }
  if (!eng || eng.semi !== semi) {
    if (eng) { eng.a.stop(); eng.b.stop() }
    const a = ac.createOscillator(), b = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter()
    a.type = 'sawtooth'; b.type = 'square'; f.type = 'lowpass'; g.gain.value = 0; a.connect(f); b.connect(f); f.connect(g).connect(fx); a.start(); b.start()
    eng = { a, b, g, f, semi }
  }
  const t = ac.currentTime, base = semi ? 27 : 41, r = base * (1 + Math.abs(v) * 0.16 + Math.abs(gas) * 0.2)
  eng.a.frequency.setTargetAtTime(r, t, 0.18); eng.b.frequency.setTargetAtTime(r * 2.01, t, 0.18)
  eng.f.frequency.setTargetAtTime((semi ? 170 : 210) + Math.abs(gas) * 190, t, 0.2); eng.g.gain.setTargetAtTime(0.13 + Math.abs(gas) * 0.07, t, 0.15)
  if (semi && v < -0.05 && t > beepAt) { beepAt = t + 0.95; tone(1180, t, 0.42, 0.035, 'square', fx, 2600) }
}
export function sfx(k: 'bump' | 'cone' | 'line' | 'fold' | 'brake' | 'stamp' | 'click' | 'horn' | 'bell' | 'slide' | 'splash' | 'door') {
  if (!ac || ac.state !== 'running') return
  const t = ac.currentTime
  switch (k) {
    case 'bump': tone(95, t, 0.3, 0.7, 'triangle', fx, 500, 0.4); hiss(t, 0.22, 0.45, 700, 0.6, fx); hiss(t + 0.04, 0.3, 0.12, 3200, 3, fx); break
    case 'cone': tone(430, t, 0.1, 0.35, 'triangle', fx, 1600, 0.5); hiss(t, 0.06, 0.2, 1500, 1, fx); tone(300, t + 0.13, 0.08, 0.16, 'triangle', fx, 1200, 0.6); break
    case 'line': tone(620, t, 0.12, 0.12, 'square', fx, 1600); tone(470, t + 0.13, 0.16, 0.12, 'square', fx, 1600); break
    case 'fold': for (let i = 0; i < 4; i++) tone(150 + i * 23, t + i * 0.055, 0.12, 0.25, 'sawtooth', fx, 900, 0.8); break
    case 'brake': hiss(t, 0.9, 0.4, 5200, 0.5, fx, 'highpass'); tone(70, t, 0.16, 0.4, 'triangle', fx, 300, 0.6); break
    case 'stamp': tone(120, t, 0.12, 0.6, 'triangle', fx, 700, 0.5); hiss(t, 0.05, 0.3, 1100, 0.7, fx); break
    case 'click': tone(520, t, 0.05, 0.12, 'triangle', fx, 2000, 0.7); break
    case 'horn': for (const f of [349, 440]) { tone(f, t, 0.22, 0.09, 'sawtooth', fx, 1300); tone(f, t + 0.3, 0.45, 0.09, 'sawtooth', fx, 1300) } break
    case 'bell': [0, 4, 7, 12].forEach((n, i) => tone(hz(67 + n), t + i * 0.11, 0.7, 0.16, 'triangle', fx, 3600)); break
    case 'slide': hiss(t, 0.5, 0.22, 900, 2, fx); tone(140, t + 0.42, 0.16, 0.5, 'triangle', fx, 500, 0.6); break
    case 'splash': hiss(t, 0.7, 0.3, 900, 0.5, fx, 'lowpass'); hiss(t + 0.1, 0.6, 0.12, 2600, 0.6, fx); break
    case 'door': tone(80, t, 0.13, 0.5, 'triangle', fx, 400, 0.6); hiss(t, 0.09, 0.2, 500, 0.7, fx); break
  }
}
