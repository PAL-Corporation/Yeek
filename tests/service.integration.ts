import { app } from 'electron'
import { randomUUID } from 'node:crypto'
import * as fs from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { registerYeekService } from '../electron/yeek-service'
import { requiredJava, parseJavaMajor } from '../electron/java-policy'
import { testSafety } from './safety.integration'

app.setPath('userData', process.env.YEEK_TEST_DATA!)
app.whenReady().then(async () => {
  for (const [version,software,major] of [
    ['1.16.5','Vanilla',8], ['1.16.5','Paper',16], ['1.17.1','Fabric',16],
    ['1.18.2','Forge',17], ['1.20.4','Vanilla',17], ['1.20.4','Paper',21],
    ['1.20.5','NeoForge',21], ['1.21.1','Fabric',21], ['26.1','Paper',25]
  ] as const) assert.equal(requiredJava(version,software),major)
  assert.equal(parseJavaMajor('java version "1.8.0_402"'),8)
  assert.equal(parseJavaMajor('openjdk version "21.0.7"'),21)
  assert.equal(parseJavaMajor('unrecognized output'),null)
  const service: any = await registerYeekService(() => null)
  if (process.env.YEEK_TEST_DISCOVERY === '1') {
    const hits = await service.searchModrinth('tpa','1.11.2','Paper','plugin')
    assert.ok(hits.length && hits.some((p:any)=>p.icon_url), 'Expected live plugin results with artwork')
    console.log('Live Modrinth search for Paper 1.11.2 passed.')
  }
  if (process.env.YEEK_TEST_JAVA === '1') {
    // Force an isolated managed installation even if the machine already has Java 17.
    const findJava = service.findJava.bind(service)
    service.findJava = async () => null
    try {
      const executable = await service.ensureJava(17,'runtime')
      assert.equal(await service.inspectJava(executable),17)
    } finally { service.findJava = findJava }
    const status = await service.javaStatus('Vanilla','1.20.4')
    assert.ok(status.ready && status.managed)
    console.log('Managed Java 17 download, checksum, extraction and detection passed.')
  }
  if(process.env.YEEK_TEST_JAVA16==='1'){
    const findJava=service.findJava.bind(service)
    service.findJava=async()=>null
    try{const executable=await service.ensureJava(16,'runtime');assert.equal(await service.inspectJava(executable),16)}
    finally{service.findJava=findJava}
    console.log('Managed Java 16 fallback download, checksum and detection passed.')
  }
  const ids = Array.from({ length: 12 }, () => randomUUID())
  for (const id of ids) {
    const dir = service.dir(id)
    await fs.mkdir(dir, { recursive: true })
    await fs.copyFile(process.env.YEEK_TEST_JAR!, join(dir, 'server.jar'))
    service.servers.push({ id, name: id, software: 'Vanilla', minecraftVersion: '1.20.4', initialMemory: 1, maxMemory: 1, eulaAccepted: true, installed: true, favorite: false, backupHours: 0, createdAt: new Date().toISOString() })
  }
  const ensureJava=service.ensureJava.bind(service)
  service.ensureJava = async () => 'java'
  const starts = await Promise.allSettled(ids.map(id => service.start(id)))
  assert.equal(starts.filter(x => x.status === 'fulfilled').length, 1, 'only one concurrent start succeeds')
  assert.equal(service.running.size, 1)
  const active = [...service.running.keys()][0] as string
  await new Promise(resolve => setTimeout(resolve, 1500))
  service.command(active, 'list')
  assert.throws(() => service.command(active, 'list\nstop'))
  await assert.rejects(() => service.safePath(active, '../outside'))
  await assert.rejects(() => service.safePath(active, 'C:/outside'))
  await service.saveFile(active, 'config.yml', 'enabled: true\n')
  assert.deepEqual(await service.files(active,'mods'), [])
  assert.equal(await service.readFile(active, 'config.yml'), 'enabled: true\n')
  await Promise.all([service.setProperty(active, 'max-players', '30'), service.setProperty(active, 'difficulty', 'hard')])
  const properties = await service.properties(active)
  assert.equal(properties['max-players'], '30')
  assert.equal(properties.difficulty, 'hard')
  const [backup,secondBackup] = await Promise.all([service.backup(active, false),service.backup(active, true)])
  assert.notEqual(backup.id,secondBackup.id)
  assert.ok(backup.size > 0)
  await service.stop(active, false)
  assert.equal(service.running.size, 0)
  await service.saveFile(active, 'config.yml', 'enabled: false\n')
  await service.restore(active, backup.id)
  assert.equal(await service.readFile(active, 'config.yml'), 'enabled: true\n')
  for (const id of ids.slice(0, 4)) {
    await service.start(id)
    await service.stop(id, true)
    assert.equal(service.running.size, 0)
  }
  if (process.env.YEEK_TEST_LIVE === '1') {
    for (const [software, kind, query] of [['Paper','plugin','LuckPerms'], ['Fabric','mod','Fabric API']] as const) {
      const id = randomUUID()
      await fs.mkdir(service.dir(id), { recursive: true })
      service.servers.push({ id, name: 'Live ' + software, software, minecraftVersion: '1.21.1', initialMemory: 1, maxMemory: 1, eulaAccepted: false, installed: true, favorite: false, backupHours: 0, createdAt: new Date().toISOString() })
      const hits = await service.searchModrinth(query, '1.21.1', software, kind)
      assert.ok(hits.length, 'No compatible ' + kind + ' search results')
      await service.installMod(id, hits[0].project_id)
      const folder = join(service.dir(id), kind === 'plugin' ? 'plugins' : 'mods')
      const jars = (await fs.readdir(folder)).filter(x => x.endsWith('.jar'))
      assert.ok(jars.length, 'Expected downloaded ' + kind)
      await service.removeMod(id, jars[0])
      console.log('Live Modrinth ' + kind + ' installation and removal passed.')
    }
  }
  if (process.env.YEEK_TEST_MINECRAFT === '1') {
    service.ensureJava=ensureJava
    for (const software of ['Vanilla','Paper','Fabric','Forge','NeoForge']) {
      let timer:NodeJS.Timeout|undefined,last=Date.now(),maxGap=0
      if(software==='Forge')timer=setInterval(()=>{const now=Date.now();maxGap=Math.max(maxGap,now-last);last=now},100)
      const created = await service.create({ name: 'Integration ' + software, software, minecraftVersion: '1.21.1', initialMemory: 1, maxMemory: 1, eulaAccepted: false })
      if(timer)clearInterval(timer)
      if(software==='Forge')assert.ok(maxGap<1000,'Forge installer must keep the Windows UI responsive. Largest timer gap '+maxGap+'ms.')
      assert.ok(created.installed, software + ' did not install')
      await assert.rejects(() => service.start(created.id), /EULA/)
      console.log('Official ' + software + ' installation and EULA guard passed.')
    }
  }
  // The fixture was compiled with the JDK on PATH, independently of server runtimes.
  service.ensureJava=async()=> 'java'
  await testSafety(service,process.env.YEEK_TEST_JAR!)
  await service.shutdown()
  await assert.rejects(() => service.start(ids[0]))
  console.log('Yeek service integration checks passed (12 concurrent starts, stop, kill, files, backup and restore).')
  app.exit(0)
}).catch(error => { console.error(error); app.exit(1) })
