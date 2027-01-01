'use strict'
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const pkgPath = path.join(root, 'package.json')
const lockPath = path.join(root, 'package-lock.json')
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'))
const runNumber = process.env.GITHUB_RUN_NUMBER
if (!runNumber || !/^\d+$/.test(runNumber)) throw new Error('GITHUB_RUN_NUMBER is required to create a Beta build.')
const actor = String(process.env.GITHUB_ACTOR || '').trim().toLowerCase()
  .replace(/[^a-z0-9-]+/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 39).replace(/-$/g, '')
if (!actor) throw new Error('GITHUB_ACTOR is required to identify the Beta build author.')
const baseVersion = pkg.version.split('-')[0]
const version = `${baseVersion}-beta.${runNumber}.${actor}`
pkg.version = version
lock.version = version
lock.packages[''].version = version
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n')
fs.writeFileSync(lockPath, JSON.stringify(lock, null, 2) + '\n')
console.log(`[Yeek] Beta build version: ${version}`)
