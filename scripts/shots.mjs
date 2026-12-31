// Usage: node scripts/shots.mjs [baseUrl] [name,name]. Writes to shots/ and prints console errors.
import { chromium } from 'playwright'
const base = process.argv[2] ?? 'http://localhost:4391', only = process.argv[3]?.split(',')
const b = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
const D = { width: 1280, height: 800 }, P = { width: 390, height: 844 }, L = { width: 844, height: 390 }
const list = [
  ['title-d', D, ''], ['title-p', P, ''], ['first-d', D, '?job=straight-back'], ['first-p', P, '?job=straight-back'], ['corner-l', L, '?job=the-corner'],
  ['booth-d', D, '?job=ticket-booth'], ['booth-p', P, '?job=ticket-booth'], ['neighbors-d', D, '?job=the-neighbors'], ['dark-d', D, '?job=after-dark'], ['ramp-d', D, '?job=off-the-lot'], ['sat-d', D, '?job=saturday'],
  ['alley-d', D, '?job=range-alley'], ['alley-p', P, '?job=range-alley'], ['door-d', D, '?job=door-14'], ['rain-d', D, '?job=blind-rain'], ['last-d', D, '?job=last-load'], ['site4-p', P, '?job=site-4'],
]
const todo = list.filter(([n]) => !only || only.includes(n))
const one = async ([n, vp, q]) => {
  const c = await b.newContext({ viewport: vp, deviceScaleFactor: vp === D ? 1 : 2, hasTouch: vp !== D, isMobile: vp !== D }), p = await c.newPage()
  p.on('console', m => ['error', 'warning'].includes(m.type()) && console.log(n, m.text().slice(0, 300))); p.on('pageerror', e => console.log(n, 'ERR', e.message))
  const r = await p.goto(base + '/' + q); if (!r.ok()) throw new Error(`${n}: HTTP ${r.status()}`); await p.waitForTimeout(1100)
  if (q) { await p.keyboard.press('s'); await p.evaluate(() => { const s = window.__s.ses; for (let i = 0; i < 200; i++) s.step({ gas: -1, wheel: null, turn: 0 }) }); await p.waitForTimeout(500) }
  await p.screenshot({ path: `shots/${n}.png` }); await c.close()
}
await Promise.all([0, 1, 2, 3].map(async () => { while (todo.length) await one(todo.shift()) }))
await b.close()
