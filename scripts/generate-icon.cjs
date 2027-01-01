'use strict'
// Run with: npx electron scripts/generate-icon.cjs
const { app, BrowserWindow } = require('electron')
const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
app.whenReady().then(async () => {
  const win = new BrowserWindow({show:false, webPreferences:{sandbox:true}})
  await win.loadURL('data:text/html,<html></html>')
  const source = fs.readFileSync(path.join(root,'src/assets/yeek-logo.webp')).toString('base64')
  const result = await win.webContents.executeJavaScript(`(async () => {
    const img = new Image()
    img.src = 'data:image/webp;base64,${source}'
    await img.decode()
    return [16,24,32,48,64,128,256].map(size => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const ctx = canvas.getContext('2d')
      ctx.scale(size/256,size/256)
      ctx.beginPath(); ctx.roundRect(5,5,246,246,54); ctx.clip()
      const bg = ctx.createLinearGradient(0,0,256,256)
      bg.addColorStop(0,'#303548'); bg.addColorStop(1,'#11131b')
      ctx.fillStyle=bg; ctx.fillRect(0,0,256,256)
      ctx.drawImage(img,14,10,228,228)
      return canvas.toDataURL('image/png').split(',')[1]
    })
  })()`)
  const sizes=[16,24,32,48,64,128,256], images=result.map(x=>Buffer.from(x,'base64'))
  const header=Buffer.alloc(6+16*images.length)
  header.writeUInt16LE(1,2); header.writeUInt16LE(images.length,4)
  let offset=header.length
  images.forEach((img,i)=>{
    const at=6+i*16, size=sizes[i]===256?0:sizes[i]
    header[at]=size;header[at+1]=size
    header.writeUInt16LE(1,at+4);header.writeUInt16LE(32,at+6)
    header.writeUInt32LE(img.length,at+8);header.writeUInt32LE(offset,at+12);offset+=img.length
  })
  fs.mkdirSync(path.join(root,'build'),{recursive:true})
  fs.writeFileSync(path.join(root,'build/icon.ico'),Buffer.concat([header,...images]))
  fs.writeFileSync(path.join(root,'build/icon.png'),images.at(-1))
  win.destroy();app.exit(0)
}).catch(error=>{console.error(error);app.exit(1)})
