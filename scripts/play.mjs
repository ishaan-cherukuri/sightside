// Plays the built game in a real browser. Usage: node scripts/play.mjs [baseUrl]
import { chromium } from 'playwright'
const base = process.argv[2] ?? 'http://localhost:4391', only = process.argv[3]?.split(',')
const b = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
let bad = 0
const ok = (c, m) => { if (!c) bad++; console.log(c ? 'ok  ' : 'FAIL', m) }
const open = async (vp, q = '', extra = {}) => {
  const c = await b.newContext({ viewport: vp, ...extra }), p = await c.newPage(); p.setDefaultTimeout(5000)
  p.on('pageerror', e => ok(false, 'page error: ' + e.message)); p.on('console', m => m.type() === 'error' && ok(false, 'console: ' + m.text().slice(0, 200)))
  await p.goto(base + '/' + q); await p.waitForFunction(() => window.__s); await p.waitForTimeout(400); return p
}
const D = { width: 1280, height: 800 }, P = { width: 390, height: 844 }, touch = { hasTouch: true, isMobile: true, deviceScaleFactor: 2 }

async function jobsIn(q) {
  const p = await open(D)
  const all = await p.evaluate(() => window.__s.LEVELS.map(l => l.id)), ids = all.slice(q * 7, q * 7 + 7)
  for (const id of ids) {
    await p.evaluate(i => { window.__s.start(i) }, id)
    const done = await p.evaluate(() => window.__s.auto())
    await p.waitForSelector('dialog .stamps', { timeout: 2500 }).catch(() => {})
    const n = await p.locator('dialog .stamps .on').count()
    if (!done || n < 3) ok(false, `${id}: done ${done}, stamps ${n}`)
  }
  const s = await p.evaluate(() => JSON.parse(localStorage.getItem(Object.keys(localStorage)[0])))
  ok(Object.keys(s.stamps).length === ids.length, `jobs ${q * 7 + 1} to ${q * 7 + ids.length} finish through the interface and save`)
  if (q < 3) return
  await p.click('[data-x=next]'); ok(await p.getByText('Good night, driver').isVisible(), 'ending appears after the last job')
  await p.screenshot({ path: 'shots/ending.png' })
  await p.click('[data-x=jobs]'); await p.screenshot({ path: 'shots/jobs.png' })
  await p.reload(); await p.waitForTimeout(500); await p.click('[data-x=jobs]'); ok(await p.locator('.marks .on').count() === 20, 'stamps survive a reload')
}
const jobs1 = () => jobsIn(0), jobs2 = () => jobsIn(1), jobs3 = () => jobsIn(2), jobs4 = () => jobsIn(3)
async function firstRun() { // a stranger with a keyboard
  const p = await open(D), t = Date.now()
  await p.click('.go.big'); await p.waitForTimeout(150); await p.keyboard.down('ArrowDown'); await p.waitForTimeout(700)
  ok(await p.evaluate(() => window.__s.ses.v < 0), `backing up ${((Date.now() - t) / 1000).toFixed(1)} s after pressing Start`)
  for (let i = 0; i < 160 && !(await p.evaluate(() => window.__s.ses?.done)); i++) { // follow the on-screen advice only
    const m = await p.evaluate(() => document.querySelector('.say').textContent), k = /wheel left/.test(m) ? 'ArrowLeft' : /wheel right/.test(m) ? 'ArrowRight' : null
    if (process.env.TRACE && i % 8 === 0) console.log(m, await p.evaluate(() => { const s = window.__s.ses; return [s.p.x, s.p.y, s.p.h, s.fold, s.p.d, s.v].map(n => n.toFixed(2)).join(' ') }))
    if (/Let go/.test(m)) await p.keyboard.up('ArrowDown')
    if (/Go forward/.test(m)) { await p.keyboard.up('ArrowDown'); await p.keyboard.down('ArrowUp'); await p.waitForTimeout(1200); await p.keyboard.up('ArrowUp'); await p.keyboard.down('ArrowDown'); continue }
    if (k) { await p.keyboard.down(k); await p.waitForTimeout(130); await p.keyboard.up(k) } else await p.waitForTimeout(130)
  }
  await p.waitForTimeout(1500); ok(await p.locator('dialog .stamps').isVisible(), `first job done by following the coach line, ${((Date.now() - t) / 1000).toFixed(0)} s`)
  await p.screenshot({ path: 'shots/result.png' })
  await p.click('[data-x=back]'); await p.waitForTimeout(500); await p.click('[data-f=done]'); ok(await p.locator('dialog .stamps').isVisible(), 'replay opens and closes')
  await p.keyboard.press('Escape'); ok(await p.locator('ol.jobs').first().isVisible(), 'Escape leaves the result for the job list')
}
async function phone() {
  const p = await open(P, '', touch)
  await p.tap('.go.big'); await p.waitForTimeout(300)
  const c = await p.context().newCDPSession(p), w = await p.locator('#wheel').boundingBox(), r = await p.locator('[data-p=r]').boundingBox()
  const cx = w.x + w.width / 2, cy = w.y + w.height / 2, R = w.width * 0.4
  const pt = (a, id = 1) => ({ x: cx + R * Math.cos(a), y: cy + R * Math.sin(a), id }), ped = { x: r.x + 40, y: r.y + 60, id: 2 }
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [ped] })
  await c.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [ped, pt(Math.PI / 2)] })
  for (let i = 1; i <= 12; i++) { await c.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [ped, pt(Math.PI / 2 - i * 0.12)] }); await p.waitForTimeout(30) }
  const s = await p.evaluate(() => ({ v: window.__s.ses.v, d: window.__s.ses.p.d }))
  ok(s.v < 0 && s.d > 0.03, `phone: pedal and wheel work together (v ${s.v.toFixed(2)}, wheels ${s.d.toFixed(2)}, bottom of the wheel dragged right)`)
  await c.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  await p.waitForTimeout(200); await p.tap('[data-a=demo]'); await p.waitForTimeout(1500); await p.screenshot({ path: 'shots/demo-p.png' }); await p.tap('[data-f=done]')
  await p.tap('[data-a=pause]'); await p.waitForTimeout(200); await p.screenshot({ path: 'shots/pause-p.png' }); await p.tap('[data-x=jobs]'); await p.waitForTimeout(300); await p.screenshot({ path: 'shots/jobs-p.png' })
  ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'phone: no sideways scroll')
  await p.tap('[data-x=own]'); await p.waitForTimeout(500); await p.screenshot({ path: 'shots/own-p.png' })
}
async function ownSpot() {
  const p = await open(D); await p.click('[data-x=own]'); await p.waitForTimeout(400)
  await p.locator('[name=sides][value=wall]').check(); await p.locator('[name=w]').fill('3.5'); await p.locator('[name=name]').fill('Back <b>lane</b>'); await p.waitForTimeout(700); await p.screenshot({ path: 'shots/own.png' })
  await p.click('[data-x=go]'); await p.waitForTimeout(300); const u = p.url(); ok(/spot=/.test(u), 'own spot starts and its link is in the address bar')
  const q = await open(D, u.slice(u.indexOf('?'))); ok(await q.evaluate(() => window.__s.mode === 'play' && window.__s.ses.level.custom), 'shared link opens straight into play')
  ok(await q.locator('.say b b').count() === 0, 'spot names cannot inject markup')
  await q.evaluate(() => window.__s.auto()); await q.waitForSelector('dialog .stamps'); ok(true, 'own spot can be finished')
  const z = await open(D, '?spot=%F0garbage'.replace('%F0', 'zz')); ok(await z.locator('.go.big').isVisible(), 'a broken link falls back to the title')
}
async function settings() {
  const p = await open(D); await p.click('[data-x=set]'); await p.waitForTimeout(200)
  await p.locator('[data-r=text]').fill('1.5'); await p.locator('[data-k=reverse]').click(); await p.keyboard.press('x'); await p.locator('[data-c=calm]').check(); await p.screenshot({ path: 'shots/settings.png' }); await p.click('[data-x=ok]')
  await p.reload(); await p.waitForTimeout(500); await p.screenshot({ path: 'shots/title-big.png' }); await p.click('.go.big'); await p.keyboard.down('x'); await p.waitForTimeout(500)
  ok(await p.evaluate(() => window.__s.ses.v < 0), 'remapped key works after a reload'); await p.keyboard.up('x'); await p.screenshot({ path: 'shots/big-d.png' })
  await p.keyboard.press('Escape'); await p.waitForTimeout(200); ok(await p.evaluate(() => document.activeElement.closest('dialog') !== null), 'pause takes keyboard focus')
  await p.keyboard.press('Escape'); await p.keyboard.press('v'); await p.waitForTimeout(600); await p.keyboard.press('l'); await p.waitForTimeout(900); await p.screenshot({ path: 'shots/look.png' })
  ok(await p.evaluate(() => window.__s.ses.looks === 1 && window.__s.world.view === 'look'), 'getting out to look works from the cab')
}
await Promise.all([jobs1, jobs2, jobs3, jobs4, firstRun, phone, ownSpot, settings].filter(f => !only || only.includes(f.name)).map(f => f().catch(e => ok(false, `${f.name}: ${e.message.slice(0, 300)}`))))
await b.close(); console.log(bad ? `${bad} failed` : 'all passed'); process.exit(bad ? 1 : 0)
