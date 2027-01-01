import { app, BrowserWindow, ipcMain } from 'electron'
import { registerYeekService } from '../electron/yeek-service'
import { join } from 'node:path'
import * as fs from 'node:fs/promises'
import assert from 'node:assert/strict'

app.setPath('userData', process.env.YEEK_TEST_DATA!)
app.whenReady().then(async () => {
  const root = process.cwd()
  await registerYeekService(() => win)
  ipcMain.handle('app:version', () => 'test')
  ipcMain.handle('update:state', () => ({ status: 'not-available', currentVersion: 'test' }))
  ipcMain.handle('update:check', () => ({ status: 'not-available', currentVersion: 'test' }))
  const win = new BrowserWindow({ show: false, width: 1672, height: 941, useContentSize: true,
    webPreferences: { preload: join(root, 'out/preload/preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false } })
  await win.loadFile(join(root, 'out/renderer/index.html'))
  const run = (code: string) => win.webContents.executeJavaScript(code)
  const wait = () => new Promise(resolve => setTimeout(resolve, 350))
  await run("localStorage.setItem('yeek-user','TestUser'); location.reload()")
  await wait()
  for (const [width, height] of [[1672,941],[1280,720],[850,600],[560,480]]) {
    win.setContentSize(width, height)
    await wait()
    for (const page of ['Home','Servers','Settings','Backup & Restore','About']) {
      const clicked = await run(`(() => { const b = document.querySelector('[aria-label="${page}"]'); if (!b) return false; b.click(); return true })()`)
      assert.ok(clicked, 'Navigation available: ' + page)
      await wait()
      const metrics = await run(`(() => { const p = document.querySelector('.page-scroll'); return p && { width: p.clientWidth, content: p.scrollWidth } })()`)
      assert.ok(metrics && metrics.content <= metrics.width + 1, `${page} overflows at ${width}x${height}: ${JSON.stringify(metrics)}`)
    }
  }
  if (process.env.YEEK_TEST_SCREENSHOT) {
    win.setContentSize(1672, 941)
    await run(`document.querySelector('[aria-label="Home"]').click()`)
    await wait()
    await fs.writeFile(process.env.YEEK_TEST_SCREENSHOT, (await win.webContents.capturePage()).toPNG())
  }
  console.log('Yeek UI checks passed at four window sizes across five pages.')
  win.destroy()
  app.exit(0)
}).catch(error => { console.error(error); app.exit(1) })
