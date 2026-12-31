import { app, BrowserWindow, ipcMain } from 'electron'
import { join } from 'node:path'
import { registerYeekService } from './yeek-service'
let mainWindow: BrowserWindow | null = null
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1600, height: 940, minWidth: 1120, minHeight: 700,
    frame: false, backgroundColor: '#08090b', show: false, title: 'Yeek',
    webPreferences: { preload: join(__dirname, '../preload/preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: false }
  })
  mainWindow.once('ready-to-show', () => mainWindow?.show())
  mainWindow.on('closed', () => { mainWindow = null })
  if (process.env.ELECTRON_RENDERER_URL) mainWindow.loadURL(process.env.ELECTRON_RENDERER_URL)
  else mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
}
app.whenReady().then(async () => {
  ipcMain.on('window:minimize', () => mainWindow?.minimize())
  ipcMain.on('window:toggle-maximize', () => { if (!mainWindow) return; mainWindow.isMaximized() ? mainWindow.unmaximize() : mainWindow.maximize() })
  ipcMain.on('window:close', () => mainWindow?.close())
  await registerYeekService(() => mainWindow)
  createWindow()
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow() })
}).catch(error => { console.error('[Yeek] Startup failed', error); app.quit() })
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit() })
