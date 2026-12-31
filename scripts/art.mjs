// Renders the share image and touch icon from the real game. Usage: node scripts/art.mjs
import { chromium } from 'playwright'
import { readFileSync } from 'node:fs'
const b = await chromium.launch({ args: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] })
const p = await b.newPage({ viewport: { width: 1200, height: 630 } })
await p.goto('http://localhost:4391/'); await p.waitForTimeout(6500)
await p.addStyleTag({ content: '.title{width:560px!important}.title>*:not(h1):not(.stripes):not(.lead){display:none!important}.title h1{font-size:104px!important}.title .lead{font-size:38px!important}' })
await p.waitForTimeout(300); await p.screenshot({ path: 'public/social.jpg', type: 'jpeg', quality: 86 })
const i = await b.newPage({ viewport: { width: 180, height: 180 } })
await i.setContent(`<style>*{margin:0}svg{width:180px;height:180px;display:block}</style>${readFileSync('public/icon.svg', 'utf8')}`); await i.screenshot({ path: 'public/icon-180.png' })
await b.close()
