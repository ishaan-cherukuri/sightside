// Measures the game's real audio output: silence or clipping fails. Usage: node scripts/listen.mjs [baseUrl]
import { chromium } from 'playwright'
const b = await chromium.launch(), p = await b.newPage(); let bad = 0
await p.goto((process.argv[2] ?? 'http://localhost:4391') + '/?job=straight-back'); await p.mouse.click(400, 300); await p.waitForTimeout(300)
const level = ms => p.evaluate(async ms => { const a = (window.__tap ??= window.__s.audio.tap()), d = new Float32Array(a.fftSize); let peak = 0, sum = 0, n = 0; for (const t = performance.now(); performance.now() - t < ms;) { await new Promise(r => setTimeout(r, 120)); a.getFloatTimeDomainData(d); for (const v of d) { peak = Math.max(peak, Math.abs(v)); sum += v * v; n++ } } return [peak, Math.sqrt(sum / n)] }, ms)
const say = (n, [pk, rms]) => { const ok = rms > 0.002 && pk < 1.6; if (!ok) bad++; console.log(ok ? 'ok  ' : 'FAIL', n, 'peak', pk.toFixed(2), 'rms', rms.toFixed(3)) }
await level(100); say('music, engine idle', await level(5000)); await p.keyboard.down('s'); say('reversing', await level(2500)); await p.keyboard.up('s')
for (const k of ['bump', 'cone', 'line', 'fold', 'brake', 'stamp', 'click', 'horn', 'bell', 'slide', 'splash', 'door']) { await p.evaluate(k => window.__s.audio.sfx(k), k); say(k, await level(500)) }
await b.close(); process.exit(bad ? 1 : 0)
