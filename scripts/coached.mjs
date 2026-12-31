// Follows only the words on screen, with keys, on guided jobs. Usage: node scripts/coached.mjs [baseUrl]
import { chromium } from 'playwright'
const base = process.argv[2] ?? 'http://localhost:4391', only = process.argv[3]?.split(','), b = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
let bad = 0
await Promise.all(['over-one', 'the-corner', 'folded', 'site-4', 'empty-ramp', 'range-alley'].filter(j => !only || only.includes(j)).map(async job => {
  const p = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage(), t = Date.now(); let down = new Set(), last = ''
  const hold = async want => { for (const k of down) if (!want.has(k)) await p.keyboard.up(k); for (const k of want) if (!down.has(k)) await p.keyboard.down(k); down = want }
  await p.goto(`${base}/?job=${job}`); await p.waitForFunction(() => window.__s)
  await p.evaluate(() => { let l = performance.now(); window.__gap = 0; const f = n => { window.__gap = Math.max(window.__gap, n - l); l = n; requestAnimationFrame(f) }; requestAnimationFrame(f) })
  let done = false, shot = false
  while (!done && Date.now() - t < (job === "range-alley" ? 75000 : 50000)) {
    const m = await p.evaluate(() => ({ s: document.querySelector('.say').textContent, d: !!window.__s.ses?.done })); done = m.d
    if (process.env.TRACE && m.s !== last) { last = m.s; console.log(job, ((Date.now() - t) / 1000).toFixed(1), m.s, await p.evaluate(() => { const s = window.__s.ses; return [s.p.x, s.p.y, s.fold, s.p.d].map(n => n.toFixed(2)).join(' ') })) }
    const want = new Set(), fwd = /forward/i.test(m.s) && !/Reverse again/.test(m.s)
    if (!/Let go/.test(m.s)) want.add(fwd ? 'ArrowUp' : 'ArrowDown')
    if (/steering left/.test(m.s)) want.add('ArrowLeft'); if (/steering right/.test(m.s)) want.add('ArrowRight')
    if (/wheel left/.test(m.s)) want.add('ArrowLeft'); if (/wheel right/.test(m.s)) want.add('ArrowRight')
    await hold(want); await p.waitForTimeout(90)
    if (!shot && Date.now() - t > 14000) { shot = true; if (job === 'the-corner' || job === 'site-4') await p.screenshot({ path: `shots/mid-${job}.png` }) }
  }
  await hold(new Set()); if (!done) bad++
  console.log(done ? 'ok  ' : 'FAIL', job, `${((Date.now() - t) / 1000).toFixed(0)} s`, await p.evaluate(() => { const s = window.__s.ses; return s ? `touches ${s.touches}, pull-ups ${s.pulls}, longest frame ${Math.round(window.__gap)} ms` : '' }))
}))
await b.close(); process.exit(bad ? 1 : 0)
