'use strict'
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const files = ['package.json', 'package-lock.json'].map(name => path.join(root, name))
const originals = files.map(file => fs.readFileSync(file))
const run = (script, env) => spawnSync(process.execPath, [path.join(root, 'scripts', script)], { cwd: root, env: { ...process.env, ...env }, encoding: 'utf8' })
try {
  const beta = run('set-beta-version.cjs', { GITHUB_RUN_NUMBER: '91013', GITHUB_ACTOR: 'Codex User' })
  assert.equal(beta.status, 0, beta.stderr || beta.stdout)
  assert.equal(JSON.parse(fs.readFileSync(files[0], 'utf8')).version, '0.1.2-beta.91013.codex-user')
  assert.equal(run('set-beta-version.cjs', { GITHUB_RUN_NUMBER: '91013', GITHUB_ACTOR: '' }).status, 1, 'Beta builds require an author name')
  const stable = run('set-release-version.cjs', { GITHUB_REF: 'refs/heads/main', YEEK_RELEASE_VERSION: '0.1.2' })
  assert.equal(stable.status, 0, stable.stderr || stable.stdout)
  assert.equal(JSON.parse(fs.readFileSync(files[0], 'utf8')).version, '0.1.2')
  assert.notEqual(run('set-release-version.cjs', { GITHUB_REF: 'refs/heads/main', YEEK_RELEASE_VERSION: '' }).status, 0)
  assert.notEqual(run('set-release-version.cjs', { GITHUB_REF: 'refs/heads/other', YEEK_RELEASE_VERSION: '0.1.3' }).status, 0)
  console.log('Beta numbering and explicitly requested stable release checks passed.')
} finally {
  files.forEach((file, i) => fs.writeFileSync(file, originals[i]))
}
