// Frame rate, accessibility and a picture of every job. Usage: node scripts/check.mjs [baseUrl]
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
const base = process.argv[2] ?? 'http://localhost:4391', axe = readFileSync('node_modules/axe-core/axe.min.js', 'utf8')
const b = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
const fps = p => p.evaluate(() => new Promise(r => { const t = []; let l = performance.now(); const f = n => { t.push(n - l); l = n; t.length < 150 ? requestAnimationFrame(f) : (t.sort((a, b) => a - b), r({ median: +t[75].toFixed(1), p95: +t[142].toFixed(1), calls: window.__s.slow.render.calls, tris: window.__s.slow.render.triangles })) }; requestAnimationFrame(f) }))
for (const [n, vp, dpr, slow] of [['desktop', { width: 1440, height: 900 }, 1, 1], ['phone, CPU 4x slower', { width: 390, height: 844 }, 3, 4]]) {
  const c = await b.newContext({ viewport: vp, deviceScaleFactor: dpr, isMobile: dpr > 1, hasTouch: dpr > 1 }), p = await c.newPage(), s = await c.newCDPSession(p)
  await s.send('Emulation.setCPUThrottlingRate', { rate: slow })
  for (const j of ['the-neighbors', 'saturday', 'last-load']) { await p.goto(`${base}/?job=${j}`); await p.waitForTimeout(700); await p.keyboard.down('s'); console.log('frame ms', n, j, JSON.stringify(await fps(p))); await p.keyboard.up('s') }
  await c.close()
}
const c = await b.newContext({ viewport: { width: 1000, height: 640 } }), p = await c.newPage()
const audit = async n => { await p.addScriptTag({ content: axe }); const v = await p.evaluate(async () => (await window.axe.run()).violations.map(v => `${v.id} (${v.impact}) ${v.nodes.slice(0, 3).map(n => n.target).join(' | ')}`)); console.log('axe', n, v.length ? v : 'clean') }
await p.goto(base); await p.waitForTimeout(1600); await audit('title')
await p.click('[data-x=jobs]'); await audit('jobs'); await p.click('[data-x=own]'); await p.waitForTimeout(300); await audit('own spot')
await p.goto(base + '/?job=the-corner'); await p.waitForTimeout(500); await audit('driving'); await p.keyboard.press('Escape'); await audit('pause'); await p.click('[data-x=set]'); await audit('settings')
const ids = await p.evaluate(() => window.__s.LEVELS.map(l => l.id))
await Promise.all([0, 1, 2].map(async k => { const q = await c.newPage(); for (let i = k; i < ids.length; i += 3) { await q.goto(`${base}/?job=${ids[i]}`); await q.waitForFunction(() => window.__s); await q.evaluate(() => { if (window.__s.world.view === 'cab') dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' })) }); await q.waitForTimeout(650); await q.screenshot({ path: `shots/L${String(i).padStart(2, '0')}.png` }) } }))
await b.close()
