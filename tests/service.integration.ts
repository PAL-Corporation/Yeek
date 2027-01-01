import { app } from 'electron'
import { randomUUID } from 'node:crypto'
import * as fs from 'node:fs/promises'
import { join } from 'node:path'
import assert from 'node:assert/strict'
import { registerYeekService } from '../electron/yeek-service'

app.setPath('userData', process.env.YEEK_TEST_DATA!)
app.whenReady().then(async () => {
  const service: any = await registerYeekService(() => null)
  const ids = Array.from({ length: 12 }, () => randomUUID())
  for (const id of ids) {
    const dir = service.dir(id)
    await fs.mkdir(dir, { recursive: true })
    await fs.copyFile(process.env.YEEK_TEST_JAR!, join(dir, 'server.jar'))
    service.servers.push({ id, name: id, software: 'Vanilla', minecraftVersion: '1.20.4', initialMemory: 1, maxMemory: 1, eulaAccepted: true, installed: true, favorite: false, backupHours: 0, createdAt: new Date().toISOString() })
  }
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
  assert.equal(await service.readFile(active, 'config.yml'), 'enabled: true\n')
  await Promise.all([service.setProperty(active, 'max-players', '30'), service.setProperty(active, 'difficulty', 'hard')])
  const properties = await service.properties(active)
  assert.equal(properties['max-players'], '30')
  assert.equal(properties.difficulty, 'hard')
  const backup = await service.backup(active, false)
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
    for (const software of ['Vanilla','Paper','Fabric','Forge','NeoForge']) {
      const created = await service.create({ name: 'Integration ' + software, software, minecraftVersion: '1.21.1', initialMemory: 1, maxMemory: 1, eulaAccepted: false })
      assert.ok(created.installed, software + ' did not install')
      await assert.rejects(() => service.start(created.id), /EULA/)
      console.log('Official ' + software + ' installation and EULA guard passed.')
    }
  }
  await service.shutdown()
  await assert.rejects(() => service.start(ids[0]))
  console.log('Yeek service integration checks passed (12 concurrent starts, stop, kill, files, backup and restore).')
  app.exit(0)
}).catch(error => { console.error(error); app.exit(1) })
