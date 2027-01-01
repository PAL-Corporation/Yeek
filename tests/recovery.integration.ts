import { app } from 'electron'
import { join } from 'node:path'
import * as fs from 'node:fs/promises'
import assert from 'node:assert/strict'
import { registerYeekService } from '../electron/yeek-service'
app.setPath('userData',process.env.YEEK_TEST_DATA!)
app.whenReady().then(async()=>{
  const root=join(app.getPath('userData'),'servers'),id='123e4567-e89b-42d3-a456-426614174000'
  await fs.mkdir(root,{recursive:true})
  await fs.writeFile(join(root,'index.json'),'{broken index')
  await fs.writeFile(join(root,'index.previous.json'),JSON.stringify([{
    id,name:'Recovered world',software:'Paper',minecraftVersion:'1.21.1',initialMemory:2,maxMemory:4,
    eulaAccepted:false,createdAt:new Date().toISOString(),installed:false,backupHours:0,favorite:false
  }]))
  const service:any=await registerYeekService(()=>null)
  assert.equal(service.list()[0].name,'Recovered world')
  assert.match(service.recoveryNotice,/recovered from its previous copy/)
  assert.equal((await fs.readdir(root)).filter(x=>x.startsWith('index.corrupt-')).length,1)
  await service.update(id,{name:'Recovered safely'})
  assert.equal(JSON.parse(await fs.readFile(join(root,'index.json'),'utf8'))[0].name,'Recovered safely')
  console.log('Damaged server index recovery and preservation passed.')
  app.exit(0)
}).catch((error:unknown)=>{console.error(error);app.exit(1)})
