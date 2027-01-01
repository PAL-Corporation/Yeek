import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import * as fs from 'node:fs/promises'
import { join } from 'node:path'
import { parseProperties, updateProperty } from '../electron/java-properties'

export async function testSafety(service:any,fixtureJar:string){
  const make=async(name:string,software='Vanilla')=>{
    const id=randomUUID(),dir=service.dir(id)
    await fs.mkdir(dir,{recursive:true})
    service.servers.push({id,name,software,minecraftVersion:'1.20.4',initialMemory:1,maxMemory:2,eulaAccepted:true,installed:true,favorite:false,backupHours:0,createdAt:new Date().toISOString()})
    return id as string
  }
  const id=await make('Safety')
  const updates=await Promise.allSettled(Array.from({length:30},(_,i)=>service.update(id,{name:'Safety '+i})))
  assert.ok(updates.every(x=>x.status==='fulfilled'),'Concurrent writes must succeed')
  await assert.rejects(()=>service.update(id,{initialMemory:50}),/RAM/)
  await assert.rejects(()=>service.update(id,{initialMemory:1.5,maxMemory:2.5}),/RAM/)
  const properties=join(service.dir(id),'server.properties')
  await fs.writeFile(properties,'# keep\r\nmax-players=10\r\nmax-players:20\r\nmotd=hello\\\r\n  world\r\n')
  await service.setProperty(id,'max-players','30')
  assert.equal((await service.properties(id))['max-players'],'30')
  assert.equal((await service.properties(id)).motd,'helloworld')
  assert.match(await fs.readFile(properties,'utf8'),/# keep/)
  assert.equal(parseProperties('escaped\\ key=a\\:b\nfold=first\\\n  second\nvalue= a\\tb')['escaped key'],'a:b')
  assert.equal(parseProperties('escaped\\ key=a\\:b\nfold=first\\\n  second\nvalue= a\\tb').fold,'firstsecond')
  assert.equal(updateProperty('keep=yes\n','value',' next\tline'), 'keep=yes\nvalue=\\ next\\tline\n')
  const priorFetch=globalThis.fetch
  globalThis.fetch=(async()=>new Response(JSON.stringify({versions:[{id:'26.4.1',type:'release'},{id:'26.3.2',type:'release'},{id:'26.4',type:'release'}]}),{status:200})) as typeof fetch
  try{
    const neo=await service.neoBuildMap(['21.1.269','26.4.1.9-beta','26.3.2.4'])
    assert.deepEqual(neo.get('26.4.1'),['26.4.1.9-beta'])
    assert.deepEqual(neo.get('1.21.1'),['21.1.269'])
    assert.equal(service.runtimeMajor('NeoForge','26.4.1'),25)
  }finally{globalThis.fetch=priorFetch}
  await service.saveFile(id,'edit.yml','first: true\n')
  await fs.writeFile(join(service.dir(id),'edit.yml'),'external: true\n')
  await assert.rejects(()=>service.saveFile(id,'edit.yml','edited: true\n','first: true\n'),/changed on disk/)
  assert.equal(await fs.readFile(join(service.dir(id),'edit.yml'),'utf8'),'external: true\n')
  const source=join(process.env.YEEK_TEST_DATA!,'upload');await fs.mkdir(source,{recursive:true})
  await fs.writeFile(join(source,'same.txt'),'new');await fs.writeFile(join(service.dir(id),'same.txt'),'old')
  await assert.rejects(()=>service.upload(id,'',[join(source,'same.txt')]))
  assert.equal(await fs.readFile(join(service.dir(id),'same.txt'),'utf8'),'old')
  const target=join(process.env.YEEK_TEST_DATA!,'junction-target'),held=join(process.env.YEEK_TEST_DATA!,'held-server')
  await fs.mkdir(target);await fs.rename(service.dir(id),held)
  try{
    await fs.symlink(target,service.dir(id),'junction')
    await assert.rejects(()=>service.safePath(id,'outside.txt'),/links/)
  }finally{
    await fs.rm(service.dir(id),{recursive:true,force:true}).catch(()=>{})
    await fs.rename(held,service.dir(id))
  }

  const backup=await service.backup(id,false),sentinel=join(process.env.YEEK_TEST_DATA!,'sentinel.txt')
  await fs.writeFile(sentinel,'safe')
  const meta=join(service.backupFolder(id),backup.id+'.json')
  await fs.writeFile(meta,JSON.stringify({...backup,file:sentinel}))
  await service.deleteBackup(id,backup.id)
  assert.equal(await fs.readFile(sentinel,'utf8'),'safe','Metadata must not redirect deletion')

  const good=await service.backup(id,false)
  await fs.writeFile(join(service.dir(id),'marker.txt'),'original')
  const native=require('node:fs/promises') as typeof fs,rename=native.rename
  ;(native as any).rename=async(from:any,to:any)=>{
    if(String(from).includes('.restore-')&&String(to)===service.dir(id))throw new Error('Injected swap failure')
    return rename(from,to)
  }
  try{await assert.rejects(()=>service.restore(id,good.id),/Injected swap failure/)}
  finally{(native as any).rename=rename}
  assert.equal(await fs.readFile(join(service.dir(id),'marker.txt'),'utf8'),'original','Failed restore must roll back')
  const stage=join(process.env.YEEK_TEST_DATA!,'stage');await fs.mkdir(stage)
  await fs.writeFile(join(stage,'new'),'replacement');await fs.writeFile(join(service.dir(id),'existing.jar'),'original')
  await assert.rejects(()=>service.applyStaged(id,[{source:join(stage,'new'),path:'existing.jar'},{source:join(stage,'missing'),path:'missing.jar'}],stage))
  assert.equal(await fs.readFile(join(service.dir(id),'existing.jar'),'utf8'),'original','Failed content install must roll back')
  const doomed=await make('Delete rollback');await fs.writeFile(join(service.dir(doomed),'marker'),'keep')
  const persist=service.persist;service.persist=async()=>{throw new Error('Injected persistence failure')}
  try{await assert.rejects(()=>service.deleteServer(doomed),/Injected persistence failure/)}finally{service.persist=persist}
  assert.equal(await fs.readFile(join(service.dir(doomed),'marker'),'utf8'),'keep','Failed deletion must roll back')

  const batch=await make('Batch fixture','Forge'),dir=service.dir(batch)
  await fs.copyFile(fixtureJar,join(dir,'server.jar'))
  await fs.writeFile(join(dir,'run.bat'),'@echo off\r\njava -jar server.jar nogui\r\n')
  const started=await service.start(batch)
  assert.equal(started.status,'Online')
  for(let i=0;i<50&&!service.public(service.get(batch)).ready;i++)await new Promise(r=>setTimeout(r,100))
  assert.ok(service.public(service.get(batch)).ready,'Batch fixture must reach readiness')
  service.command(batch,'delay-save')
  const flushStart=Date.now();await service.backup(batch,true)
  assert.ok(Date.now()-flushStart>=1300,'Live backups must wait for a real flush acknowledgement')
  await service.command(batch,'ignore-stop')
  const stopping=service.stop(batch,false)
  await new Promise(r=>setTimeout(r,100))
  await service.stop(batch,true);await stopping
  assert.ok(!service.running.has(batch),'Force must escalate an in-progress stop')

  let release!:()=>void
  const gate=new Promise<void>(r=>{release=r}),original=service.ensureJava
  service.ensureJava=async()=>{await gate;return 'java'}
  const pending=service.start(id)
  try{await assert.rejects(()=>service.deleteServer(id),/Stop|operation/)}
  finally{release()}
  await assert.rejects(()=>pending,/JAR/)
  service.ensureJava=original
  console.log('Safety regressions passed: concurrent writes, RAM, properties, uploads, backup containment, restore rollback, batch launch and stop escalation.')
}
