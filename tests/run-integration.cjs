const { mkdtempSync, mkdirSync, rmSync } = require('node:fs')
const { join, resolve } = require('node:path')
const { execFileSync } = require('node:child_process')
const { buildSync } = require('esbuild')

const root = resolve(__dirname, '..')
const temp = mkdtempSync(join(root, '.yeek-test-'))
try {
  const data = join(temp, 'data')
  mkdirSync(data)
  execFileSync('javac', ['-d', temp, join(__dirname, 'ServerFixture.java')], { stdio: 'inherit' })
  const jar = join(temp, 'server.jar')
  execFileSync('jar', ['--create', '--file', jar, '--main-class', 'ServerFixture', '-C', temp, 'ServerFixture.class'], { stdio: 'inherit' })
  const entry = join(temp, 'integration.cjs')
  buildSync({ entryPoints: [join(__dirname, 'service.integration.ts')], outfile: entry, bundle: true, platform: 'node', format: 'cjs', external: ['electron'] })
  execFileSync(require('electron'), [entry], { cwd: root, stdio: 'inherit', windowsHide: true, timeout: process.env.YEEK_TEST_MINECRAFT === '1' ? 900000 : 120000, env: { ...process.env, YEEK_TEST_DATA: data, YEEK_TEST_JAR: jar } })
  const uiEntry = join(temp, 'ui.cjs')
  const uiData = join(temp, 'ui-data')
  mkdirSync(uiData)
  buildSync({ entryPoints: [join(__dirname, 'ui.integration.ts')], outfile: uiEntry, bundle: true, platform: 'node', format: 'cjs', external: ['electron'] })
  execFileSync(require('electron'), [uiEntry], { cwd: root, stdio: 'inherit', windowsHide: true, timeout: 120000, env: { ...process.env, YEEK_TEST_DATA: uiData } })
} finally {
  rmSync(temp, { recursive: true, force: true })
}
