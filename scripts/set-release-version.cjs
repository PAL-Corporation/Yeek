'use strict'
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const pkgPath = path.join(root, 'package.json')
const lockPath = path.join(root, 'package-lock.json')
const version = String(process.env.YEEK_RELEASE_VERSION || '').trim()
if (process.env.GITHUB_REF !== 'refs/heads/main') throw new Error('Stable releases must be created manually from main.')
if (!/^\d+\.\d+\.\d+$/.test(version)) throw new Error('An explicitly requested stable version like 0.1.2 is required.')
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'))
const baseline=pkg.version.split('-')[0].split('.').map(Number)
const requested=version.split('.').map(Number)
for(let i=0;i<3;i++)if(requested[i]!==baseline[i]){
  if(requested[i]<baseline[i])throw new Error('The requested stable version must not be lower than '+baseline.join('.')+'.')
  break
}
pkg.version = version
lock.version = version
lock.packages[''].version = version
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n')
fs.writeFileSync(lockPath, JSON.stringify(lock, null, 2) + '\n')
console.log(`[Yeek] Explicit stable release version: ${version}`)
