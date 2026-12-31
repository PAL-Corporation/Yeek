'use strict'
const fs = require('node:fs')
const path = require('node:path')
const root = __dirname
const pkg = require(path.join(root, 'package.json'))
const installer = path.join(root, 'release', pkg.build.productName + ' Setup ' + pkg.version + '.exe')
const appExe = path.join(root, 'release', 'win-unpacked', pkg.build.productName + '.exe')
const asar = path.join(root, 'release', 'win-unpacked', 'resources', 'app.asar')
const missing = [installer, appExe, asar].filter(file => !fs.existsSync(file))
if (missing.length) {
  console.error('[Yeek] Windows packaging is incomplete:')
  for (const file of missing) console.error('  - ' + path.relative(root, file))
  process.exit(1)
}
const stat = fs.statSync(installer)
if (!stat.isFile() || stat.size < 20 * 1024 * 1024) {
  console.error('[Yeek] Installer is missing or unexpectedly small (' + stat.size + ' bytes).')
  process.exit(1)
}
const signature = Buffer.alloc(2)
const fd = fs.openSync(installer, 'r')
fs.readSync(fd, signature, 0, 2, 0)
fs.closeSync(fd)
if (signature.toString('ascii') !== 'MZ') {
  console.error('[Yeek] Installer is not a valid Windows executable.')
  process.exit(1)
}
console.log('[Yeek] Windows installer verified: ' + path.relative(root, installer))
console.log('[Yeek] Size: ' + (stat.size / 1024 / 1024).toFixed(1) + ' MB')
console.log('[Yeek] Packaged Yeek executable and app.asar are present.')
