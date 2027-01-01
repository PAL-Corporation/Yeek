import { app, BrowserWindow, dialog, ipcMain } from 'electron'
import { spawn, spawnSync, execFile, type ChildProcessWithoutNullStreams } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { createReadStream, createWriteStream } from 'node:fs'
import * as fs from 'node:fs/promises'
import { basename, dirname, delimiter, extname, join, relative, resolve, sep } from 'node:path'
import { promisify } from 'node:util'
import { requiredJava, parseJavaMajor, type Software } from './java-policy'
import { Readable, Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'

type Server = { id:string; name:string; software:Software; minecraftVersion:string; initialMemory:number; maxMemory:number; eulaAccepted:boolean; createdAt:string; installed:boolean; installedVersion?:string; backupHours:number; favorite:boolean }
type PublicServer = Server & { status:'Offline'|'Online'; directory:string; pid?:number }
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
async function download(url:string,target:string,progress?:(v:number|null)=>void){const r=await fetch(url,{headers:{'User-Agent':agent},signal:AbortSignal.timeout(1200000)});if(!r.ok||!r.body)throw new Error('Download failed ('+r.status+'): '+url);await fs.mkdir(resolve(target,'..'),{recursive:true});let n=0,last=0;const total=Number(r.headers.get('content-length'))||0;const meter=new Transform({transform(b:Buffer,_e,cb){n+=b.length;if(Date.now()-last>400){last=Date.now();progress?.(total?Math.min(99,Math.round(n/total*100)):null)}cb(null,b)}});try{await pipeline(Readable.fromWeb(r.body as any),meter,createWriteStream(target));progress?.(100)}catch(e){await fs.rm(target,{force:true}).catch(()=>{});throw e}}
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
  private root=join(app.getPath('userData'),'servers')
  private backupsRoot=join(app.getPath('userData'),'backups')
  private javaRoot=join(app.getPath('userData'),'runtimes')
  private servers:Server[]=[]
  private running=new Map<string,ChildProcessWithoutNullStreams>()
  private starting=false
  private shuttingDown=false
  private stopping=new Map<string,Promise<void>>()
  private propertyWrites=new Map<string,Promise<void>>()
  private backupQueue=new Map<string,Promise<Backup>>()
  private started=new Map<string,number>()
  private schedulers=new Map<string,NodeJS.Timeout>()
  private statTimers=new Map<string,NodeJS.Timeout>()
  private javaInstalls=new Map<number,Promise<string>>()
  constructor(private window:()=>BrowserWindow|null){}
  hasActiveServer(){return this.starting||this.running.size>0}
  async shutdown(){
    this.shuttingDown=true
    await Promise.all([...this.running.keys()].map(id=>this.stop(id,false)))
    for(const timer of [...this.schedulers.values(),...this.statTimers.values()])clearInterval(timer)
  }
  private emit(x:object){this.window()?.webContents.send('yeek:event',x)}
  private on(ch:string,fn:(...a:any[])=>any){ipcMain.handle(ch,async(...a)=>{try{return await fn(...a)}catch(e){const message=e instanceof Error?e.message:String(e);this.emit({type:'error',message});throw new Error(message)}})}
  async register(){
    await Promise.all([this.root,this.backupsRoot,this.javaRoot].map(x=>fs.mkdir(x,{recursive:true})))
    try{this.servers=(JSON.parse(await fs.readFile(join(this.root,'index.json'),'utf8')) as Server[]).map(s=>({...s,favorite:Boolean(s.favorite)}))}catch{this.servers=[]}
    for(const s of this.servers)this.schedule(s)
    this.on('server:list',()=>this.list());this.on('server:versions',(_e,sw:Software)=>this.versions(sw))
    this.on('java:status',(_e,sw:Software,v:string)=>this.javaStatus(sw,v))
    this.on('java:install',(_e,sw:Software,v:string)=>this.prepareJava(sw,v))
    this.on('server:create',(_e,input:any)=>this.create(input));this.on('server:update',(_e,id:string,p:any)=>this.update(id,p))
    this.on('server:acceptEula',(_e,id:string,yes:boolean)=>this.acceptEula(id,yes));this.on('server:delete',(_e,id:string)=>this.deleteServer(id))
    this.on('server:install',(_e,id:string)=>this.install(this.get(id)));this.on('server:start',(_e,id:string)=>this.start(id))
    this.on('server:stop',(_e,id:string)=>this.stop(id,false));this.on('server:kill',(_e,id:string)=>this.stop(id,true))
    this.on('server:restart',async(_e,id:string)=>{await this.stop(id,false);return this.start(id)})
    this.on('server:command',(_e,id:string,c:string)=>this.command(id,c));this.on('server:statsStart',(_e,id:string)=>this.watchStats(id))
    this.on('server:properties',(_e,id:string)=>this.properties(id));this.on('server:setProperty',(_e,id:string,k:string,v:string)=>this.setProperty(id,k,v))
    this.on('server:files',(_e,id:string,f:string)=>this.files(id,f));this.on('server:fileRead',(_e,id:string,p:string)=>this.readFile(id,p))
    this.on('server:fileSave',(_e,id:string,p:string,t:string)=>this.saveFile(id,p,t));this.on('server:fileRename',(_e,id:string,p:string,n:string)=>this.renameFile(id,p,n))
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
  private async persist(){const tmp=join(this.root,'index.tmp');await fs.writeFile(tmp,JSON.stringify(this.servers,null,2),'utf8');await fs.rename(tmp,join(this.root,'index.json'))}
  private get(id:string){valid(id);const s=this.servers.find(x=>x.id===id);if(!s)throw new Error('Server not found.');return s}
  private dir(id:string){valid(id);return join(this.root,id)}
  private public(s:Server):PublicServer{const p=this.running.get(s.id);return{...s,status:p&&p.exitCode===null?'Online':'Offline',directory:this.dir(s.id),pid:p?.pid}}
  private list(){return this.servers.map(s=>this.public(s))}
  private progress(id:string,message:string,percent:number|null=null){this.emit({type:'progress',serverId:id,message,percent})}
  private schedule(s:Server){const old=this.schedulers.get(s.id);if(old)clearInterval(old);this.schedulers.delete(s.id);if(s.backupHours>0)this.schedulers.set(s.id,setInterval(()=>void this.backup(s.id,true).catch(e=>this.emit({type:'error',message:'Scheduled backup failed: '+String(e)})),Math.min(168,s.backupHours)*3600000))}
  private async versions(sw:Software):Promise<string[]>{
    if(!softwareNames.includes(sw))throw new Error('Unsupported server software.')
    let out:string[]=[]
    if(sw==='Vanilla'){const d=await json<any>('https://launchermeta.mojang.com/mc/game/version_manifest_v2.json');out=d.versions.filter((v:any)=>v.type==='release').map((v:any)=>v.id)}
    else if(sw==='Fabric'){out=(await json<any[]>('https://meta.fabricmc.net/v2/versions/game')).map(v=>v.version)}
    else if(sw==='Paper'){const d=await json<any>('https://fill.papermc.io/v3/projects/paper');out=Object.values(d.versions||{}).flat() as string[]}
    else{const url=sw==='Forge'?'https://maven.minecraftforge.net/net/minecraftforge/forge/maven-metadata.xml':'https://maven.neoforged.net/releases/net/neoforged/neoforge/maven-metadata.xml';const r=await fetch(url,{headers:{'User-Agent':agent},signal:AbortSignal.timeout(45000)});if(!r.ok)throw new Error('Could not load '+sw+' versions.');const all=Array.from((await r.text()).matchAll(/<version>([^<]+)<\/version>/g),m=>m[1]);out=sw==='Forge'?all.map(x=>x.split('-')[0]):[...new Set(all.map(x=>{const p=x.split('.');return'1.'+p[0]+'.'+p[1]}))]}
    return[...new Set(out)].sort(versionSort)
  }
  private async create(input:any):Promise<PublicServer>{
    if(!softwareNames.includes(input.software))throw new Error('Choose supported server software.')
    if(!/^\d+\.\d+(?:\.\d+)?$/.test(input.minecraftVersion||''))throw new Error('Choose a Minecraft version.')
    if(input.software==='NeoForge'&&Number(input.minecraftVersion.split('.')[1])<20)throw new Error('NeoForge does not support this version.')
    const start=Math.max(1,Math.min(64,Number(input.initialMemory)||2))
    const s:Server={id:randomUUID(),name:clean(input.name),software:input.software,minecraftVersion:input.minecraftVersion,initialMemory:start,maxMemory:Math.max(start,Math.min(64,Number(input.maxMemory)||4)),eulaAccepted:Boolean(input.eulaAccepted),createdAt:new Date().toISOString(),installed:false,backupHours:0,favorite:false}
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
      const pkg=assets[0]?.binary?.package
      if(!pkg?.link||!pkg.checksum)throw new Error('Eclipse Temurin does not provide this Windows runtime.')
      report('Downloading Eclipse Temurin Java '+major,null)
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
  private async install(s:Server):Promise<PublicServer>{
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
    const prefix=forge?s.minecraftVersion+'-':String(Number(p[1]))+'.'+String(Number(p[2]||0))+'.'
    const build=all.filter(x=>x.startsWith(prefix)).sort(versionSort)[0];if(!build)throw new Error(s.software+' has no build for '+s.minecraftVersion+'.')
    const artifact=forge?'forge-'+build+'-installer.jar':'neoforge-'+build+'-installer.jar',installer=join(this.dir(s.id),artifact)
    await download(root+group+'/'+build+'/'+artifact,installer,n=>this.progress(s.id,'Downloading '+s.software+' installer',n))
    this.progress(s.id,'Running official '+s.software+' installer')
    const result=spawnSync(java,['-jar',installer,'--installServer'],{cwd:this.dir(s.id),encoding:'utf8',timeout:900000,maxBuffer:12*1024*1024,windowsHide:true})
    if(result.error)throw result.error;if(result.status!==0){const detail=String(result.stderr||result.stdout||result.status);throw new Error(s.software+' installer failed: '+detail.slice(-2000))}
    try{await fs.access(join(this.dir(s.id),'run.bat'))}catch{throw new Error(s.software+' installer did not create run.bat.')}
    s.installedVersion=s.software+' '+build;await fs.rm(installer,{force:true})
  }
  private async acceptEula(id:string,yes:boolean){const s=this.get(id);s.eulaAccepted=Boolean(yes);await fs.writeFile(join(this.dir(id),'eula.txt'),'eula='+s.eulaAccepted+'\n','utf8');await this.persist();return this.public(s)}
  private async update(id:string,p:any){const s=this.get(id);if(p.name!==undefined)s.name=clean(p.name);if(p.initialMemory!==undefined)s.initialMemory=Math.max(1,Math.min(64,Number(p.initialMemory)||1));if(p.maxMemory!==undefined)s.maxMemory=Math.max(s.initialMemory,Math.min(64,Number(p.maxMemory)||s.initialMemory));if(p.backupHours!==undefined)s.backupHours=Math.max(0,Math.min(168,Number(p.backupHours)||0));if(p.favorite!==undefined)s.favorite=Boolean(p.favorite);await this.persist();this.schedule(s);this.emit({type:'servers',servers:this.list()});return this.public(s)}
  private async deleteServer(id:string){const s=this.get(id);if(s.favorite)throw new Error('Remove this server from Favorites before deleting it.');if(this.running.has(id))throw new Error('Stop this server before deleting it.');this.servers=this.servers.filter(x=>x.id!==id);await Promise.all([fs.rm(this.dir(id),{recursive:true,force:true}),fs.rm(join(this.backupsRoot,id),{recursive:true,force:true})]);const a=this.schedulers.get(id),b=this.statTimers.get(id);if(a)clearInterval(a);if(b)clearInterval(b);this.schedulers.delete(id);this.statTimers.delete(id);await this.persist();this.emit({type:'servers',servers:this.list()});return true}
  private async start(id:string){
    const s=this.get(id);if(this.running.has(id))throw new Error('This server is already running.');if(!s.installed)throw new Error('Install server software first.');if(!s.eulaAccepted)throw new Error('Accept the Minecraft EULA before starting.')
    if(this.shuttingDown||this.starting||this.running.size)throw new Error('Only one server can run at a time. Stop the current server first.')
    this.starting=true
    try{
    const java=await this.ensureJava(this.runtimeMajor(s.software,s.minecraftVersion),id),dir=this.dir(id);let command=java,args=['-Xms'+s.initialMemory+'G','-Xmx'+s.maxMemory+'G']
    try{await fs.access(join(dir,'run.bat'));command='cmd.exe';args=['/d','/s','/c','"'+join(dir,'run.bat')+'" nogui']}catch{try{await fs.access(join(dir,'server.jar'))}catch{throw new Error('Server JAR is missing. Reinstall this server.')};args.push('-jar',join(dir,'server.jar'),'nogui')}
    if(this.shuttingDown)throw new Error('Yeek is shutting down.')
    const javaHome=java==='java'?undefined:dirname(dirname(java))
    const env=javaHome?{...process.env,JAVA_HOME:javaHome,PATH:dirname(java)+delimiter+(process.env.PATH||process.env.Path||'')}:process.env
    const p=spawn(command,args,{cwd:dir,env,windowsHide:true,stdio:['pipe','pipe','pipe']}) as ChildProcessWithoutNullStreams;this.running.set(id,p);this.started.set(id,Date.now())
    p.stdout.setEncoding('utf8');p.stderr.setEncoding('utf8');p.stdout.on('data',x=>this.console(id,String(x)));p.stderr.on('data',x=>this.console(id,String(x)))
    p.on('error',e=>{this.console(id,'\n[Yeek] '+e.message+'\n')})
    p.on('close',code=>{if(this.running.get(id)===p){this.running.delete(id);this.started.delete(id)}this.console(id,'\n[Yeek] Process exited with code '+code+'.\n');this.emit({type:'servers',servers:this.list()})})
    this.emit({type:'servers',servers:this.list()});return this.public(s)
    }finally{this.starting=false}
  }
  private async stop(id:string,force:boolean){
    this.get(id);const p=this.running.get(id);if(!p)return
    const pending=this.stopping.get(id);if(pending)return pending
    const terminate=()=>{if(process.platform==='win32'&&p.pid){const result=spawnSync('taskkill',['/pid',String(p.pid),'/t','/f'],{windowsHide:true});if(result.status!==0)p.kill()}else p.kill('SIGKILL')}
    const operation=new Promise<void>((done,reject)=>{
      let deadline:NodeJS.Timeout
      const timer=setTimeout(()=>{terminate();deadline=setTimeout(()=>reject(new Error('Server did not exit. Check its process before starting another.')),5000)},force?0:30000)
      p.once('close',()=>{clearTimeout(timer);if(deadline)clearTimeout(deadline);done()})
      if(!force&&!p.stdin.destroyed)p.stdin.write('stop\n',()=>{})
    })
    this.stopping.set(id,operation)
    try{await operation}finally{this.stopping.delete(id)}
  }
  private command(id:string,cmd:string){const p=this.running.get(id),c=String(cmd).trim();if(!p||p.exitCode!==null)throw new Error('The server is not running.');if(!c||/[\r\n]/.test(c))throw new Error('Enter one command at a time.');p.stdin.write(c+'\n')}
  private console(id:string,text:string){this.emit({type:'console',serverId:id,text});void fs.appendFile(join(app.getPath('userData'),'server-console-'+id+'.log'),text,'utf8').catch(()=>{})}
  private watchStats(id:string){
    this.get(id);for(const timer of this.statTimers.values())clearInterval(timer);this.statTimers.clear()
    const tick=async()=>{const p=this.running.get(id);let cpu:number|null=null,memory:number|null=null;if(p?.pid&&process.platform==='win32'){try{const v=JSON.parse(await powershell('$p=Get-CimInstance Win32_PerfFormattedData_PerfProc_Process -Filter "IDProcess = '+Number(p.pid)+'" | Select-Object -First 1;if($p){@{cpu=[math]::Round($p.PercentProcessorTime/[Environment]::ProcessorCount,1);memory=[int64]$p.WorkingSetPrivate}|ConvertTo-Json -Compress}'));cpu=Number.isFinite(v.cpu)?v.cpu:null;memory=Number.isFinite(v.memory)?v.memory:null}catch{}}this.emit({type:'stats',stats:{serverId:id,cpu,memoryBytes:memory,uptimeSeconds:p?Math.floor((Date.now()-(this.started.get(id)||Date.now()))/1000):0}})}
    void tick();this.statTimers.set(id,setInterval(()=>void tick(),5000))
  }
  private async properties(id:string):Promise<Record<string,string>>{this.get(id);const text=await fs.readFile(join(this.dir(id),'server.properties'),'utf8').catch(()=>''),out:Record<string,string>={};for(const line of text.split(/\r?\n/)){if(!line||/^[#!]/.test(line))continue;const i=line.search(/[=:]/);if(i>0)out[line.slice(0,i).trim()]=line.slice(i+1).trim()}return out}
  private async setProperty(id:string,key:string,value:string){
    this.get(id);if(!/^[A-Za-z0-9_.-]+$/.test(key))throw new Error('Invalid property name.')
    const previous=this.propertyWrites.get(id)||Promise.resolve()
    const write=previous.catch(()=>{}).then(async()=>{
      const file=join(this.dir(id),'server.properties'),raw=await fs.readFile(file,'utf8').catch(()=>''),lines=raw.split(/\r?\n/)
      const index=lines.findIndex(line=>!/^\s*[#!]/.test(line)&&line.split(/[=:]/,1)[0].trim()===key)
      const entry=key+'='+String(value).replace(/[\r\n]/g,'')
      if(index>=0)lines[index]=entry;else{if(lines.at(-1)==='')lines.pop();lines.push(entry)}
      await fs.writeFile(file,lines.join('\n')+(lines.at(-1)===''?'':'\n'),'utf8')
    })
    this.propertyWrites.set(id,write)
    try{await write}finally{if(this.propertyWrites.get(id)===write)this.propertyWrites.delete(id)}
  }
  private async safePath(id:string,rel:string){
    const root=this.dir(id),cleanPath=String(rel||'').replace(/\\/g,'/').replace(/^\/+/,'')
    if(cleanPath&&(cleanPath.split('/').some(x=>x==='..'||x==='.')||/^[A-Za-z]:/.test(cleanPath)))throw new Error('That path is not allowed.')
    const target=resolve(root,cleanPath);if(target!==root&&!target.startsWith(root+sep))throw new Error('Path is outside this server folder.')
    let walk=root;for(const part of cleanPath?cleanPath.split('/'):[]){walk=join(walk,part);try{if((await fs.lstat(walk)).isSymbolicLink())throw new Error('Symbolic links cannot be browsed.')}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}}
    return target
  }
  private async files(id:string,folder:string){
    const dir=await this.safePath(id,folder)
    const rows=await fs.readdir(dir,{withFileTypes:true}).catch((error:NodeJS.ErrnoException)=>{if(error.code==='ENOENT')return [];throw error})
    return await Promise.all(rows.filter(row=>!row.isSymbolicLink()).map(async row=>{const stat=await fs.stat(join(dir,row.name));return{name:row.name,path:folder?folder.replace(/\/$/,'')+'/'+row.name:row.name,type:row.isDirectory()?'folder':'file',size:row.isDirectory()?0:stat.size,modifiedAt:stat.mtime.toISOString()}}))
  }
  private async readFile(id:string,path:string){const f=await this.safePath(id,path),s=await fs.stat(f);if(!s.isFile()||s.size>2*1024*1024)throw new Error('Only files up to 2 MB can be previewed.');return fs.readFile(f,'utf8')}
  private async saveFile(id:string,path:string,text:string){const f=await this.safePath(id,path);if(Buffer.byteLength(text)>5*1024*1024)throw new Error('Files larger than 5 MB cannot be edited.');await fs.writeFile(f,text,'utf8')}
  private async renameFile(id:string,path:string,name:string){const from=await this.safePath(id,path),n=basename(String(name).trim());if(!n||n==='.'||n==='..')throw new Error('Enter a valid name.');const parent=relative(this.dir(id),from).split(sep).slice(0,-1).join('/');await fs.rename(from,await this.safePath(id,parent?parent+'/'+n:n))}
  private async deleteFile(id:string,path:string){const f=await this.safePath(id,path);if(f===this.dir(id))throw new Error('Cannot delete the server folder.');await fs.rm(f,{recursive:true})}
  private async mkdir(id:string,folder:string,name:string){const n=basename(String(name).trim());if(!n||n==='.'||n==='..')throw new Error('Enter a valid folder name.');await fs.mkdir(await this.safePath(id,folder?folder.replace(/\/$/,'')+'/'+n:n))}
  private async upload(id:string,folder:string,paths:string[]){if(paths.length>100)throw new Error('You can upload up to 100 files at once.');const dest=await this.safePath(id,folder);await fs.mkdir(dest,{recursive:true});for(const file of paths)await fs.copyFile(resolve(file),join(dest,basename(file)));return paths.length}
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
  private async installMod(id:string,project:string,versionId?:string){
    const s=this.get(id),kind=s.software==='Paper'?'plugin':'mod';if(kind==='mod'&&!['Fabric','Forge','NeoForge'].includes(s.software))throw new Error('This server cannot load mods.')
    const rows=await this.modrinthVersions(project,s.minecraftVersion,s.software,kind),v=versionId?rows.find(x=>x.id===versionId):rows[0];if(!v)throw new Error('No compatible Modrinth version was found.')
    await this.backup(id,true);await this.installVersion(s,v,kind,new Set());return'Installed '+v.name
  }
  private async installVersion(s:Server,v:ModVersion,kind:'mod'|'plugin',seen:Set<string>){
    if(seen.has(v.id))return;seen.add(v.id);const folder=join(this.dir(s.id),kind==='plugin'?'plugins':'mods');await fs.mkdir(folder,{recursive:true})
    const file=v.files.find(x=>x.primary)||v.files[0];if(!file)throw new Error(v.name+' has no download file.')
    if(!file.filename.toLowerCase().endsWith('.jar'))throw new Error('The selected server project is not a JAR file.')
    const temp=join(app.getPath('temp'),'yeek-'+randomUUID()+'-'+basename(file.filename));await download(file.url,temp,n=>this.progress(s.id,'Downloading '+v.name,n))
    try{await verifyHash(temp,file.hashes,v.name)}catch(e){await fs.rm(temp,{force:true});throw e}
    await fs.copyFile(temp,join(folder,basename(file.filename)));await fs.rm(temp,{force:true})
    for(const d of v.dependencies||[]){if(d.dependency_type!=='required')continue;if(d.version_id){const child=await json<ModVersion>('https://api.modrinth.com/v2/version/'+d.version_id);if(child.game_versions.includes(s.minecraftVersion)&&child.loaders.includes(s.software.toLowerCase()))await this.installVersion(s,child,kind,seen);else throw new Error('Required dependency has no compatible loader version.')}else if(d.project_id){const options=await this.modrinthVersions(d.project_id,s.minecraftVersion,s.software,kind);if(!options.length)throw new Error('Required dependency has no compatible version: '+d.project_id);await this.installVersion(s,options[0],kind,seen)}}
  }
  private async removeMod(id:string,name:string){const s=this.get(id),folder=s.software==='Paper'?'plugins':'mods',n=basename(name);if(n!==name||!n.toLowerCase().endsWith('.jar'))throw new Error('Select a JAR file.');const file=await this.safePath(id,folder+'/'+n);await fs.access(file);await this.backup(id,true);await fs.rm(file)}
  private async modpack(id:string,project:string,versionId?:string){
    const s=this.get(id);if(s.software!=='Fabric')throw new Error('Fabric is required for server modpacks.')
    const rows=await this.modrinthVersions(project,s.minecraftVersion,'Fabric','modpack'),v=versionId?rows.find(x=>x.id===versionId):rows[0];if(!v)throw new Error('No compatible Fabric server pack found.')
    const file=v.files.find(x=>x.primary)||v.files[0];if(!file)throw new Error('This modpack has no download.')
    await this.backup(id,true)
    const temp=join(app.getPath('temp'),'yeek-pack-'+randomUUID()),mr=join(temp,'pack.mrpack'),zip=join(temp,'pack.zip'),unpack=join(temp,'files');await fs.mkdir(unpack,{recursive:true})
    try{
      await download(file.url,mr,n=>this.progress(id,'Downloading Fabric modpack',n));await verifyHash(mr,file.hashes,v.name+' modpack');await fs.copyFile(mr,zip)
      await extractZip(zip,unpack)
      const index=JSON.parse(await fs.readFile(join(unpack,'modrinth.index.json'),'utf8')) as any
      for(const item of index.files||[]){if(item.env?.server==='unsupported')continue;const rel=String(item.path).replace(/\\/g,'/');if(rel.startsWith('/')||rel.split('/').includes('..'))throw new Error('Modpack has an unsafe path.');if(!item.downloads?.[0])continue;const target=join(this.dir(id),rel);await fs.mkdir(resolve(target,'..'),{recursive:true});const tmp=join(temp,randomUUID()+extname(rel));await download(item.downloads[0],tmp);await verifyHash(tmp,item.hashes,'Modpack file '+basename(rel));await fs.copyFile(tmp,target)}
      for(const overrides of ['overrides','server-overrides']){try{await fs.cp(join(unpack,overrides),this.dir(id),{recursive:true,force:true})}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e}}
      this.progress(id,'Modrinth Fabric server pack installed',100);return'Installed '+v.name
    }finally{await fs.rm(temp,{recursive:true,force:true}).catch(()=>{})}
  }
  private backupFolder(id:string){return join(this.backupsRoot,id)}
  private async backup(id:string,automatic:boolean):Promise<Backup>{
    this.get(id)
    const previous=this.backupQueue.get(id)
    const operation=(previous?previous.catch(()=>{}):Promise.resolve()).then(()=>this.createBackup(id,automatic))
    this.backupQueue.set(id,operation)
    try{return await operation}finally{if(this.backupQueue.get(id)===operation)this.backupQueue.delete(id)}
  }
  private async createBackup(id:string,automatic:boolean):Promise<Backup>{
    this.get(id);const folder=this.backupFolder(id);await fs.mkdir(folder,{recursive:true});const bid=randomUUID(),file=join(folder,bid+'.zip'),name=(automatic?'Automatic ':'Backup ')+new Date().toISOString().replace(/[T:]/g,'-').slice(0,19)
    this.progress(id,'Creating server backup');const proc=this.running.get(id);if(proc&&!proc.stdin.destroyed){proc.stdin.write('save-off\nsave-all flush\n');await new Promise(r=>setTimeout(r,1200))}try{await powershell('$ErrorActionPreference="Stop";Add-Type -AssemblyName System.IO.Compression.FileSystem;[System.IO.Compression.ZipFile]::CreateFromDirectory('+q(this.dir(id))+','+q(file)+')')}finally{if(proc&&!proc.stdin.destroyed)proc.stdin.write('save-on\n')}
    const stat=await fs.stat(file),row:Backup={id:bid,serverId:id,name,file,createdAt:new Date().toISOString(),size:stat.size,automatic};await fs.writeFile(join(folder,bid+'.json'),JSON.stringify(row,null,2),'utf8');this.progress(id,'Backup created',100);return row
  }
  private async backups(id:string):Promise<Backup[]>{this.get(id);const folder=this.backupFolder(id),names=await fs.readdir(folder).catch(()=>[]),rows:Backup[]=[];for(const n of names.filter(x=>x.endsWith('.json'))){try{const row=JSON.parse(await fs.readFile(join(folder,n),'utf8')) as Backup;if(row.serverId===id)rows.push(row)}catch{}}return rows.sort((a,b)=>b.createdAt.localeCompare(a.createdAt))}
  private async record(id:string,bid:string){const row=(await this.backups(id)).find(x=>x.id===bid&&x.serverId===id);if(!row)throw new Error('Backup does not belong to this server.');return row}
  private async renameBackup(id:string,bid:string,name:string){const row=await this.record(id,bid);row.name=clean(name);await fs.writeFile(join(this.backupFolder(id),bid+'.json'),JSON.stringify(row,null,2),'utf8')}
  private async deleteBackup(id:string,bid:string){const row=await this.record(id,bid);await fs.rm(row.file,{force:true});await fs.rm(join(this.backupFolder(id),bid+'.json'),{force:true})}
  private async restore(id:string,bid:string){
    const row=await this.record(id,bid);if(this.running.has(id))throw new Error('Stop this server before restore.');await this.backup(id,true)
    const temp=join(app.getPath('temp'),'yeek-restore-'+randomUUID());await fs.mkdir(temp,{recursive:true})
    try{await extractZip(row.file,temp);await fs.rm(this.dir(id),{recursive:true,force:true});await fs.mkdir(this.dir(id),{recursive:true});await fs.cp(temp,this.dir(id),{recursive:true,force:true})}finally{await fs.rm(temp,{recursive:true,force:true}).catch(()=>{})}
  }
}
export async function registerYeekService(window:()=>BrowserWindow|null){const service=new YeekService(window);await service.register();return service}
