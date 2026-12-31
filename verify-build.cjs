'use strict'
const fs = require('node:fs')
const path = require('node:path')
const root = __dirname
const required = ['out/main/main.js', 'out/preload/preload.js', 'out/renderer/index.html']
const missing = required.filter(file => !fs.existsSync(path.join(root, file)))
if (missing.length) {
  console.error('[Yeek] Build output is incomplete:')
  for (const file of missing) console.error('  - ' + file)
  process.exit(1)
}
const main = fs.readFileSync(path.join(root, 'out/main/main.js'), 'utf8')
const preload = fs.readFileSync(path.join(root, 'out/preload/preload.js'), 'utf8')
const html = fs.readFileSync(path.join(root, 'out/renderer/index.html'), 'utf8')
for (const marker of ['server:create', 'modrinth:search', 'backup:create']) {
  if (!main.includes(marker)) { console.error('[Yeek] Missing packaged main-process feature marker: ' + marker); process.exit(1) }
}
if (!preload.includes('yeek:event')) { console.error('[Yeek] Packaged preload event bridge is missing.'); process.exit(1) }
const assets = [...html.matchAll(/(?:src|href)="([^"]+\/assets\/[^"]+)"/g)].map(match => match[1])
if (!assets.length || assets.some(asset => !fs.existsSync(path.join(root, 'out/renderer', asset.replace(/^\.\//, ''))))) {
  console.error('[Yeek] Renderer HTML points to a missing asset.')
  process.exit(1)
}
console.log('[Yeek] Main, preload, renderer and referenced assets verified.')
