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
    const original=document.createElement('canvas')
    original.width=img.width;original.height=img.height
    const originalCtx=original.getContext('2d')
    originalCtx.drawImage(img,0,0)
    const pixels=originalCtx.getImageData(0,0,original.width,original.height)
    let left=original.width,top=original.height,right=0,bottom=0
    for(let y=0;y<original.height;y++) for(let x=0;x<original.width;x++){
      const at=(y*original.width+x)*4+3,alpha=pixels.data[at]
      if(alpha<75)pixels.data[at]=0
      if(alpha>=160){left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y)}
    }
    originalCtx.putImageData(pixels,0,0)
    const mascot=document.createElement('canvas');mascot.width=mascot.height=512
    const mc=mascot.getContext('2d'), scale=448/Math.max(right-left+1,bottom-top+1)
    const w=(right-left+1)*scale,h=(bottom-top+1)*scale
    mc.drawImage(original,left,top,right-left+1,bottom-top+1,(512-w)/2,(512-h)/2,w,h)
    const mask=document.createElement('canvas');mask.width=mask.height=512
    const maskCtx=mask.getContext('2d'),maskPixels=mc.getImageData(0,0,512,512)
    for(let i=0;i<maskPixels.data.length;i+=4){
      maskPixels.data[i]=maskPixels.data[i+1]=maskPixels.data[i+2]=255
      maskPixels.data[i+3]=maskPixels.data[i+3]>110?255:0
    }
    maskCtx.putImageData(maskPixels,0,0)
    const outline=document.createElement('canvas');outline.width=outline.height=512
    const oc=outline.getContext('2d')
    for(let i=0;i<32;i++){
      const angle=i*Math.PI*2/32
      oc.drawImage(mask,Math.cos(angle)*10,Math.sin(angle)*10)
    }
    oc.drawImage(mask,0,0)
    oc.globalCompositeOperation='source-in'
    const glow=oc.createLinearGradient(0,0,512,512)
    glow.addColorStop(0,'#5af3ff');glow.addColorStop(.55,'#50cfff');glow.addColorStop(1,'#b481ff')
    oc.fillStyle=glow;oc.fillRect(0,0,512,512)
    const composed=document.createElement('canvas');composed.width=composed.height=512
    const cc=composed.getContext('2d');cc.drawImage(outline,0,0);cc.drawImage(mascot,0,0)
    return [16,24,32,48,64,128,256].map(size => {
      const canvas = document.createElement('canvas')
      canvas.width = canvas.height = size
      const ctx = canvas.getContext('2d')
      ctx.imageSmoothingQuality='high'
      ctx.drawImage(composed,0,0,size,size)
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
