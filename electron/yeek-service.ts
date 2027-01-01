import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { spawn, execFile, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import * as fs from 'node:fs/promises'
import { basename, dirname, delimiter, extname, join, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import { requiredJava, parseJavaMajor, type Software } from './java-policy'
import { parseProperties, updateProperty } from './java-properties'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'

type Server = { id:string; name:string; software:Software; minecraftVersion:string; initialMemory:number; maxMemory:number; eulaAccepted:boolean; createdAt:string; installed:boolean; installedVersion?:string; backupHours:number; favorite:boolean }
type PublicServer = Server & { status:'Offline'|'Online'; directory:string; pid?:number; ready?:boolean }
type Backup = { id:string; serverId:string; name:string; file:string; createdAt:string; size:number; automatic:boolean }
type ModVersion = { id:string; name:string; version_number:string; game_versions:string[]; loaders:string[]; files:Array<{url:string;filename:string;primary:boolean;hashes?:Record<string,string>}>; dependencies?:Array<{project_id?:string;version_id?:string;dependency_type:string}> }
const softwareNames:Software[]=['Paper','Fabric','Vanilla','Forge','NeoForge']
const agent=`Yeek/${app.getVersion()} (https://github.com/yeekdev/Yeek)`
const q=(s:string)=>"'" + s.replace(/'/g,"''") + "'"
const clean=(s:string)=>String(s||'').trim().replace(/[<>:"/\\|?*\x00-\x1f]/g,'-').replace(/[. ]+$/g,'').slice(0,48)||'Yeek Server'
const valid=(id:string)=>{if(!/^[a-f0-9-]{36}$/i.test(id))throw new Error('Invalid server identifier.')}
const execFileAsync=promisify(execFile)
async function powershell(script:string,cwd?:string):Promise<string>{return new Promise((resolvePromise,reject)=>{const c=spawn('powershell.exe',['-NoLogo','-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-EncodedCommand',Buffer.from("$ProgressPreference='SilentlyContinue';"+script,'utf16le').toString('base64')],{cwd,windowsHide:true});let out='',err='';c.stdout.setEncoding('utf8');c.stderr.setEncoding('utf8');c.stdout.on('data',x=>out+=x);c.stderr.on('data',x=>err+=x);c.on('error',reject);c.on('close',n=>n===0?resolvePromise(out.trim()):reject(new Error(err.trim()||out.trim()||'PowerShell failed: '+n)))})}
async function extractZip(file:string,destination:string){await powershell('$ErrorActionPreference="Stop";Add-Type -AssemblyName System.IO.Compression.FileSystem;[System.IO.Compression.ZipFile]::ExtractToDirectory('+q(file)+','+q(destination)+')')}
async function json<T>(url:string):Promise<T>{const r=await fetch(url,{headers:{'User-Agent':agent,Accept:'application/json'},signal:AbortSignal.timeout(60000)});if(!r.ok)throw new Error('Request failed ('+r.status+'): '+url);return await r.json() as T}
async function download(url:string,target:string,progress?:(v:number|null)=>void,allowed?:(url:string)=>boolean){
  let current=url,response:Response|undefined
  for(let redirects=0;redirects<=5;redirects++){
    const u=new URL(current)
    if(u.protocol!=='https:'||(allowed&&!allowed(current)))throw new Error('Unsupported download source.')
    response=await fetch(current,{headers:{'User-Agent':agent},redirect:'manual',signal:AbortSignal.timeout(1200000)})
    if(response.status>=300&&response.status<400){
      const location=response.headers.get('location');if(!location)throw new Error('Download redirect has no destination.')
      await response.body?.cancel();current=new URL(location,current).toString();continue
    }
    break
  }
  if(!response?.ok||!response.body)throw new Error('Download failed ('+response?.status+'): '+current)
  await fs.mkdir(resolve(target,'..'),{recursive:true})
  let n=0,last=0;const total=Number(response.headers.get('content-length'))||0
  const meter=new Transform({transform(b:Buffer,_e,cb){n+=b.length;if(Date.now()-last>400){last=Date.now();progress?.(total?Math.min(99,Math.round(n/total*100)):null)}cb(null,b)}})
  try{await pipeline(Readable.fromWeb(response.body as any),meter,createWriteStream(target));progress?.(100)}
  catch(e){await fs.rm(target,{force:true}).catch(()=>{});throw e}
}
async function verifyHash(file:string,hashes:Record<string,string>|undefined,label:string){
  const algorithm:'sha512'|'sha1'|undefined=hashes?.sha512?'sha512':hashes?.sha1?'sha1':undefined
  if(!algorithm)return
  const hash=createHash(algorithm)
  for await (const chunk of createReadStream(file)) hash.update(chunk)
  const digest=hash.digest('hex').toLowerCase()
  if(digest!==hashes?.[algorithm]?.toLowerCase())throw new Error(label+' failed '+algorithm.toUpperCase()+' verification.')
}
function versionSort(a:string,b:string){const x=a.split(/[.-]/).map(Number),y=b.split(/[.-]/).map(Number);for(let i=0;i<Math.max(x.length,y.length);i++)if((x[i]||0)!==(y[i]||0))return(y[i]||0)-(x[i]||0);return 0}

class YeekService{
  recoveryNotice:string|null=null
  private root=join(app.getPath('userData'),'servers')
  private backupsRoot=join(app.getPath('userData'),'backups')
  private javaRoot=join(app.getPath('userData'),'runtimes')
  private servers:Server[]=[]
  private running=new Map<string,ChildProcessWithoutNullStreams>()
  private starting=false
  private shuttingDown=false
  private stopping=new Map<string,{promise:Promise<void>;force:()=>void}>()
  private startingId:string|null=null
  private restarts=new Map<string,symbol>()
  private busyServers=new Set<string>()
  private persistence:Promise<void>=Promise.resolve()
  private indexBlocked=false
  private ready=new Set<string>()
  private propertyWrites=new Map<string,Promise<void>>()
  private fileWrites=new Map<string,Promise<void>>()
  private logWrites=new Map<string,Promise<void>>()
  private backupQueue=new Map<string,Promise<Backup>>()
  private started=new Map<string,number>()
  private schedulers=new Map<string,NodeJS.Timeout>()
  private statTimers=new Map<string,NodeJS.Timeout>()
  private statsGeneration=0
  private javaInstalls=new Map<number,Promise<string>>()
  constructor(private window:()=>BrowserWindow|null){}
  hasActiveServer(){return this.starting||this.running.size>0}
  async shutdown(){
    this.shuttingDown=true
    await Promise.all([...this.running.keys()].map(id=>this.stop(id,false)))
    for(const timer of [...this.schedulers.values(),...this.statTimers.values()])clearInterval(timer)
  }
  private emit(x:object){this.window()?.webContents.send('yeek:event',x)}
  private on(ch:string,fn:(...a:any[])=>any){ipcMain.handle(ch,async(event,...args)=>{
    const win=this.window()
    if(!win||event.sender!==win.webContents||event.senderFrame!==event.sender.mainFrame)throw new Error('Untrusted IPC sender.')
    try{return await fn(event,...args)}catch(e){const message=e instanceof Error?e.message:String(e);this.emit({type:'error',message});throw new Error(message)}
  })}
  async register(){
    await Promise.all([this.root,this.backupsRoot,this.javaRoot].map(x=>fs.mkdir(x,{recursive:true})))
    for(const directory of [this.root,this.backupsRoot,this.javaRoot])if((await fs.lstat(directory)).isSymbolicLink())throw new Error('Yeek data directories cannot be filesystem links: '+directory)
    const load=async(file:string)=>{
      const rows:unknown=JSON.parse(await fs.readFile(file,'utf8'))
      if(!Array.isArray(rows)||rows.some(s=>!s||typeof s.id!=='string'||!/^[a-f0-9-]{36}$/i.test(s.id)||!softwareNames.includes(s.software)))throw new Error('Invalid server index.')
      return (rows as Server[]).map(s=>({...s,favorite:Boolean(s.favorite)}))
    }
    try{this.servers=await load(join(this.root,'index.json'))}catch(e){
      if((e as NodeJS.ErrnoException).code!=='ENOENT'){
        try{
          this.servers=await load(join(this.root,'index.previous.json'))
          const preserved=join(this.root,'index.corrupt-'+randomUUID()+'.json')
          await fs.copyFile(join(this.root,'index.json'),preserved)
          this.recoveryNotice='The server index was recovered from its previous copy. The damaged index was preserved at '+preserved
        }catch{this.indexBlocked=true}
        console.error('[Yeek] Server index needs recovery',e)
      }
    }
    if(this.indexBlocked)throw new Error('The server index is damaged and no recovery copy could be loaded. Your files were preserved in '+this.root+'. Restore index.json from a backup before opening Yeek.')
    for(const s of this.servers)this.schedule(s)
    this.on('server:list',()=>this.list());this.on('server:versions',(_e,sw:Software)=>this.versions(sw))
    this.on('java:status',(_e,sw:Software,v:string)=>this.javaStatus(sw,v))
    this.on('java:install',(_e,sw:Software,v:string)=>this.prepareJava(sw,v))
    this.on('server:create',(_e,input:any)=>this.create(input));this.on('server:update',(_e,id:string,p:any)=>this.update(id,p))
    this.on('server:acceptEula',(_e,id:string,yes:boolean)=>this.acceptEula(id,yes));this.on('server:delete',(_e,id:string)=>this.deleteServer(id))
    this.on('server:install',(_e,id:string)=>this.install(this.get(id)));this.on('server:start',(_e,id:string)=>this.start(id))
    this.on('server:stop',(_e,id:string)=>this.stop(id,false));this.on('server:kill',(_e,id:string)=>this.stop(id,true))
    this.on('server:restart',(_e,id:string)=>this.restart(id))
    this.on('server:command',(_e,id:string,c:string)=>this.command(id,c));this.on('server:statsStart',(_e,id:string)=>this.watchStats(id))
    this.on('server:consoleRead',(_e,id:string)=>this.readConsole(id))
    this.on('server:properties',(_e,id:string)=>this.properties(id));this.on('server:setProperty',(_e,id:string,k:string,v:string)=>this.setProperty(id,k,v))
    this.on('server:files',(_e,id:string,f:string)=>this.files(id,f));this.on('server:fileRead',(_e,id:string,p:string)=>this.readFile(id,p))
    this.on('server:fileSave',(_e,id:string,p:string,t:string,expected?:string)=>this.saveFile(id,p,t,expected));this.on('server:fileRename',(_e,id:string,p:string,n:string)=>this.renameFile(id,p,n))
    this.on('server:fileDelete',(_e,id:string,p:string)=>this.deleteFile(id,p));this.on('server:fileMkdir',(_e,id:string,f:string,n:string)=>this.mkdir(id,f,n))
    this.on('server:fileUpload',(_e,id:string,f:string,p:string[])=>this.upload(id,f,p));this.on('server:fileDownload',(_e,id:string,p:string)=>this.downloadTo(id,p))
    this.on('modrinth:search',(_e,q:string,mc:string,sw:Software,k:string)=>this.searchModrinth(q,mc,sw,k))
    this.on('modrinth:versions',(_e,p:string,mc:string,sw:Software,k:string)=>this.modrinthVersions(p,mc,sw,k))
    this.on('modrinth:install',(_e,id:string,p:string,v?:string)=>this.installMod(id,p,v))
    this.on('modrinth:remove',(_e,id:string,f:string)=>this.removeMod(id,f));this.on('modrinth:modpack',(_e,id:string,p:string,v?:string)=>this.modpack(id,p,v))
    this.on('backup:list',(_e,id:string)=>this.backups(id));this.on('backup:create',(_e,id:string,a=false)=>this.backup(id,a))
    this.on('backup:rename',(_e,id:string,b:string,n:string)=>this.renameBackup(id,b,n))
    this.on('backup:delete',(_e,id:string,b:string)=>this.deleteBackup(id,b));this.on('backup:restore',(_e,id:string,b:string)=>this.restore(id,b))
  }
  private async persist(){
    if(this.indexBlocked)throw new Error('Server index is damaged. Preserve index.json and recover it before making changes.')
    const snapshot=JSON.stringify(this.servers,null,2)
    const write=this.persistence.catch(()=>{}).then(async()=>{
      const target=join(this.root,'index.json'),tmp=join(this.root,'index-'+randomUUID()+'.tmp')
      try{
        await fs.writeFile(tmp,snapshot,'utf8')
        try{const old=await fs.readFile(target,'utf8');if(Array.isArray(JSON.parse(old)))await fs.writeFile(join(this.root,'index.previous.json'),old,'utf8')}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT'&&!(e instanceof SyntaxError))throw e}
        await fs.rename(tmp,target)
      }finally{await fs.rm(tmp,{force:true}).catch(()=>{})}
    })
    this.persistence=write
    return write
  }
  private async exclusive<T>(id:string,fn:()=>Promise<T>):Promise<T>{
    this.get(id)
    if(this.busyServers.has(id)||this.backupQueue.has(id)||this.fileWrites.has(id)||this.propertyWrites.has(id)||this.startingId===id||this.running.has(id))throw new Error('Stop the server and wait for its current operation to finish.')
    this.busyServers.add(id)
    try{return await fn()}finally{this.busyServers.delete(id)}
  }
  private get(id:string){if(this.indexBlocked)throw new Error('Server index needs recovery before changes can be made.');valid(id);const s=this.servers.find(x=>x.id===id);if(!s)throw new Error('Server not found.');return s}
  private dir(id:string){valid(id);return join(this.root,id)}
  private public(s:Server):PublicServer{const p=this.running.get(s.id);return{...s,status:p&&p.exitCode===null?'Online':'Offline',directory:this.dir(s.id),pid:p?.pid,ready:this.ready.has(s.id)}}
  private list(){return this.servers.map(s=>this.public(s))}
  private progress(id:string,message:string,percent:number|null=null){this.emit({type:'progress',serverId:id,message,percent})}
  private schedule(s:Server){const old=this.schedulers.get(s.id);if(old)clearInterval(old);this.schedulers.delete(s.id);if(s.backupHours>0)this.schedulers.set(s.id,setInterval(()=>void this.backup(s.id,true).catch(e=>this.emit({type:'error',message:'Scheduled backup failed: '+String(e)})),Math.min(168,s.backupHours)*3600000))}
  private async neoBuildMap(all:string[]):Promise<Map<string,string[]>>{
    let modern:string[]=[]
    if(all.some(x=>Number(x.split('.')[0])>=26)){
      const manifest=await json<any>('https://launchermeta.mojang.com/mc/game/version_manifest_v2.json')
      modern=manifest.versions.filter((x:any)=>x.type==='release'&&/^\d+\.\d+(?:\.\d+)?$/.test(x.id)&&Number(x.id.split('.')[0])>=26).map((x:any)=>x.id).sort((a:string,b:string)=>b.length-a.length)
    }
    const result=new Map<string,string[]>()
    for(const build of all){
      if(!/^\d+(?:\.\d+)+(?:-[A-Za-z0-9.-]+)?$/.test(build))continue
      const p=build.split('.'),major=Number(p[0])
      const game=major>=26?modern.find(v=>build.startsWith(v+'.')):'1.'+p[0]+'.'+p[1]
      if(game){const list=result.get(game)||[];list.push(build);result.set(game,list)}
    }
    for(const list of result.values())list.sort(versionSort)
    return result
  }
  private async versions(sw:Software):Promise<string[]>{
    if(!softwareNames.includes(sw))throw new Error('Unsupported server software.')
    let out:string[]=[]
    if(sw==='Vanilla'){const d=await json<any>('https://launchermeta.mojang.com/mc/game/version_manifest_v2.json');out=d.versions.filter((v:any)=>v.type==='release').map((v:any)=>v.id)}
    else if(sw==='Fabric'){out=(await json<any[]>('https://meta.fabricmc.net/v2/versions/game')).filter(v=>v.stable).map(v=>v.version)}
    else if(sw==='Paper'){const d=await json<any>('https://fill.papermc.io/v3/projects/paper');out=Object.values(d.versions||{}).flat() as string[]}
    else{
      const url=sw==='Forge'?'https://maven.minecraftforge.net/net/minecraftforge/forge/maven-metadata.xml':'https://maven.neoforged.net/releases/net/neoforged/neoforge/maven-metadata.xml'
      const r=await fetch(url,{headers:{'User-Agent':agent},signal:AbortSignal.timeout(45000)});if(!r.ok)throw new Error('Could not load '+sw+' versions.')
      const all=Array.from((await r.text()).matchAll(/<version>([^<]+)<\/version>/g),m=>m[1])
      out=sw==='Forge'?all.filter(x=>/^\d+\.\d+(?:\.\d+)?-\d+(?:\.\d+)+$/.test(x)).map(x=>x.split('-')[0]):[...(await this.neoBuildMap(all)).keys()]
    }
    return [...new Set(out.filter(x=>/^\d+\.\d+(?:\.\d+)?$/.test(x)))].sort(versionSort)
  }
  private async create(input:any):Promise<PublicServer>{
    if(this.indexBlocked)throw new Error('Server index needs recovery before creating a server.')
    if(!softwareNames.includes(input.software))throw new Error('Choose supported server software.')
    if(!/^\d+\.\d+(?:\.\d+)?$/.test(input.minecraftVersion||''))throw new Error('Choose a Minecraft version.')
    if(input.software==='NeoForge'&&input.minecraftVersion.startsWith('1.')&&Number(input.minecraftVersion.split('.')[1])<20)throw new Error('NeoForge does not support this version.')
    const start=input.initialMemory??2,maximum=input.maxMemory??4
    if(!Number.isInteger(start)||!Number.isInteger(maximum)||start<1||maximum>64||start>maximum)throw new Error('RAM must be whole GB from 1 to 64, with maximum at least initial.')
    const s:Server={id:randomUUID(),name:clean(input.name),software:input.software,minecraftVersion:input.minecraftVersion,initialMemory:start,maxMemory:maximum,eulaAccepted:Boolean(input.eulaAccepted),createdAt:new Date().toISOString(),installed:false,backupHours:0,favorite:false}
    this.servers.unshift(s);await fs.mkdir(this.dir(s.id),{recursive:true})
    await fs.writeFile(join(this.dir(s.id),'eula.txt'),'eula='+s.eulaAccepted+'\n','utf8')
    await fs.writeFile(join(this.dir(s.id),'server.properties'),'server-port=25565\nmax-players=20\nonline-mode=true\ndifficulty=normal\ngamemode=survival\nview-distance=10\nsimulation-distance=10\npvp=true\nallow-flight=false\nspawn-protection=16\nmotd=A Minecraft Server powered by Yeek\n','utf8')
    await this.persist();try{await this.install(s)}catch(e){this.emit({type:'servers',servers:this.list()});throw e}return this.public(s)
  }
  private runtimeMajor(sw:Software,v:string){
    if(!softwareNames.includes(sw)||!/^\d+\.\d+(?:\.\d+)?$/.test(v))throw new Error('Choose valid server software and version.')
    return requiredJava(v,sw)
  }
  private async inspectJava(executable:string):Promise<number|null>{
    try{
      const result=await execFileAsync(executable,['-version'],{encoding:'utf8',windowsHide:true,timeout:5000,maxBuffer:65536})
      return parseJavaMajor(result.stderr+'\n'+result.stdout)
    }catch{return null}
  }
  private async findJava(major:number):Promise<string|null>{
    const exe=process.platform==='win32'?'java.exe':'java'
    const candidates:string[]=[]
    // Check Yeek's managed installations first, including older layouts.
    const root=join(this.javaRoot,'java-'+major)
    try{for(const entry of await fs.readdir(root,{withFileTypes:true})){
      if(!entry.isDirectory())continue
      candidates.push(join(root,entry.name,'bin',exe))
      try{for(const child of await fs.readdir(join(root,entry.name),{withFileTypes:true}))if(child.isDirectory())candidates.push(join(root,entry.name,child.name,'bin',exe))}catch{}
    }}catch{}
    if(process.env.JAVA_HOME)candidates.push(join(process.env.JAVA_HOME,'bin',exe))
    for(const dir of (process.env.PATH||process.env.Path||'').split(delimiter))if(dir)candidates.push(join(dir.replace(/^"|"$/g,''),exe))
    if(process.platform==='win32'){
      for(const base of [process.env.ProgramFiles,process.env['ProgramFiles(x86)']]){
        if(!base)continue
        for(const vendor of ['Eclipse Adoptium','Java','Microsoft','Amazon Corretto','Zulu','BellSoft']){
          try{for(const entry of await fs.readdir(join(base,vendor),{withFileTypes:true}))if(entry.isDirectory())candidates.push(join(base,vendor,entry.name,'bin',exe))}catch{}
        }
      }
    }
    for(const candidate of [...new Set(candidates)]){
      try{await fs.access(candidate)}catch{continue}
      if(await this.inspectJava(candidate)===major)return candidate
    }
    return null
  }
  private async javaStatus(sw:Software,v:string){
    const major=this.runtimeMajor(sw,v),path=await this.findJava(major)
    return {major,ready:Boolean(path),managed:Boolean(path&&resolve(path).toLowerCase().startsWith(resolve(this.javaRoot).toLowerCase()+sep)),canInstall:process.platform==='win32'&&['x64','arm64'].includes(process.arch)}
  }
  private async prepareJava(sw:Software,v:string){
    const major=this.runtimeMajor(sw,v)
    await this.ensureJava(major,'runtime')
    return this.javaStatus(sw,v)
  }
  private async ensureJava(major:number,id:string):Promise<string>{
    const pending=this.javaInstalls.get(major)
    if(pending)return pending
    const operation=this.installJavaIfMissing(major,id)
    this.javaInstalls.set(major,operation)
    try{return await operation}finally{this.javaInstalls.delete(major)}
  }
  private async installJavaIfMissing(major:number,id:string):Promise<string>{
    const have=await this.findJava(major);if(have)return have
    if(process.platform!=='win32'||!['x64','arm64'].includes(process.arch))throw new Error('Install Java '+major+' and set JAVA_HOME before continuing.')
    const arch=process.arch==='arm64'?'aarch64':'x64',token=randomUUID()
    const zip=join(this.javaRoot,token+'.zip'),stage=join(this.javaRoot,'stage-'+token),target=join(this.javaRoot,'java-'+major,token)
    const report=(message:string,percent:number|null)=>{
      if(id==='runtime')this.emit({type:'runtime-progress',major,message,percent})
      else this.progress(id,message,percent)
    }
    try{
      const assets=await json<Array<{binary:{package:{link:string;checksum:string}}}>>('https://api.adoptium.net/v3/assets/latest/'+major+'/hotspot?architecture='+arch+'&image_type=jre&os=windows&vendor=eclipse')
      let pkg=assets[0]?.binary?.package,provider='Eclipse Temurin'
      if(!pkg?.link||!pkg.checksum){
        const azul=await json<Array<{download_url:string;sha256_hash:string}>>('https://api.azul.com/metadata/v1/zulu/packages/?java_version='+major+'&os=windows&arch='+ (arch==='x64'?'x64':'aarch64') +'&archive_type=zip&java_package_type=jdk&javafx_bundled=false&latest=true&availability_types=ca&include_fields=sha256_hash&page_size=1')
        if(azul[0]?.download_url&&azul[0].sha256_hash){pkg={link:azul[0].download_url,checksum:azul[0].sha256_hash};provider='Azul Zulu'}
      }
      if(!pkg?.link||!pkg.checksum)throw new Error('No verified Windows runtime is available for Java '+major+'. Install it and set JAVA_HOME.')
      report('Downloading '+provider+' Java '+major,null)
      await download(pkg.link,zip,n=>report('Downloading Java '+major,n))
      const hash=createHash('sha256')
      for await(const chunk of createReadStream(zip))hash.update(chunk)
      if(hash.digest('hex').toLowerCase()!==pkg.checksum.toLowerCase())throw new Error('Java download failed SHA-256 verification.')
      report('Preparing Java '+major,null)
      await fs.mkdir(stage,{recursive:true});await extractZip(zip,stage)
      let home:string|undefined
      for(const entry of await fs.readdir(stage,{withFileTypes:true})){
        if(entry.isDirectory()&&await this.inspectJava(join(stage,entry.name,'bin','java.exe'))===major){home=join(stage,entry.name);break}
      }
      if(!home)throw new Error('Downloaded Java runtime could not be verified.')
      await fs.mkdir(dirname(target),{recursive:true});await fs.rename(home,target)
      return join(target,'bin','java.exe')
    }finally{await fs.rm(zip,{force:true}).catch(()=>{});await fs.rm(stage,{recursive:true,force:true}).catch(()=>{})}
  }
  private async install(s:Server):Promise<PublicServer>{return this.exclusive(s.id,()=>this.installLocked(s))}
  private async installLocked(s:Server):Promise<PublicServer>{
    if(this.running.has(s.id))throw new Error('Stop the server before installing.')
    const java=await this.ensureJava(this.runtimeMajor(s.software,s.minecraftVersion),s.id), jar=join(this.dir(s.id),'server.jar')
    if(s.software==='Vanilla'){
      const manifest=await json<any>('https://launchermeta.mojang.com/mc/game/version_manifest_v2.json'), entry=manifest.versions.find((v:any)=>v.id===s.minecraftVersion)
      if(!entry)throw new Error('Mojang does not list Minecraft '+s.minecraftVersion+'.')
      const file=(await json<any>(entry.url)).downloads?.server;if(!file?.url)throw new Error('No official server download for this version.')
      await download(file.url,jar,n=>this.progress(s.id,'Downloading Vanilla server',n))
      if(file.sha1&&createHash('sha1').update(await fs.readFile(jar)).digest('hex')!==file.sha1)throw new Error('Vanilla download failed SHA-1 verification.')
    }else if(s.software==='Paper'){
      const d=await json<any>('https://fill.papermc.io/v3/projects/paper/versions/'+encodeURIComponent(s.minecraftVersion)+'/builds')
      const b=Array.isArray(d)?d.find((x:any)=>x.channel==='STABLE')||d[0]:null,url=b?.downloads?.['server:default']?.url
      if(!url)throw new Error('Paper has no build for Minecraft '+s.minecraftVersion+'.')
      s.installedVersion='Paper build '+b.id;await download(url,jar,n=>this.progress(s.id,'Downloading Paper server',n))
    }else if(s.software==='Fabric'){
      const ls=await json<any[]>('https://meta.fabricmc.net/v2/versions/loader/'+encodeURIComponent(s.minecraftVersion)), ins=await json<any[]>('https://meta.fabricmc.net/v2/versions/installer')
      const l=ls.find(x=>x.loader.stable)||ls[0],i=ins.find(x=>x.stable)||ins[0];if(!l||!i)throw new Error('No Fabric build for Minecraft '+s.minecraftVersion+'.')
      const url='https://meta.fabricmc.net/v2/versions/loader/'+encodeURIComponent(s.minecraftVersion)+'/'+encodeURIComponent(l.loader.version)+'/'+encodeURIComponent(i.version)+'/server/jar'
      s.installedVersion='Fabric '+l.loader.version;await download(url,jar,n=>this.progress(s.id,'Downloading Fabric server',n))
    }else await this.installForge(s,java)
    s.installed=true;await fs.writeFile(join(this.dir(s.id),'eula.txt'),'eula='+s.eulaAccepted+'\n','utf8');await this.persist()
    this.progress(s.id,'Server software installed',100);this.emit({type:'servers',servers:this.list()});return this.public(s)
  }
  private async installForge(s:Server,java:string){
    const forge=s.software==='Forge',root=forge?'https://maven.minecraftforge.net/':'https://maven.neoforged.net/releases/',group=forge?'net/minecraftforge/forge':'net/neoforged/neoforge'
    const r=await fetch(root+group+'/maven-metadata.xml',{headers:{'User-Agent':agent},signal:AbortSignal.timeout(45000)});if(!r.ok)throw new Error('Could not query '+s.software+' releases.')
    const all=Array.from((await r.text()).matchAll(/<version>([^<]+)<\/version>/g),m=>m[1]),p=s.minecraftVersion.split('.')
    const build=forge?all.filter(x=>x.startsWith(s.minecraftVersion+'-')&&/^\d+\.\d+(?:\.\d+)?-\d+(?:\.\d+)+$/.test(x)).sort(versionSort)[0]:(await this.neoBuildMap(all)).get(s.minecraftVersion)?.[0]
    if(!build)throw new Error(s.software+' has no stable build for '+s.minecraftVersion+'.')
    const artifact=forge?'forge-'+build+'-installer.jar':'neoforge-'+build+'-installer.jar',installer=join(this.dir(s.id),artifact)
    await download(root+group+'/'+build+'/'+artifact,installer,n=>this.progress(s.id,'Downloading '+s.software+' installer',n))
    this.progress(s.id,'Running official '+s.software+' installer')
    try{await execFileAsync(java,['-jar',installer,'--installServer'],{cwd:this.dir(s.id),encoding:'utf8',timeout:900000,maxBuffer:12*1024*1024,windowsHide:true})}
    catch(e){const failure=e as any;throw new Error(s.software+' installer failed ('+String(failure.code||failure.signal||'unknown')+'): '+String(failure.stdout||'').slice(-3000)+'\n'+String(failure.stderr||failure.message).slice(-2000))}
    try{await fs.access(join(this.dir(s.id),'run.bat'))}catch{throw new Error(s.software+' installer did not create run.bat.')}
    s.installedVersion=s.software+' '+build;await fs.rm(installer,{force:true})
  }
  private async acceptEula(id:string,yes:boolean){const s=this.get(id);s.eulaAccepted=Boolean(yes);await fs.writeFile(join(this.dir(id),'eula.txt'),'eula='+s.eulaAccepted+'\n','utf8');await this.persist();return this.public(s)}
  private async update(id:string,p:any){
    const s=this.get(id)
    const initial=p.initialMemory??s.initialMemory,maximum=p.maxMemory??s.maxMemory
    if(!Number.isInteger(initial)||!Number.isInteger(maximum)||initial<1||maximum>64||initial>maximum)throw new Error('RAM must be whole GB from 1 to 64, with maximum at least initial.')
    if(p.name!==undefined)s.name=clean(p.name)
    s.initialMemory=initial;s.maxMemory=maximum
    if(p.backupHours!==undefined)s.backupHours=Math.max(0,Math.min(168,Number(p.backupHours)||0))
    if(p.favorite!==undefined)s.favorite=Boolean(p.favorite)
    await this.persist();if(p.backupHours!==undefined)this.schedule(s)
    this.emit({type:'servers',servers:this.list()});return this.public(s)
  }
  private async deleteServer(id:string){return this.exclusive(id,async()=>{
    const s=this.get(id);if(s.favorite)throw new Error('Remove this server from Favorites before deleting it.')
    if(this.backupQueue.has(id))throw new Error('Wait for the backup to finish before deleting this server.')
    const directory=await this.safePath(id,''),trash=join(this.root,'.delete-'+randomUUID()),backup=join(this.backupsRoot,id),backupTrash=join(this.backupsRoot,'.delete-'+randomUUID())
    if((await fs.lstat(this.backupsRoot)).isSymbolicLink())throw new Error('Backup directory links are not allowed.')
    let moved=false,movedBackup=false,removed=false;const index=this.servers.indexOf(s)
    try{
      try{await fs.rename(directory,trash);moved=true}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}
      try{if((await fs.lstat(backup)).isSymbolicLink())throw new Error('Backup links are not allowed.');await fs.rename(backup,backupTrash);movedBackup=true}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}
      this.servers=this.servers.filter(x=>x.id!==id);removed=true;await this.persist()
    }catch(error){
      if(removed)this.servers.splice(Math.min(index,this.servers.length),0,s)
      const rollback=await Promise.allSettled([...(moved?[fs.rename(trash,directory)]:[]),...(movedBackup?[fs.rename(backupTrash,backup)]:[])])
      if(rollback.some(x=>x.status==='rejected'))throw new Error('Deletion failed and recovery needs attention. Preserved data may be in '+trash+' or '+backupTrash+'. '+String(error))
      throw error
    }
    const a=this.schedulers.get(id),b=this.statTimers.get(id);if(a)clearInterval(a);if(b)clearInterval(b)
    this.schedulers.delete(id);this.statTimers.delete(id)
    await this.logWrites.get(id)?.catch(()=>{})
    await Promise.allSettled([fs.rm(trash,{recursive:true,force:true}),fs.rm(backupTrash,{recursive:true,force:true}),fs.rm(join(app.getPath('userData'),'server-console-'+id+'.log'),{force:true}),fs.rm(join(app.getPath('userData'),'server-console-'+id+'.log.1'),{force:true})])
    this.emit({type:'servers',servers:this.list()});return true
  })}
  private async start(id:string){
    const s=this.get(id)
    if(!s.installed)throw new Error('Install server software first.')
    if(!s.eulaAccepted)throw new Error('Accept the Minecraft EULA before starting.')
    if(this.shuttingDown||this.starting||this.running.size||this.busyServers.has(id)||this.backupQueue.has(id))throw new Error('Only one server can run at a time. Wait for the current operation to finish.')
    this.starting=true;this.startingId=id
    try{
      const java=await this.ensureJava(this.runtimeMajor(s.software,s.minecraftVersion),id),dir=this.dir(id)
      let command=java,args=['-Xms'+s.initialMemory+'G','-Xmx'+s.maxMemory+'G'],verbatim=false
      try{
        await fs.access(join(dir,'run.bat'))
        if(process.platform!=='win32')throw new Error('Windows batch launcher is unavailable.')
        const jvmArgs=await this.safePath(id,'user_jvm_args.txt')
        const existing=await fs.readFile(jvmArgs,'utf8').catch((e:NodeJS.ErrnoException)=>{if(e.code==='ENOENT')return null;throw e})
        if(existing!==null){
          const cleaned=existing.split(/\r?\n/).map(line=>/^\s*#/.test(line)?line:line.replace(/(^|\s)-Xm[sx]\S+/g,'$1')).join('\n').trimEnd()
          const temp=jvmArgs+'.'+randomUUID()+'.tmp'
          try{await fs.writeFile(temp,cleaned+'\n-Xms'+s.initialMemory+'G\n-Xmx'+s.maxMemory+'G\n','utf8');await fs.rename(temp,jvmArgs)}finally{await fs.rm(temp,{force:true}).catch(()=>{})}
        }
        command='cmd.exe';args=['/d','/s','/c','run.bat','nogui']
      }catch(e){
        if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e
        try{await fs.access(join(dir,'server.jar'))}catch{throw new Error('Server JAR is missing. Reinstall this server.')}
        args.push('-jar',join(dir,'server.jar'),'nogui')
      }
      if(this.shuttingDown)throw new Error('Yeek is shutting down.')
      const javaHome=java==='java'?undefined:dirname(dirname(java))
      const env=javaHome?{...process.env,JAVA_HOME:javaHome,PATH:dirname(java)+delimiter+(process.env.PATH||process.env.Path||'')}:process.env
      const p=spawn(command,args,{cwd:dir,env,windowsHide:true,windowsVerbatimArguments:verbatim,stdio:['pipe','pipe','pipe']}) as ChildProcessWithoutNullStreams
      this.running.set(id,p);this.started.set(id,Date.now())
      let recent=''
      const output=(text:string)=>{
        recent=(recent+text).slice(-4096)
        if(!this.ready.has(id)&&/Done \(\d|For help, type|Fixture ready/i.test(recent)){this.ready.add(id);this.emit({type:'servers',servers:this.list()})}
        this.console(id,text)
      }
      p.stdout.setEncoding('utf8');p.stderr.setEncoding('utf8');p.stdout.on('data',x=>output(String(x)));p.stderr.on('data',x=>output(String(x)))
      p.on('error',e=>this.console(id,'\n[Yeek] '+e.message+'\n'))
      p.on('close',code=>{if(this.running.get(id)===p){this.running.delete(id);this.started.delete(id);this.ready.delete(id)}this.console(id,'\n[Yeek] Process exited with code '+code+'.\n');this.emit({type:'servers',servers:this.list()})})
      await new Promise<void>((ok,fail)=>{p.once('spawn',ok);p.once('error',fail)})
      this.emit({type:'servers',servers:this.list()});return this.public(s)
    }finally{this.starting=false;this.startingId=null}
  }
  private async restart(id:string){
    this.get(id);if(this.restarts.has(id))throw new Error('A restart is already in progress.')
    const token=Symbol();this.restarts.set(id,token)
    try{await this.stop(id,false);if(this.restarts.get(id)!==token)return this.public(this.get(id));return await this.start(id)}
    finally{if(this.restarts.get(id)===token)this.restarts.delete(id)}
  }
  private async stop(id:string,force:boolean){
    if(force)this.restarts.delete(id)
    this.get(id);const p=this.running.get(id);if(!p)return
    const pending=this.stopping.get(id);if(pending){if(force)pending.force();return pending.promise}
    const terminate=()=>{
      if(process.platform==='win32'&&p.pid)void execFileAsync('taskkill',['/pid',String(p.pid),'/t','/f'],{windowsHide:true}).catch(()=>p.kill())
      else p.kill('SIGKILL')
    }
    let timer:NodeJS.Timeout,deadline:NodeJS.Timeout|undefined,failStop:(e:Error)=>void
    const promise=new Promise<void>((done,reject)=>{
      failStop=reject
      timer=setTimeout(()=>forceNow(),force?0:30000)
      p.once('close',()=>{clearTimeout(timer);if(deadline)clearTimeout(deadline);done()})
      if(!force&&!p.stdin.destroyed)p.stdin.write('stop\n',()=>{})
    })
    function forceNow(){clearTimeout(timer);terminate();if(!deadline)deadline=setTimeout(()=>failStop(new Error('Server did not exit. Check its process before starting another.')),5000)}
    this.stopping.set(id,{promise,force:forceNow})
    try{await promise}finally{if(deadline)clearTimeout(deadline);this.stopping.delete(id)}
  }
  private command(id:string,cmd:string){const p=this.running.get(id),c=String(cmd).trim();if(!p||p.exitCode!==null)throw new Error('The server is not running.');if(!c||/[\r\n]/.test(c))throw new Error('Enter one command at a time.');p.stdin.write(c+'\n')}
  private console(id:string,text:string){
    this.emit({type:'console',serverId:id,text})
    const previous=this.logWrites.get(id)||Promise.resolve()
    const write=previous.catch(()=>{}).then(async()=>{
      const file=join(app.getPath('userData'),'server-console-'+id+'.log')
      const size=await fs.stat(file).then(s=>s.size).catch(()=>0)
      if(size+Buffer.byteLength(text)>10*1024*1024){await fs.rm(file+'.1',{force:true});await fs.rename(file,file+'.1').catch(()=>{})}
      await fs.appendFile(file,text,'utf8')
    })
    this.logWrites.set(id,write);void write.catch(()=>{}).finally(()=>{if(this.logWrites.get(id)===write)this.logWrites.delete(id)})
  }
  private async readConsole(id:string){
    this.get(id);await this.logWrites.get(id)?.catch(()=>{})
    const file=join(app.getPath('userData'),'server-console-'+id+'.log')
    const handle=await fs.open(file,'r').catch((e:NodeJS.ErrnoException)=>{if(e.code==='ENOENT')return null;throw e})
    if(!handle)return ''
    try{const size=(await handle.stat()).size,length=Math.min(size,256*1024),buffer=Buffer.alloc(length);await handle.read(buffer,0,length,size-length);return buffer.toString('utf8')}
    finally{await handle.close()}
  }
  private watchStats(id:string){
    this.get(id);for(const timer of this.statTimers.values())clearInterval(timer);this.statTimers.clear()
    const generation=++this.statsGeneration;let ticking=false
    const tick=async()=>{
      if(ticking)return;ticking=true
      const p=this.running.get(id);let cpu:number|null=null,memory:number|null=null
      if(p?.pid&&process.platform==='win32')try{
        const script='$ids=New-Object "System.Collections.Generic.HashSet[uint32]";[void]$ids.Add('+Number(p.pid)+');'+
          '$all=Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId;'+
          'do{$changed=$false;foreach($p in $all){if($ids.Contains([uint32]$p.ParentProcessId) -and $ids.Add([uint32]$p.ProcessId)){$changed=$true}}}while($changed);'+
          '$metrics=Get-CimInstance Win32_PerfFormattedData_PerfProc_Process | Where-Object {$ids.Contains([uint32]$_.IDProcess)};'+
          'if($metrics){@{cpu=[math]::Round((($metrics|Measure-Object PercentProcessorTime -Sum).Sum)/[Environment]::ProcessorCount,1);memory=[int64](($metrics|Measure-Object WorkingSetPrivate -Sum).Sum)}|ConvertTo-Json -Compress}'
        const v=JSON.parse(await powershell(script));cpu=Number.isFinite(v.cpu)?v.cpu:null;memory=Number.isFinite(v.memory)?v.memory:null
      }catch{}
      ticking=false
      if(generation===this.statsGeneration)this.emit({type:'stats',stats:{serverId:id,cpu,memoryBytes:memory,uptimeSeconds:p?Math.floor((Date.now()-(this.started.get(id)||Date.now()))/1000):0}})
    }
    void tick();this.statTimers.set(id,setInterval(()=>void tick(),5000))
  }
  private async properties(id:string):Promise<Record<string,string>>{
    const file=await this.safePath(id,'server.properties')
    return parseProperties(await fs.readFile(file,'utf8').catch((e:NodeJS.ErrnoException)=>{if(e.code==='ENOENT')return '';throw e}))
  }
  private async setProperty(id:string,key:string,value:string){
    this.get(id);if(this.busyServers.has(id))throw new Error('Wait for the current server operation to finish.')
    if(!/^[A-Za-z0-9_.-]+$/.test(key))throw new Error('Invalid property name.')
    const previous=this.propertyWrites.get(id)||Promise.resolve()
    const write=previous.catch(()=>{}).then(async()=>{
      const file=await this.safePath(id,'server.properties'),raw=await fs.readFile(file,'utf8').catch((e:NodeJS.ErrnoException)=>{if(e.code==='ENOENT')return '';throw e})
      const temp=file+'.'+randomUUID()+'.tmp'
      try{await fs.writeFile(temp,updateProperty(raw,key,String(value)),'utf8');await fs.rename(temp,file)}finally{await fs.rm(temp,{force:true}).catch(()=>{})}
    })
    this.propertyWrites.set(id,write)
    try{await write}finally{if(this.propertyWrites.get(id)===write)this.propertyWrites.delete(id)}
  }
  private async safePath(id:string,rel:string){
    this.get(id);const root=this.dir(id),cleanPath=String(rel||'').replace(/\\/g,'/')
    if(cleanPath.startsWith('/')||cleanPath.split('/').some(x=>x==='..'||x==='.'||x.includes(':')))throw new Error('That path is not allowed.')
    const target=resolve(root,cleanPath);if(target!==root&&!target.startsWith(root+sep))throw new Error('Path is outside this server folder.')
    if((await fs.lstat(this.root)).isSymbolicLink())throw new Error('Server root links are not allowed.')
    let walk=root
    for(const part of ['',...(cleanPath?cleanPath.split('/'):[])]){
      if(part)walk=join(walk,part)
      try{if((await fs.lstat(walk)).isSymbolicLink())throw new Error('Symbolic links cannot be browsed.')}
      catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}
    }
    return target
  }
  private async files(id:string,folder:string){
    const dir=await this.safePath(id,folder)
    const rows=await fs.readdir(dir,{withFileTypes:true}).catch((error:NodeJS.ErrnoException)=>{if(error.code==='ENOENT')return [];throw error})
    return await Promise.all(rows.filter(row=>!row.isSymbolicLink()).map(async row=>{const stat=await fs.stat(join(dir,row.name));return{name:row.name,path:folder?folder.replace(/\/$/,'')+'/'+row.name:row.name,type:row.isDirectory()?'folder':'file',size:row.isDirectory()?0:stat.size,modifiedAt:stat.mtime.toISOString()}}))
  }
  private async readFile(id:string,path:string){const f=await this.safePath(id,path),s=await fs.stat(f);if(!s.isFile()||s.size>2*1024*1024)throw new Error('Only files up to 2 MB can be previewed.');return fs.readFile(f,'utf8')}
  private async saveFile(id:string,path:string,text:string,expected?:string){
    if(this.busyServers.has(id))throw new Error('Wait for the current server operation to finish.')
    if(Buffer.byteLength(text)>5*1024*1024)throw new Error('Files larger than 5 MB cannot be edited.')
    const previous=this.fileWrites.get(id)||Promise.resolve()
    const write=previous.catch(()=>{}).then(async()=>{
      const f=await this.safePath(id,path)
      if(expected!==undefined&&await fs.readFile(f,'utf8')!==expected)throw new Error('This file changed on disk. Reopen it before saving.')
      const temp=f+'.'+randomUUID()+'.tmp'
      try{await fs.writeFile(temp,text,'utf8');await fs.rename(temp,f)}finally{await fs.rm(temp,{force:true}).catch(()=>{})}
    })
    this.fileWrites.set(id,write)
    try{await write}finally{if(this.fileWrites.get(id)===write)this.fileWrites.delete(id)}
  }
  private async renameFile(id:string,path:string,name:string){if(this.running.has(id)||this.busyServers.has(id))throw new Error('Stop the server before renaming files.');const from=await this.safePath(id,path),n=basename(String(name).trim());if(!n||n==='.'||n==='..')throw new Error('Enter a valid name.');const parent=relative(this.dir(id),from).split(sep).slice(0,-1).join('/');await fs.rename(from,await this.safePath(id,parent?parent+'/'+n:n))}
  private async deleteFile(id:string,path:string){if(this.running.has(id)||this.busyServers.has(id))throw new Error('Stop the server before deleting files.');const f=await this.safePath(id,path);if(f===this.dir(id))throw new Error('Cannot delete the server folder.');await fs.rm(f,{recursive:true})}
  private async mkdir(id:string,folder:string,name:string){const n=basename(String(name).trim());if(!n||n==='.'||n==='..')throw new Error('Enter a valid folder name.');await fs.mkdir(await this.safePath(id,folder?folder.replace(/\/$/,'')+'/'+n:n))}
  private async upload(id:string,folder:string,paths:string[]){
    if(this.running.has(id)||this.busyServers.has(id))throw new Error('Stop the server before uploading files.')
    if(paths.length>100)throw new Error('You can upload up to 100 files at once.')
    const dest=await this.safePath(id,folder);await fs.mkdir(dest,{recursive:true})
    const targets=await Promise.all(paths.map(file=>this.safePath(id,(folder?folder+'/':'')+basename(file))))
    if(new Set(targets.map(x=>x.toLowerCase())).size!==targets.length)throw new Error('Upload contains duplicate filenames.')
    for(const target of targets)try{await fs.access(target);throw new Error('A file named '+basename(target)+' already exists. Rename or remove it first.')}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}
    for(const [i,file] of paths.entries())await fs.copyFile(resolve(file),targets[i],1)
    return paths.length
  }
  private async downloadTo(id:string,path:string){const file=await this.safePath(id,path),r=await dialog.showSaveDialog({defaultPath:basename(file),title:'Save server file'});if(r.canceled||!r.filePath)return null;await fs.copyFile(file,r.filePath);return r.filePath}

  private async searchModrinth(query:string,mc:string,sw:Software,kind:string){
    if(!['mod','plugin','modpack'].includes(kind))throw new Error('Choose a Modrinth project type.')
    const facets:string[][]=[['project_type:'+kind]];if(mc)facets.push(['versions:'+mc]);const cat=kind==='plugin'?'paper':sw.toLowerCase()
    if(kind!=='modpack'||sw==='Fabric')facets.push(['categories:'+cat])
    if(kind==='mod')facets.push(['environment:server_only','environment:client_or_server','environment:client_or_server_prefers_both'])
    const u=new URL('https://api.modrinth.com/v2/search');if(query.trim())u.searchParams.set('query',query.trim());u.searchParams.set('facets',JSON.stringify(facets));u.searchParams.set('index',query.trim()?'relevance':'downloads');u.searchParams.set('limit','30')
    return(await json<any>(u.toString())).hits||[]
  }
  private async modrinthVersions(project:string,mc:string,sw:Software,kind:string):Promise<ModVersion[]>{
    if(!/^[A-Za-z0-9]{1,12}$/.test(project))throw new Error('Invalid Modrinth project ID.')
    if(kind==='modpack'&&sw!=='Fabric')throw new Error('Fabric is required for Modrinth server packs.')
    const loader=kind==='plugin'?'paper':sw.toLowerCase(),u=new URL('https://api.modrinth.com/v2/project/'+project+'/version')
    if(mc)u.searchParams.set('game_versions',JSON.stringify([mc]));if(kind!=='modpack'||sw==='Fabric')u.searchParams.set('loaders',JSON.stringify([loader]))
    const rows=await json<ModVersion[]>(u.toString());return rows.filter(v=>(!mc||v.game_versions.includes(mc))&&(kind==='modpack'||v.loaders.includes(loader)))
  }
  private async installMod(id:string,project:string,versionId?:string){return this.exclusive(id,()=>this.installModLocked(id,project,versionId))}
  private async installModLocked(id:string,project:string,versionId?:string){
    const s=this.get(id),kind=s.software==='Paper'?'plugin':'mod';if(kind==='mod'&&!['Fabric','Forge','NeoForge'].includes(s.software))throw new Error('This server cannot load mods.')
    const rows=await this.modrinthVersions(project,s.minecraftVersion,s.software,kind),v=versionId?rows.find(x=>x.id===versionId):rows[0];if(!v)throw new Error('No compatible Modrinth version was found.')
    await this.backup(id,true,true);await this.installVersion(s,v,kind,new Set());return'Installed '+v.name
  }
  private async applyStaged(id:string,files:Array<{source:string;path:string}>,stage:string){
    const applied:Array<{target:string;previous?:string}>=[]
    try{
      for(const [index,item] of files.entries()){
        const target=await this.safePath(id,item.path);await fs.mkdir(dirname(target),{recursive:true})
        let previous:string|undefined
        try{const stat=await fs.stat(target);if(!stat.isFile())throw new Error('Destination is not a file: '+item.path);previous=join(stage,'previous-'+index);await fs.copyFile(target,previous)}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}
        applied.push({target,previous})
        const temp=target+'.yeek-'+randomUUID()+'.tmp'
        try{await fs.copyFile(item.source,temp);await fs.rename(temp,target)}finally{await fs.rm(temp,{force:true}).catch(()=>{})}
      }
    }catch(error){
      const failures:string[]=[]
      for(const item of applied.reverse())try{if(item.previous)await fs.copyFile(item.previous,item.target);else await fs.rm(item.target,{force:true})}catch(e){failures.push(String(e))}
      if(failures.length)throw new Error('Installation failed and rollback needs attention. '+String(error)+' '+failures.join('; '))
      throw error
    }
  }
  private async installVersion(s:Server,v:ModVersion,kind:'mod'|'plugin',seen:Set<string>){
    const plan:ModVersion[]=[]
    const visit=async(version:ModVersion)=>{
      if(seen.has(version.id))return;seen.add(version.id)
      for(const d of version.dependencies||[]){
        if(d.dependency_type!=='required')continue
        let child:ModVersion|undefined
        if(d.version_id){if(!/^[A-Za-z0-9]{1,32}$/.test(d.version_id))throw new Error('Invalid dependency version.');child=await json<ModVersion>('https://api.modrinth.com/v2/version/'+d.version_id)}
        else if(d.project_id)child=(await this.modrinthVersions(d.project_id,s.minecraftVersion,s.software,kind))[0]
        if(!child||!child.game_versions.includes(s.minecraftVersion)||!child.loaders.includes(s.software.toLowerCase()))throw new Error('Required dependency has no compatible version.')
        await visit(child)
      }
      plan.push(version)
    }
    await visit(v)
    const stage=await fs.mkdtemp(join(app.getPath('temp'),'yeek-content-')),files:Array<{source:string;path:string}>=[],names=new Set<string>()
    try{
      for(const version of plan){
        const file=version.files.find(x=>x.primary)||version.files[0],name=file&&basename(file.filename)
        if(!file||!name||name!==file.filename||!name.toLowerCase().endsWith('.jar')||names.has(name.toLowerCase()))throw new Error('Invalid or conflicting dependency file.')
        names.add(name.toLowerCase());const source=join(stage,randomUUID()+'.jar')
        await download(file.url,source,n=>this.progress(s.id,'Downloading '+version.name,n));await verifyHash(source,file.hashes,version.name)
        files.push({source,path:(kind==='plugin'?'plugins':'mods')+'/'+name})
      }
      await this.applyStaged(s.id,files,stage)
    }finally{await fs.rm(stage,{recursive:true,force:true}).catch(()=>{})}
  }
  private async removeMod(id:string,name:string){return this.exclusive(id,()=>this.removeModLocked(id,name))}
  private async removeModLocked(id:string,name:string){const s=this.get(id),folder=s.software==='Paper'?'plugins':'mods',n=basename(name);if(n!==name||!n.toLowerCase().endsWith('.jar'))throw new Error('Select a JAR file.');const file=await this.safePath(id,folder+'/'+n);await fs.access(file);await this.backup(id,true,true);await fs.rm(file)}
  private async modpack(id:string,project:string,versionId?:string){return this.exclusive(id,()=>this.modpackLocked(id,project,versionId))}
  private async modpackLocked(id:string,project:string,versionId?:string){
    const s=this.get(id);if(s.software!=='Fabric')throw new Error('Fabric is required for server modpacks.')
    const rows=await this.modrinthVersions(project,s.minecraftVersion,'Fabric','modpack'),v=versionId?rows.find(x=>x.id===versionId):rows[0];if(!v)throw new Error('No compatible Fabric server pack found.')
    const file=v.files.find(x=>x.primary)||v.files[0];if(!file)throw new Error('This modpack has no download.')
    await this.backup(id,true,true)
    const temp=await fs.mkdtemp(join(app.getPath('temp'),'yeek-pack-')),mr=join(temp,'pack.zip'),unpack=join(temp,'files')
    await fs.mkdir(unpack)
    const staged=new Map<string,string>()
    const trusted=(url:string)=>{try{const u=new URL(url);return u.protocol==='https:'&&(['cdn.modrinth.com','github.com','raw.githubusercontent.com','mediafilez.forgecdn.net','edge.forgecdn.net'].includes(u.hostname)||u.hostname.endsWith('.githubusercontent.com'))}catch{return false}}
    try{
      if(!trusted(file.url))throw new Error('Unsupported modpack download source.')
      await download(file.url,mr,n=>this.progress(id,'Downloading Fabric modpack',n),trusted);await verifyHash(mr,file.hashes,v.name+' modpack');await extractZip(mr,unpack)
      const index=JSON.parse(await fs.readFile(join(unpack,'modrinth.index.json'),'utf8'))
      if(!Array.isArray(index.files)||index.files.length>10000)throw new Error('Invalid or oversized modpack index.')
      for(const item of index.files){
        if(item.env?.server==='unsupported')continue
        const rel=String(item.path).split(String.fromCharCode(92)).join('/');await this.safePath(id,rel)
        const url=item.downloads?.find((u:string)=>trusted(u));if(!url)throw new Error('No supported download source for '+rel)
        const source=join(temp,randomUUID());await download(url,source,undefined,trusted);await verifyHash(source,item.hashes,'Modpack file '+basename(rel));staged.set(rel,source)
      }
      const collect=async(folder:string,relativePath='')=>{
        const entries=await fs.readdir(folder,{withFileTypes:true}).catch((e:NodeJS.ErrnoException)=>{if(e.code==='ENOENT')return [];throw e})
        for(const entry of entries){
          const rel=relativePath?relativePath+'/'+entry.name:entry.name,source=join(folder,entry.name)
          if(entry.isSymbolicLink())throw new Error('Modpack links are not allowed.')
          if(entry.isDirectory())await collect(source,rel)
          else if(entry.isFile()){await this.safePath(id,rel);staged.set(rel,source)}
        }
      }
      for(const name of ['overrides','server-overrides'])await collect(join(unpack,name))
      await this.applyStaged(id,[...staged].map(([path,source])=>({path,source})),temp)
      this.progress(id,'Fabric server pack installed',100);return 'Installed '+v.name
    }finally{await fs.rm(temp,{recursive:true,force:true}).catch(()=>{})}
  }
  private backupFolder(id:string){return join(this.backupsRoot,id)}
  private async backup(id:string,automatic:boolean,internal=false):Promise<Backup>{
    this.get(id)
    if(this.startingId===id||(!internal&&this.busyServers.has(id)))throw new Error('Wait for the current server operation to finish.')
    const previous=this.backupQueue.get(id)
    const operation=(previous?previous.catch(()=>{}):Promise.resolve()).then(()=>this.createBackup(id,automatic))
    this.backupQueue.set(id,operation)
    try{return await operation}finally{if(this.backupQueue.get(id)===operation)this.backupQueue.delete(id)}
  }
  private async flush(proc:ChildProcessWithoutNullStreams){
    await new Promise<void>((ok,fail)=>{
      let text='';const finish=(error?:Error)=>{clearTimeout(timer);proc.stdout.off('data',data);proc.stderr.off('data',data);proc.off('close',closed);error?fail(error):ok()}
      const data=(chunk:Buffer|string)=>{text=(text+String(chunk)).slice(-8192);if(/Saved the game|Saved the world|Saved all (?:dimensions|chunks)|All dimensions are saved/i.test(text))finish()}
      const closed=()=>finish(new Error('Server stopped before its world flush was confirmed.'))
      const timer=setTimeout(()=>finish(new Error('World flush was not confirmed. Stop the server and make an offline backup.')),60000)
      proc.stdout.on('data',data);proc.stderr.on('data',data);proc.once('close',closed)
      proc.stdin.write('save-off\nsave-all flush\n',error=>{if(error)finish(error)})
    })
  }
  private async createBackup(id:string,automatic:boolean):Promise<Backup>{
    this.get(id);const folder=this.backupFolder(id)
    if((await fs.lstat(this.backupsRoot)).isSymbolicLink())throw new Error('Backup directory links are not allowed.')
    try{if((await fs.lstat(folder)).isSymbolicLink())throw new Error('Backup links are not allowed.')}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}
    await fs.mkdir(folder,{recursive:true});const bid=randomUUID(),file=join(folder,bid+'.zip'),name=(automatic?'Automatic ':'Backup ')+new Date().toISOString().replace(/[T:]/g,'-').slice(0,19)
    this.progress(id,'Creating server backup');const proc=this.running.get(id)
    try{
      if(proc&&!proc.stdin.destroyed)await this.flush(proc)
      await powershell('$ErrorActionPreference="Stop";Add-Type -AssemblyName System.IO.Compression.FileSystem;[System.IO.Compression.ZipFile]::CreateFromDirectory('+q(this.dir(id))+','+q(file)+')')
      const stat=await fs.stat(file),row:Backup={id:bid,serverId:id,name,file,createdAt:new Date().toISOString(),size:stat.size,automatic}
      await fs.writeFile(join(folder,bid+'.json'),JSON.stringify(row,null,2),'utf8');this.progress(id,'Backup created',100);return row
    }catch(e){await fs.rm(file,{force:true}).catch(()=>{});throw e}
    finally{if(proc&&!proc.stdin.destroyed&&!proc.killed)proc.stdin.write('save-on\n',()=>{})}
  }
  private async backups(id:string):Promise<Backup[]>{this.get(id);const folder=this.backupFolder(id),names=await fs.readdir(folder).catch(()=>[]),rows:Backup[]=[];for(const n of names.filter(x=>x.endsWith('.json'))){try{const row=JSON.parse(await fs.readFile(join(folder,n),'utf8')) as Backup;if(row.serverId===id)rows.push(row)}catch{}}return rows.sort((a,b)=>b.createdAt.localeCompare(a.createdAt))}
  private async record(id:string,bid:string){
    valid(id);valid(bid)
    const row=(await this.backups(id)).find(x=>x.id===bid&&x.serverId===id)
    if(!row)throw new Error('Backup does not belong to this server.')
    // Never trust a path stored in editable backup metadata.
    const file=join(this.backupFolder(id),bid+'.zip')
    for(const p of [this.backupsRoot,this.backupFolder(id),file]){
      try{if((await fs.lstat(p)).isSymbolicLink())throw new Error('Backup links are not allowed.')}
      catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}
    }
    return {...row,file}
  }
  private async renameBackup(id:string,bid:string,name:string){const row=await this.record(id,bid);row.name=clean(name);await fs.writeFile(join(this.backupFolder(id),bid+'.json'),JSON.stringify(row,null,2),'utf8')}
  private async deleteBackup(id:string,bid:string){const row=await this.record(id,bid);await fs.rm(row.file,{force:true});await fs.rm(join(this.backupFolder(id),bid+'.json'),{force:true})}
  private async restore(id:string,bid:string){return this.exclusive(id,async()=>{
    const row=await this.record(id,bid)
    await this.backup(id,true,true)
    const stage=join(this.root,'.restore-'+randomUUID()),old=join(this.root,'.previous-'+randomUUID()),target=this.dir(id)
    await fs.mkdir(stage,{recursive:true});let moved=false
    try{
      await extractZip(row.file,stage)
      if(!(await fs.readdir(stage)).length)throw new Error('Backup archive is empty.')
      await fs.rename(target,old);moved=true
      try{await fs.rename(stage,target)}catch(e){await fs.rename(old,target);moved=false;throw e}
      moved=false;await fs.rm(old,{recursive:true,force:true}).catch(()=>{})
    }finally{
      if(moved)console.error('[Yeek] Previous server retained at',old)
      await fs.rm(stage,{recursive:true,force:true}).catch(()=>{})
    }
  })}

}
export async function registerYeekService(window:()=>BrowserWindow|null){const service=new YeekService(window);await service.register();return service}
