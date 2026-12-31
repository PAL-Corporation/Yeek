'use strict'
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const pkgPath = path.join(root, 'package.json')
const lockPath = path.join(root, 'package-lock.json')
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'))
const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'))
const runNumber = process.env.GITHUB_RUN_NUMBER
if (!runNumber || !/^\d+$/.test(runNumber)) throw new Error('GITHUB_RUN_NUMBER is required to create a preview version.')
const stableVersion = pkg.version.split('-')[0]
const version = `${stableVersion}-preview.${runNumber}`
pkg.version = version
lock.version = version
lock.packages[''].version = version
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2) + '\n')
fs.writeFileSync(lockPath, JSON.stringify(lock, null, 2) + '\n')
console.log(`[Yeek] Preview build version: ${version}`)
