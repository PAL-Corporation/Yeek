import { app, BrowserWindow, ipcMain } from 'electron'
import { registerYeekService } from '../electron/yeek-service'
import { join } from 'node:path'
import * as fs from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import assert from 'node:assert/strict'

app.setPath('userData', process.env.YEEK_TEST_DATA!)
app.whenReady().then(async () => {
  const root = process.cwd()
  const serverRoot = join(process.env.YEEK_TEST_DATA!, 'servers')
  await fs.mkdir(serverRoot, { recursive: true })
  const servers = ['Survival','Creative'].map((name, i) => ({
    id: randomUUID(), name, software: i ? 'Paper' : 'Fabric', minecraftVersion: '1.21.1',
    initialMemory: 2, maxMemory: 4, eulaAccepted: true, installed: true,
    favorite: false, backupHours: 0, createdAt: new Date().toISOString()
  }))
  for (const server of servers) {
    await fs.mkdir(join(serverRoot, server.id), { recursive: true })
    await fs.writeFile(join(serverRoot, server.id, 'server.properties'), 'online-mode=true\ndifficulty=normal\nmax-players=20\n')
  }
  await fs.writeFile(join(serverRoot, 'index.json'), JSON.stringify(servers))
  await registerYeekService(() => win)
  ipcMain.removeHandler('server:versions')
  ipcMain.handle('server:versions', () => ['1.21.1','1.20.4'])
  let javaReady = true
  ipcMain.removeHandler('java:status')
  ipcMain.handle('java:status', () => ({ major: 21, ready: javaReady, managed: false, canInstall: true }))
  ipcMain.removeHandler('java:install')
  ipcMain.handle('java:install', () => { javaReady = true; return { major: 21, ready: true, managed: true, canInstall: true } })
  ipcMain.handle('app:version', () => 'test')
  ipcMain.handle('update:state', () => ({ status: 'not-available', currentVersion: 'test' }))
  ipcMain.handle('update:check', () => ({ status: 'not-available', currentVersion: 'test' }))
  const win = new BrowserWindow({ show: false, width: 1672, height: 941, useContentSize: true,
    webPreferences: { preload: join(root, 'out/preload/preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false, backgroundThrottling: false } })
  await win.loadFile(join(root, 'out/renderer/index.html'))
  if (process.env.YEEK_TEST_SCREENSHOT) {
    await win.webContents.insertCSS('*, *::before, *::after { animation-duration: .01ms !important; transition-duration: 0ms !important; }')
    win.showInactive()
  }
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
    await run(`document.querySelector('[aria-label="Servers"]').click()`)
    await wait()
    await run(`[...document.querySelectorAll('.server-tabbar button')].find(b => b.textContent === 'Properties').click()`)
    await wait()
    const cards = await run(`[...document.querySelectorAll('.property-card')].map(e => ({width:e.clientWidth, content:e.scrollWidth}))`)
    assert.ok(cards.length > 0 && cards.every((c: any) => c.content <= c.width + 1), 'Property cards overflow at ' + width)
    if (width === 1672 && process.env.YEEK_TEST_SCREENSHOT) await fs.writeFile(process.env.YEEK_TEST_SCREENSHOT.replace('.png','-server.png'), (await win.webContents.capturePage()).toPNG())
    await run(`document.querySelector('.server-manager-toolbar .button').click()`)
    await wait()
    assert.ok(await run(`Boolean(document.querySelector('[role="dialog"] .edition-card.selected'))`))
    if (width === 1280) {
      const models = new Set<string>()
      for (let i=0;i<5;i++) {
        await run(`document.querySelectorAll('.edition-card')[${i}].click()`)
        await wait()
        models.add(await run(`document.querySelector('.model-art').innerHTML`))
      }
      assert.equal(models.size,5,'Each software has a distinct model')
      javaReady = false
      await run(`document.querySelectorAll('.edition-card')[0].click()`)
      await wait()
    }
    if (width === 1672 && process.env.YEEK_TEST_SCREENSHOT) await fs.writeFile(process.env.YEEK_TEST_SCREENSHOT.replace('.png','-wizard.png'), (await win.webContents.capturePage()).toPNG())
    await run(`document.querySelector('.wizard-footer .primary').click()`)
    await wait()
    assert.ok(await run(`Boolean(document.querySelector('.memory-config'))`),'World setup opens at '+width)
    if (width === 1280) {
      assert.ok(await run(`Boolean(document.querySelector('.runtime-action'))`))
      await run(`document.querySelector('.runtime-action').click()`)
      await wait()
      assert.ok(await run(`Boolean(document.querySelector('.runtime-ready'))`))
    }
    await run(`(() => { const input = document.querySelector('.wizard-field input'); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'Test World'); input.dispatchEvent(new Event('input',{bubbles:true})); })()`)
    await wait()
    await run(`document.querySelector('.wizard-footer .primary').click()`)
    await wait()
    assert.ok(await run(`Boolean(document.querySelector('.review-list'))`))
    await run(`document.querySelector('[aria-label="Close server wizard"]').click()`)
    await wait()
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
