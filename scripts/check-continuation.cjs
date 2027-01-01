'use strict'
const fs = require('node:fs')
const { execFileSync } = require('node:child_process')

const root = require('node:path').resolve(__dirname, '..')
const handoffPath = 'continuation/current.enc.json'
const meaningfulPrefixes = ['src/', 'electron/', 'tests/', 'scripts/', 'build/', 'docs/', 'continuation/', '.github/']
const meaningfulFiles = new Set(['AGENTS.md', 'README.md', 'package.json', 'package-lock.json', 'electron.vite.config.ts'])

function git(args) {
  return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
}

function requiresHandoffUpdate(paths) {
  return paths.some(file => meaningfulFiles.has(file) || file.endsWith('.md') || meaningfulPrefixes.some(prefix => file.startsWith(prefix)))
}

function hasHandoffUpdate(paths) {
  return paths.includes(handoffPath)
}

function changedPaths() {
  let base
  const eventPath = process.env.GITHUB_EVENT_PATH
  if (eventPath && fs.existsSync(eventPath)) {
    const event = JSON.parse(fs.readFileSync(eventPath, 'utf8'))
    if (event.pull_request?.base?.sha) base = event.pull_request.base.sha
    else if (event.before && !/^0+$/.test(event.before)) base = event.before
  }
  if (!base) {
    try { base = git(['rev-parse', 'HEAD^']) } catch { return [] }
  }
  return git(['diff', '--name-only', `${base}...HEAD`]).split(/\r?\n/).filter(Boolean)
}

function verify(paths) {
  if (!requiresHandoffUpdate(paths)) {
    console.log('No app, test, build, or project-document changes need a continuation handoff update.')
    return true
  }
  if (!hasHandoffUpdate(paths)) {
    console.error('This change updates Yeek code, tests, builds, or project guidance but not continuation/current.enc.json.')
    console.error('Update the private handoff, seal it with scripts/continuation.cjs, and commit only the encrypted output.')
    return false
  }
  console.log('Encrypted continuation handoff is updated with this change.')
  return true
}

if (require.main === module && !verify(changedPaths())) process.exitCode = 1

module.exports = { requiresHandoffUpdate, hasHandoffUpdate, verify }
