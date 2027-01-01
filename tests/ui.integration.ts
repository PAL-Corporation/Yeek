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
    await fs.writeFile(join(serverRoot,server.id,'config.yml'),'name: '+server.name+'\n')
  }
  await fs.writeFile(join(serverRoot, 'index.json'), JSON.stringify(servers))
  await registerYeekService(() => win)
  ipcMain.removeHandler('server:list')
  ipcMain.handle('server:list', async () => {
    await new Promise(resolve => setTimeout(resolve, 650))
    return servers.map(server => ({ ...server, status: 'Offline', directory: join(serverRoot, server.id), ready: false }))
  })
  ipcMain.removeHandler('server:versions')
  ipcMain.handle('server:versions', () => ['1.21.1','1.20.4'])
  let javaReady = true
  let javaStatusFails = false
  let versionFailures = 0
  let betaUpdates = false
  let installedModrinth: [string,string,string|undefined] | undefined
  let lastVersionContext: [string,string,string,string] | undefined
  ipcMain.removeHandler('java:status')
  ipcMain.handle('java:status', () => {
    if (javaStatusFails) throw new Error('Runtime scan failed')
    return { major: 21, ready: javaReady, managed: false, canInstall: true }
  })
  ipcMain.removeHandler('java:install')
  ipcMain.handle('java:install', () => { javaReady = true; return { major: 21, ready: true, managed: true, canInstall: true } })
  const giantIcon='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="4096" height="2048"><rect width="4096" height="2048" fill="#58cbe8"/></svg>')
  const projects=[
    {project_id:'test1',title:'Test Project',description:'A project with oversized artwork.',author:'Tester',downloads:1200,icon_url:giantIcon},
    {project_id:'test2',title:'Test Broken',description:'A project with invalid artwork.',author:'Tester',downloads:12,icon_url:'data:image/png;base64,AAAA'}
  ]
  ipcMain.removeHandler('modrinth:search')
  ipcMain.handle('modrinth:search',()=>projects)
  ipcMain.removeHandler('modrinth:versions')
  ipcMain.handle('modrinth:versions',(_event, project:string, gameVersion:string, software:string, kind:string)=>{
    lastVersionContext=[project,gameVersion,software,kind]
    if(project==='test2' && versionFailures++===0)throw new Error('Temporary version failure')
    if(project==='test1')return Array.from({length:12},(_,i)=>({id:'version-'+i,version_number:'1.'+i,loaders:['fabric'],game_versions:['1.21.1','1.20.4']}))
    return [{id:'version1',version_number:'1.0',loaders:['fabric'],game_versions:['1.21.1']}]
  })
  ipcMain.removeHandler('modrinth:install')
  ipcMain.handle('modrinth:install',(_event,serverId:string,projectId:string,versionId?:string)=>{installedModrinth=[serverId,projectId,versionId];return 'Installed'})
  ipcMain.handle('app:version', () => 'test')
  ipcMain.handle('update:state', () => ({ status: 'not-available', currentVersion: 'test' }))
  ipcMain.handle('update:set-beta', (_event, enabled: boolean) => { betaUpdates = Boolean(enabled); return betaUpdates })
  ipcMain.handle('update:check', () => ({ status: 'not-available', currentVersion: 'test' }))
  const win = new BrowserWindow({ show: false, width: 1672, height: 941, useContentSize: true,
    webPreferences: { preload: join(root, 'out/preload/preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false } })
  // This isolated UI harness does not load electron/main.ts, so mirror the
  // native window listener that the production app registers there.
  ipcMain.removeAllListeners('window:toggle-maximize')
  ipcMain.on('window:toggle-maximize', () => { win.isMaximized() ? win.unmaximize() : win.maximize() })
  await win.loadFile(join(root, 'out/renderer/index.html'))
  if (process.env.YEEK_TEST_SCREENSHOT) {
    await win.webContents.insertCSS('*, *::before, *::after { animation-duration: .01ms !important; transition-duration: 0ms !important; }')
    win.showInactive()
  }
  const run = (code: string) => win.webContents.executeJavaScript(code)
  const wait = () => new Promise(resolve => setTimeout(resolve, 350))
  const sendServerMetadata = (minecraftVersion: string, software = servers[0].software) => {
    servers[0].minecraftVersion = minecraftVersion
    servers[0].software = software
    win.webContents.send('yeek:event', { type: 'servers', servers: servers.map(server => ({
      ...server, status: 'Offline', directory: join(serverRoot, server.id), ready: false
    })) })
  }
  await run("localStorage.setItem('yeek-user','TestUser');localStorage.setItem('yeek-theme','light');location.reload()")
  await wait()
  assert.equal(await run(`document.querySelector('.workspace-loading')?.getAttribute('aria-busy')`),'true','A delayed local server read shows the workspace loading state')
  await new Promise(resolve => setTimeout(resolve, 500))
  await wait()
  assert.equal(await run(`Boolean(document.querySelector('.workspace-loading'))`),false,'Workspace content appears after local server data loads')
  for (const [width, height] of [[1672,941],[1280,720],[850,600],[560,480]]) {
    win.setContentSize(width, height)
    await wait()
    for (const page of ['Home','Servers','Settings','Backup & Restore','About']) {
      const clicked = await run(`(() => { const b = document.querySelector('[aria-label="${page}"]'); if (!b) return false; b.click(); return true })()`)
      assert.ok(clicked, 'Navigation available: ' + page)
      await wait()
      const metrics = await run(`(() => { const p = document.querySelector('.page-scroll'); return p && { width: p.clientWidth, content: p.scrollWidth } })()`)
      assert.ok(metrics && metrics.content <= metrics.width + 1, `${page} overflows at ${width}x${height}: ${JSON.stringify(metrics)}`)
      if(page==='Settings'){
        const control=await run(`(()=>{const s=document.querySelector('[aria-label="Beta updates"]');if(!s)return null;const r=s.getBoundingClientRect();return {right:r.right,checked:s.getAttribute('aria-checked')}})()`)
        assert.ok(control&&control.right<=width+1,`Beta update control stays inside the ${width}px window`)
        assert.equal(control.checked,'false','Stable-only channel remains selected at every window size')
      }
    }
    if(width===1672){
      const hitRegions=await run("Array.from(document.querySelectorAll('.header-tools button')).map(el=>getComputedStyle(el).getPropertyValue('-webkit-app-region'))")
      assert.deepEqual(hitRegions,['no-drag','no-drag','no-drag','no-drag'],'Notification and window controls are excluded from the draggable titlebar')
      assert.equal(await run("Boolean(document.querySelector('.theme-options')||Array.from(document.querySelectorAll('button')).some(button=>button.getAttribute('aria-label')?.startsWith('Switch to ')))"),false,'The workspace has one Studio theme and no theme switch')
      assert.equal(await run("document.documentElement.dataset.theme||'studio'"),'studio','Legacy color preferences cannot change the single Studio theme')
      assert.equal(await run("document.querySelector('.app-shell')?.classList.contains('light')"),false,'Legacy light mode is not applied')
      await run(`document.querySelector('[aria-label="Maximize"]').click()`);await wait()
      assert.equal(win.isMaximized(),true,'Maximize button changes the native window state')
      await run(`document.querySelector('[aria-label="Maximize"]').click()`);await wait()
      assert.equal(win.isMaximized(),false,'Maximize button restores the native window state')
      await run(`document.querySelector('[aria-label="Settings"]').click()`);await wait()
      assert.equal(await run("Boolean(document.querySelector('.theme-options'))"),false,'Settings does not expose a theme picker')
      await run(`document.querySelector('[aria-label="About"]').click()`);await wait()
      assert.ok(await run("['BETA BUILD','LOCAL PREVIEW'].includes(document.querySelector('.about-channel')?.textContent.trim())"),'About labels Beta builds and development previews distinctly')
      assert.equal(await run("document.querySelector('.about-page')?.textContent.includes('Stable release')"),false,'Preview builds are not described as stable releases')
      await run(`document.querySelector('[aria-label="Profile menu"]').click()`);await wait()
      await run(`[...document.querySelectorAll('.profile-popover button')].find(b=>b.textContent.includes('Switch local users')).click()`);await wait()
      assert.ok(await run(`Boolean(document.querySelector('.local-user-row')?.textContent.includes('TestUser'))`),'Existing profile is migrated into the picker')
      await run(`document.querySelector('.local-user-create').click()`);await wait()
      await run(`(()=>{const input=document.querySelector('#new-local-user');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(input,'SecondUser');input.dispatchEvent(new Event('input',{bubbles:true}))})()`);await wait()
      await run(`document.querySelector('.local-user-dialog form').requestSubmit()`);await wait()
      assert.equal(await run(`localStorage.getItem('yeek-user')`),'SecondUser','New user becomes active')
      assert.deepEqual(await run(`JSON.parse(localStorage.getItem('yeek-local-profiles'))`),['TestUser','SecondUser'],'Both users are saved')
      await run(`document.querySelector('[aria-label="Profile menu"]').click()`);await wait()
      await run(`[...document.querySelectorAll('.profile-popover button')].find(b=>b.textContent.includes('Switch local users')).click()`);await wait()
      await run(`[...document.querySelectorAll('.local-user-row')].find(b=>b.textContent.includes('TestUser')).click()`);await wait()
      assert.equal(await run(`localStorage.getItem('yeek-user')`),'TestUser','Saved user switches without typing')
      await run(`document.querySelector('[aria-label="Instances"]').click()`)
      await wait()
      assert.ok(await run(`Boolean(document.querySelector('.instance-panel'))`),'Instance monitor renders')
      await run(`document.querySelector('[aria-label="Notifications"]').click()`)
      await wait()
      assert.ok(await run(`Boolean(document.querySelector('.notification-popover'))`),'Notifications open')
      await run(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`)
      await wait()
      await run(`document.querySelector('[aria-label="Home"]').click()`)
      await wait()
      assert.ok(await run(`Boolean(document.querySelector('.welcome-art')&&document.querySelector('.mascot-hit'))`),'Reference artwork and mascot interaction render')
      await run(`document.querySelector('[aria-label="Settings"]').click()`)
      await wait()
      assert.equal(await run(`document.querySelector('[aria-label="Beta updates"]')?.getAttribute('aria-checked')`),'false','Stable updates are the default')
      assert.equal(await run(`document.querySelector('.channel-state')?.textContent`),'OFF','The selected stable channel is visibly identified')
      await run(`document.querySelector('[aria-label="Beta updates"]').click()`)
      await wait()
      assert.equal(await run(`document.querySelector('[aria-label="Beta updates"]')?.getAttribute('aria-checked')`),'true','Beta opt-in updates the switch')
      assert.equal(await run(`document.querySelector('.channel-state')?.textContent`),'ON','Beta opt-in is visibly identified')
      assert.equal(betaUpdates,true,'Beta preference reaches the Electron main process')
      await run(`document.querySelector('[aria-label="Beta updates"]').click()`)
      await wait()
      assert.equal(await run(`document.querySelector('[aria-label="Beta updates"]')?.getAttribute('aria-checked')`),'false','Beta opt-in can be switched off')
      assert.equal(betaUpdates,false,'Stable-only selection reaches the Electron main process')
      assert.equal(await run(`localStorage.getItem('yeek-beta-updates')`),'false','Stable-only preference persists locally')
      await run(`document.querySelector('[aria-label="Reduce motion"]').click()`)
      await wait()
      assert.equal(await run(`document.documentElement.dataset.motion`),'reduced')
      await run(`document.querySelector('[aria-label="Reduce motion"]').click()`)
      await wait()
      assert.equal(await run(`document.documentElement.dataset.motion`),'system')
      await run(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}))`)
      assert.ok(await run(`document.activeElement.id==='global-search'`),'Workspace search shortcut')
      await run(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));document.activeElement.blur()`)
    }
    await run(`document.querySelector('[aria-label="Modrinth"]').click()`)
    await wait()
    assert.ok(await run(`Boolean(document.querySelector('.discovery-result'))`),'Discovery results at '+width)
    if(width===1672){
      await run(`document.querySelectorAll('.discovery-result')[1].click()`);await wait()
      assert.ok(await run(`Boolean(document.querySelector('.project-detail-state[role="alert"]'))`),'Version errors are announced')
      await run(`[...document.querySelectorAll('.project-detail-page button')].find(b=>b.textContent.includes('Retry versions')).click()`);await wait()
      assert.ok(await run(`Boolean(document.querySelector('.project-version-row'))`),'Version retry recovers')
      await run(`document.querySelector('.project-detail-back').click()`);await wait()
      assert.ok(await run(`Boolean(document.querySelector('.discovery-result'))`),'Back returns to the complete project list')
      assert.ok(await run(`document.activeElement.matches('.discovery-search input')`),'Back restores keyboard focus to search')
      await run(`document.querySelector('.discovery-result').click()`);await wait()
      assert.equal(await run(`document.querySelectorAll('.project-version-row').length`),10,'Long version lists start in a readable collapsed state')
      await run(`document.querySelector('.project-version-expand').click()`);await wait()
      assert.equal(await run(`document.querySelectorAll('.project-version-row').length`),12,'All compatible versions can be expanded')
      await run(`[...document.querySelectorAll('.project-install-button')].find(b=>b.getAttribute('aria-label')==='Install Test Project 1.11').click()`);await wait()
      assert.deepEqual(installedModrinth,[servers[0].id,'test1','version-11'],'Install sends the exact selected version ID to Electron')
      await run(`document.querySelector('.project-detail-back').click()`);await wait()
      sendServerMetadata('1.20.4');await wait()
      assert.ok(await run(`document.querySelector('.discovery-target')?.textContent.includes('1.20.4')`),'Selected server version refreshes in the Modrinth target')
      await run(`document.querySelector('.discovery-result').click()`);await wait()
      assert.deepEqual(lastVersionContext,['test1','1.20.4','Fabric','mod'],'A server version change refreshes compatible project versions without changing server ID')
      await run(`document.querySelector('.project-detail-back').click()`);await wait()
      sendServerMetadata('1.21.1');await wait()
      sendServerMetadata('1.21.1','Paper');await wait()
      assert.ok(await run(`document.querySelector('.discovery-target')?.textContent.includes('Paper')`),'Selected server software refreshes in the Modrinth target')
      assert.equal(await run(`document.querySelector('.discovery-tabs button.active')?.textContent.trim()`),'Plugins','Server software change selects the matching project type')
      await run(`document.querySelector('.discovery-result').click()`);await wait()
      assert.deepEqual(lastVersionContext,['test1','1.21.1','Paper','plugin'],'A server software change refreshes compatible project versions without changing server ID')
      await run(`document.querySelector('.project-detail-back').click()`);await wait()
      sendServerMetadata('1.21.1','Fabric');await wait()
    }
    await run(`(() => {const el=document.querySelector('.discovery-search input');el.focus();Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,'test');el.dispatchEvent(new Event('input',{bubbles:true}))})()`)
    await new Promise(resolve=>setTimeout(resolve,700))
    const art=await run(`[...document.querySelectorAll('.discovery-suggestions .project-art')].map(e=>({w:e.getBoundingClientRect().width,h:e.getBoundingClientRect().height}))`)
    assert.ok(art.length>0&&art.every((a:any)=>a.w<=48&&a.h<=48),'Suggestion artwork stays bounded at '+width)
    const overflow=await run(`(() => {const p=document.querySelector('.page-scroll');return p.scrollWidth-p.clientWidth})()`)
    assert.ok(overflow<=1,'Discovery does not overflow at '+width)
    if(width===1672&&process.env.YEEK_TEST_SCREENSHOT)await fs.writeFile(process.env.YEEK_TEST_SCREENSHOT.replace('.png','-discover.png'),(await win.webContents.capturePage()).toPNG())
    await run(`document.querySelector('.discovery-search input').dispatchEvent(new KeyboardEvent('keydown',{key:'ArrowDown',bubbles:true}))`)
    await wait()
    await run(`document.querySelector('.discovery-search').requestSubmit()`)
    await wait()
    assert.ok(await run(`Boolean(document.querySelector('.project-detail-page h2')&&document.querySelector('.project-version-row'))`),'Project detail page and versions at '+width)
    await run(`document.querySelector('.project-detail-back').click()`);await wait()
    assert.ok(await run(`document.querySelector('.discovery-list-heading').textContent.includes('Popular projects')`),'Returning from a suggestion preserves the original popular results')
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
      javaStatusFails = true
      await run(`document.querySelectorAll('.edition-card')[0].click()`)
      await wait()
    }
    if (width === 1672 && process.env.YEEK_TEST_SCREENSHOT) await fs.writeFile(process.env.YEEK_TEST_SCREENSHOT.replace('.png','-wizard.png'), (await win.webContents.capturePage()).toPNG())
    await run(`document.querySelector('.wizard-footer .primary').click()`)
    await wait()
    assert.ok(await run(`Boolean(document.querySelector('.memory-config'))`),'World setup opens at '+width)
    if (width === 1280) {
      assert.ok(await run(`document.querySelector('.runtime-copy').textContent.includes('Java runtime check failed')`),'Runtime scan failure is identified')
      javaStatusFails = false
      await run(`document.querySelector('.runtime-action').click()`);await wait()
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
  win.setContentSize(1280,720)
  await run(`document.querySelector('[aria-label="Servers"]').click()`);await wait()
  await run(`document.querySelector('[aria-label="Open Survival"]').click()`);await wait()
  await run(`[...document.querySelectorAll('.server-tabbar button')].find(b=>b.textContent==='Files').click()`);await wait()
  await run(`[...document.querySelectorAll('.file-name')].find(b=>b.textContent.includes('config.yml')).click()`);await wait()
  await run(`[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Edit configuration')).click()`);await wait()
  await run(`(()=>{const t=document.querySelector('.editor-wrap textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(t,'name: Edited\\n');t.dispatchEvent(new Event('input',{bubbles:true}));window.confirm=()=>false})()`);await wait()
  await run(`document.querySelector('[aria-label="Open Creative"]').click()`);await wait()
  assert.ok(await run(`Boolean(document.querySelector('.config-editor'))`),'Cancel preserves dirty editor')
  await run(`document.querySelector('[aria-label="Settings"]').click()`);await wait()
  assert.ok(await run(`Boolean(document.querySelector('.config-editor'))`),'Navigation guards dirty editor')
  await run(`window.confirm=()=>true;document.querySelector('[aria-label="Open Creative"]').click()`);await wait()
  assert.equal(await fs.readFile(join(serverRoot,servers[1].id,'config.yml'),'utf8'),'name: Creative\n','Switching must not overwrite another server')
  console.log('Dirty editor and cross-server navigation checks passed.')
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
