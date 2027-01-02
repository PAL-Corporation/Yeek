import { app, BrowserWindow, dialog, ipcMain, screen, shell } from 'electron'
import { join } from 'node:path'
import { autoUpdater } from 'electron-updater'
import { registerYeekService } from './yeek-service'
import { registerAccountAuth } from './account-auth'
import { configureUpdateChannel, stableReleaseUnavailableMessage } from './update-channel'
app.setAppUserModelId('dev.yeek.launcher')
let mainWindow: BrowserWindow | null = null
let service: Awaited<ReturnType<typeof registerYeekService>> | null = null
let quitReady = false
let quitting = false
type UpdateState = { status: 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error'; currentVersion: string; version?: string; percent?: number; error?: string; message?: string; notes?: string }
let updateState: UpdateState = { status: 'checking', currentVersion: app.getVersion() }
let betaUpdatesEnabled = false
function setUpdateState(state: UpdateState) {
  updateState = state
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('yeek:event', { type: 'update', update: state })
}
function registerUpdater() {
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false
  configureUpdateChannel(autoUpdater, false)
  autoUpdater.on('checking-for-update', () => setUpdateState({ status: 'checking', currentVersion: app.getVersion() }))
  autoUpdater.on('update-available', info => setUpdateState({ status: 'available', currentVersion: app.getVersion(), version: info.version, notes: typeof info.releaseNotes === 'string' ? info.releaseNotes : undefined }))
  autoUpdater.on('update-not-available', info => setUpdateState({ status: 'not-available', currentVersion: app.getVersion(), version: info.version }))
  autoUpdater.on('download-progress', info => setUpdateState({ status: 'downloading', currentVersion: app.getVersion(), version: updateState.version, percent: Math.max(0, Math.min(100, Math.round(info.percent))) }))
  autoUpdater.on('update-downloaded', info => setUpdateState({ status: 'downloaded', currentVersion: app.getVersion(), version: info.version, percent: 100, notes: typeof info.releaseNotes === 'string' ? info.releaseNotes : undefined }))
  autoUpdater.on('error', error => setUpdateState({ status: 'error', currentVersion: app.getVersion(), version: updateState.version, error: error.message || String(error) }))
  ipcMain.handle('app:version', () => app.getVersion())
  ipcMain.handle('update:state', () => updateState)
  ipcMain.handle('update:set-beta', (_event, enabled: boolean) => {
    betaUpdatesEnabled = Boolean(enabled)
    configureUpdateChannel(autoUpdater, betaUpdatesEnabled)
    return betaUpdatesEnabled
  })
  ipcMain.handle('update:check', async () => {
    if (!app.isPackaged || process.platform !== 'win32') {
      setUpdateState({ status: 'not-available', currentVersion: app.getVersion() })
      return updateState
    }
    setUpdateState({ status: 'checking', currentVersion: app.getVersion() })
    try { await autoUpdater.checkForUpdates() }
    catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      const stableMessage = betaUpdatesEnabled ? undefined : stableReleaseUnavailableMessage(message)
      if (stableMessage) setUpdateState({ status: 'not-available', currentVersion: app.getVersion(), message: stableMessage })
      else setUpdateState({ status: 'error', currentVersion: app.getVersion(), error: message })
    }
    return updateState
  })
  ipcMain.handle('update:download', async () => {
    if (updateState.status !== 'available') return updateState
    try { await autoUpdater.downloadUpdate() }
    catch (error) { setUpdateState({ status: 'error', currentVersion: app.getVersion(), version: updateState.version, error: error instanceof Error ? error.message : String(error) }) }
    return updateState
  })
  ipcMain.handle('update:install', () => {
    if (service?.hasActiveServer()) throw new Error('Stop the running server before installing an update.')
    if (updateState.status === 'downloaded') autoUpdater.quitAndInstall(false, true)
    return updateState.status === 'downloaded'
  })
}
function createWindow() {
  const { width: screenWidth, height: screenHeight } = screen.getPrimaryDisplay().workAreaSize
  mainWindow = new BrowserWindow({
    width: Math.min(1600, screenWidth), height: Math.min(940, screenHeight),
    minWidth: Math.min(560, screenWidth), minHeight: Math.min(480, screenHeight),
    frame: false, backgroundColor: '#08090b', show: false, title: 'Yeek',
    icon: app.isPackaged ? join(process.resourcesPath, 'icon.ico') : join(app.getAppPath(), 'build', 'icon.ico'),
    webPreferences: { preload: join(__dirname, '../preload/preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true }
  })
  mainWindow.webContents.setWindowOpenHandler(({url})=>{
    try{const u=new URL(url);if(u.protocol==='https:'&&['minecraft.net','www.minecraft.net','modrinth.com','github.com'].includes(u.hostname))void shell.openExternal(u.toString())}catch{}
    return {action:'deny'}
  })
  mainWindow.webContents.on('will-navigate',event=>event.preventDefault())
  mainWindow.webContents.on('will-prevent-unload',event=>{
    if(!mainWindow)return
    const choice=dialog.showMessageBoxSync(mainWindow,{type:'warning',buttons:['Keep editing','Discard and close'],defaultId:0,cancelId:0,message:'Discard unsaved changes?',detail:'Your configuration changes have not been saved.'})
    if(choice===1)event.preventDefault()
  })
  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.on('closed', () => { mainWindow = null })
  if (process.env.ELECTRON_RENDERER_URL) mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  else mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
}
const instanceLock = app.requestSingleInstanceLock()
if (!instanceLock) app.quit()
app.on('second-instance', () => { if (mainWindow) { if (mainWindow.isMinimized()) mainWindow.restore(); mainWindow.focus() } })
if (instanceLock) app.whenReady().then(async () => {
  registerUpdater()
  registerAccountAuth()
  ipcMain.on('window:minimize', () => mainWindow?.minimize())
  ipcMain.on('window:toggle-maximize', () => { if (!mainWindow) return; mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize() })
  ipcMain.on('window:close', () => mainWindow?.close())
  service = await registerYeekService(() => mainWindow)
  if(service.recoveryNotice)dialog.showMessageBoxSync({type:'warning',title:'Server library recovered',message:service.recoveryNotice})
  createWindow()
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
}).catch(error => { console.error('[Yeek] Startup failed', error); dialog.showErrorBox('Yeek could not open the workspace',String(error)); app.quit() })
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
app.on('before-quit', event => {
  if (quitReady || !service) return
  event.preventDefault()
  if (quitting) return
  quitting = true
  void service.shutdown().then(() => {
    quitReady = true
    app.quit()
  }).catch(error => {
    quitting = false
    console.error('[Yeek] Shutdown failed', error)
    dialog.showErrorBox('Server still running', 'Yeek could not stop the server. Check the server process before closing Yeek. ' + String(error))
  })
})
