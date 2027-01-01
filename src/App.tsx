import { useEffect, useMemo, useRef, useState, type PointerEvent, type ReactNode } from 'react'
import yeekLogo from '../build/icon.png'
import { CreateServerDialog } from './CreateServerDialog'
import { ModrinthStudio } from './ModrinthStudio'
import { WorldScene } from './WorldScene'
import { SoftwareGlyph } from './SoftwareModel'
import { StudioIcon } from './StudioIcon'
import { useModalFocus } from './useModalFocus'
import { LocalUserDialog } from './LocalUserDialog'
import { readProfiles, sameProfile, saveProfiles, validProfileName } from './localProfiles'
import { load as parseYaml } from 'js-yaml'
import { parse as parseToml } from 'smol-toml'
import { Grid2X2 } from 'lucide-react'
import { Home as HomeIcon, Server, Compass, Settings, History, Info, Search, Minus, Square, X, Play, Plus, MoreHorizontal, Zap, ArrowRight, CircleUserRound, ChevronDown, Check, Palette, UserRound, Globe, Cpu, Pencil, Trash2, Folder, Download, Package, Activity, Clock3, RefreshCw, FileText, HardDrive, Shield, Bell, Upload, Terminal, SlidersHorizontal, Save, ChevronRight, ChevronLeft, SquareTerminal, Star, CloudUpload, Code2, RotateCcw, Skull, MemoryStick, FolderPlus, CircleStop, LoaderCircle, Sun, Moon, Box, Radio } from 'lucide-react'

type Page='Home'|'Instances'|'Servers'|'Modrinth'|'Backup & Restore'|'Settings'|'About'
type Tab='Overview'|'Console'|'Plugins & Mods'|'Properties'|'Files'|'Backups'
export type Sw='Paper'|'Fabric'|'Vanilla'|'Forge'|'NeoForge'
export type YeekServer={id:string;name:string;software:Sw;minecraftVersion:string;initialMemory:number;maxMemory:number;eulaAccepted:boolean;createdAt:string;installed:boolean;installedVersion?:string;backupHours:number;favorite:boolean;status:'Online'|'Offline';directory:string;pid?:number;ready?:boolean}
type FileRow={name:string;path:string;type:'file'|'folder';size:number;modifiedAt:string}
type Backup={id:string;serverId:string;name:string;file:string;createdAt:string;size:number;automatic:boolean}
type Event={type:string;serverId?:string;text?:string;message?:string;percent?:number|null;servers?:YeekServer[];stats?:Stats;update?:UpdateState}
type UpdateState={status:'checking'|'available'|'not-available'|'downloading'|'downloaded'|'error';currentVersion:string;version?:string;percent?:number;error?:string;message?:string;notes?:string}
type Stats={serverId:string;cpu:number|null;memoryBytes:number|null;uptimeSeconds:number}

const nav:{name:Page;label:string;icon:any;group:string}[]=[
 {name:'Home',label:'Home',icon:HomeIcon,group:'Workspace'},
 {name:'Instances',label:'Instances',icon:Radio,group:'Workspace'},
 {name:'Servers',label:'Servers',icon:Server,group:'Workspace'},
 {name:'Modrinth',label:'Modrinth',icon:Package,group:'Workspace'},
 {name:'Backup & Restore',label:'Backups',icon:History,group:'Workspace'},
 {name:'Settings',label:'Settings',icon:Settings,group:'Application'},
 {name:'About',label:'About',icon:Info,group:'Application'}
]
const fmtBytes=(n:number)=>n<1024*1024?(n/1024).toFixed(0)+' KB':(n/1024/1024).toFixed(1)+' MB'
const displayStatus=(s:Pick<YeekServer,'status'|'ready'>)=>s.status==='Online'&&!s.ready?'Starting':s.status
const fmtUptime=(n:number)=>{const h=Math.floor(n/3600),m=Math.floor(n%3600/60),s=n%60;return [h,m,s].map(x=>String(x).padStart(2,'0')).join(':')}
function App(){
 const [page,setPage]=useState<Page>('Home'),[servers,setServers]=useState<YeekServer[]>([]),[serversLoaded,setServersLoaded]=useState(false),[selectedId,setSelectedId]=useState(''),[tab,setTab]=useState<Tab>('Overview')
 const [profile,setProfile]=useState(localStorage.getItem('yeek-user')||''),[loginName,setLoginName]=useState(localStorage.getItem('yeek-user')||''),[logged,setLogged]=useState(Boolean(localStorage.getItem('yeek-user')))
 const [profiles,setProfiles]=useState(()=>readProfiles(localStorage))
 const [userDialog,setUserDialog]=useState(false)
 const [theme,setTheme]=useState<'dark'|'light'>(()=>localStorage.getItem('yeek-theme')==='light'?'light':'dark')
 useEffect(()=>{document.documentElement.dataset.theme=theme;localStorage.setItem('yeek-theme',theme)},[theme])
 useEffect(()=>{if(profile)saveProfiles(localStorage,profiles,profile)},[profiles,profile])
 const selectProfile=(name:string,add=false)=>{
  if(!canNavigate())return
  if(add)setProfiles([...profiles,name])
  setProfile(name);setLoginName(name);setLogged(true);setUserDialog(false);setPopover(null);setPage('Home');setTab('Overview')
 }
 const createProfile=(name:string)=>{
  if(!validProfileName(name)||profiles.some(p=>sameProfile(p,name))||!canNavigate())return
  selectProfile(name,true)
 }
 const renameProfile=(name:string):string=>{
  if(!validProfileName(name))return 'Use 3–16 letters, numbers or underscores.'
  if(profiles.some(p=>!sameProfile(p,profile)&&sameProfile(p,name)))return 'A local user with this name already exists.'
  setProfiles(profiles.map(p=>sameProfile(p,profile)?name:p));setProfile(name);setLoginName(name)
  return ''
 }
 const [notice,setNotice]=useState(''),[busy,setBusy]=useState(''),[progress,setProgress]=useState<{id:string;message:string;percent:number|null}|null>(null)
 const [stats,setStats]=useState<Stats|null>(null),[consoleText,setConsoleText]=useState(''),[showCreate,setShowCreate]=useState(false),[ramOpen,setRamOpen]=useState(false),[maximized,setMaximized]=useState(false)
 const [appVersion,setAppVersion]=useState('0.1.1'),[update,setUpdate]=useState<UpdateState>({status:'checking',currentVersion:'0.1.1'})
 const [betaUpdates,setBetaUpdates]=useState(()=>localStorage.getItem('yeek-beta-updates')==='true')
 const [reduceMotion,setReduceMotion]=useState(()=>localStorage.getItem('yeek-reduce-motion')==='true')
 useEffect(()=>{document.documentElement.dataset.motion=reduceMotion?'reduced':'system';localStorage.setItem('yeek-reduce-motion',String(reduceMotion))},[reduceMotion])
 useEffect(()=>{const visibility=()=>{document.documentElement.dataset.visibility=document.hidden?'hidden':'visible'};visibility();document.addEventListener('visibilitychange',visibility);return()=>document.removeEventListener('visibilitychange',visibility)},[])
 const notifiedUpdate=useRef('')
 const scrollArea=useRef<HTMLDivElement>(null)
 const selectedRef=useRef(selectedId)
 selectedRef.current=selectedId
 const [search,setSearch]=useState(''),[queryOpen,setQueryOpen]=useState(false),[searchIndex,setSearchIndex]=useState(0)
 const server=servers.find(s=>s.id===selectedId)||servers[0]
 useEffect(()=>{if(scrollArea.current)scrollArea.current.scrollTop=0},[page,tab,selectedId])
 const [activity,setActivity]=useState<{id:number;message:string;time:number;read:boolean}[]>([])
 const [popover,setPopover]=useState<'notifications'|'profile'|null>(null)
 const noticeTimer=useRef<number>(0), activityId=useRef(0)
 const knownStatuses=useRef<Map<string,string>|null>(null)
 const record=(message:string)=>{const item={id:++activityId.current,message,time:Date.now(),read:false};setActivity(v=>[item,...v].slice(0,30))}
 const notify=(message:string)=>{setNotice(message);record(message);window.clearTimeout(noticeTimer.current);noticeTimer.current=window.setTimeout(()=>setNotice(''),3500)}
 const checkForUpdates=async()=>{
  try{const next=await window.yeekAPI.checkForUpdate();if(next)setUpdate(next as UpdateState)}
  catch(e){setUpdate({status:'error',currentVersion:appVersion,error:e instanceof Error?e.message:String(e)})}
 }
 const updateBetaPreference=(enabled:boolean)=>{
  localStorage.setItem('yeek-beta-updates',String(enabled));setBetaUpdates(enabled)
  setUpdate(current=>({status:'checking',currentVersion:current.currentVersion}))
  void window.yeekAPI.setBetaUpdates(enabled).then(checkForUpdates).catch((e:any)=>setUpdate({status:'error',currentVersion:appVersion,error:e instanceof Error?e.message:String(e)}))
 }
 useEffect(()=>()=>window.clearTimeout(noticeTimer.current),[])
 useEffect(()=>{const close=(e:KeyboardEvent)=>{if(e.key==='Escape')setPopover(null)};window.addEventListener('keydown',close);return()=>window.removeEventListener('keydown',close)},[])
 const act=async<T,>(label:string,fn:()=>Promise<T>):Promise<T|undefined>=>{setProgress(null);setBusy(label);try{return await fn()}catch(e){notify(e instanceof Error?e.message:String(e));return undefined}finally{setBusy('')}}
 const toggleFavorite=(target:YeekServer)=>void act(target.favorite?'Removing favorite':'Adding favorite',async()=>{await window.yeekAPI.updateServer(target.id,{favorite:!target.favorite});notify(target.favorite?'Removed from Favorites':'Added to Favorites')})
 const deleteServer=(id:string)=>void act('Deleting server',async()=>{await window.yeekAPI.deleteServer(id);setServers(v=>v.filter(s=>s.id!==id));setSelectedId(v=>v===id?'':v);notify('Server and its local files were deleted')})
 useEffect(()=>{void window.yeekAPI.listServers().then((list:YeekServer[])=>{knownStatuses.current=new Map(list.map(s=>[s.id,s.status]));setServers(list);if(list[0])setSelectedId(list[0].id);setServersLoaded(true)}).catch((e:any)=>{notify(String(e));setServersLoaded(true)});return window.yeekAPI.onEvent((raw:any)=>{const e=raw as Event
   if(e.type==='servers'&&e.servers){if(knownStatuses.current)for(const s of e.servers){const previous=knownStatuses.current.get(s.id);if(previous&&previous!==s.status)record(s.name+' is now '+s.status.toLowerCase())}knownStatuses.current=new Map(e.servers.map(s=>[s.id,s.status]));setServers(e.servers);setServersLoaded(true);if(!selectedRef.current&&e.servers[0])setSelectedId(e.servers[0].id)}
   if(e.type==='console'&&e.serverId===selectedRef.current)setConsoleText(v=>(v+String(e.text||'')).slice(-60000))
   if(e.type==='progress'&&e.serverId)setProgress({id:e.serverId,message:e.message||'',percent:e.percent??null})
   if(e.type==='stats'&&e.stats?.serverId===selectedRef.current)setStats(e.stats)
   if(e.type==='update'&&e.update){const next=e.update as UpdateState;setUpdate(next);if(next.status==='available'&&next.version&&notifiedUpdate.current!==next.version){notifiedUpdate.current=next.version;notify('Yeek '+next.version+' is available to install')}}
   if(e.type==='error')notify(e.message||'Something went wrong')
 })},[])
 useEffect(()=>{let live=true;void window.yeekAPI.appVersion().then((v:string)=>{if(live)setAppVersion(v)});void window.yeekAPI.updateState().then((v:UpdateState)=>{if(live)setUpdate(v)});void window.yeekAPI.setBetaUpdates(betaUpdates).then(checkForUpdates).catch((e:any)=>{if(live)setUpdate({status:'error',currentVersion:appVersion,error:e instanceof Error?e.message:String(e)})});return()=>{live=false}},[])
 useEffect(()=>{if(server){let live=true;const id=server.id;void window.yeekAPI.startStats(id);setConsoleText('');setStats(null)
  void window.yeekAPI.readConsole(id).then((history:string)=>{if(live&&selectedRef.current===id)setConsoleText(current=>(history+current).slice(-60000))}).catch(()=>{})
  return()=>{live=false}
 }},[selectedId])
 const canNavigate=()=>window.dispatchEvent(new Event('yeek:before-navigate',{cancelable:true}))
 const selectServer=(id:string)=>{if(id===selectedId)return true;if(!canNavigate())return false;setSelectedId(id);setTab('Overview');return true}
 const changeTab=(next:Tab)=>{if(next===tab||canNavigate())setTab(next)}
 const go=(p:Page)=>{if(p!==page&&!canNavigate())return;setPage(p);setSearch('');setQueryOpen(false);setPopover(null);if(p==='Instances'){const running=servers.find(s=>s.status==='Online');if(running)setSelectedId(running.id)}}
 const installUpdate=()=>void act('Installing update',()=>window.yeekAPI.installUpdate())
 const searchItems=useMemo(()=>{
  const q=search.trim().toLowerCase()
  return [
   ...nav.filter(n=>!q||n.label.toLowerCase().includes(q)||n.name.toLowerCase().includes(q)).map(n=>({key:n.name,label:n.label,detail:'Workspace page',icon:n.icon,run:()=>go(n.name)})),
   ...servers.filter(s=>q&&s.name.toLowerCase().includes(q)).map(s=>({key:s.id,label:s.name,detail:s.software+' · '+s.minecraftVersion,icon:Server,run:()=>{if(selectServer(s.id))go('Servers')}}))
  ].slice(0,10)
 },[search,servers])
 useEffect(()=>{const key=(e:KeyboardEvent)=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'){e.preventDefault();document.getElementById('global-search')?.focus();setQueryOpen(true)}if(e.key==='Escape')setQueryOpen(false)};window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[])
 if(!logged)return <Login username={loginName} setUsername={setLoginName} onLogin={()=>{const name=loginName.trim();if(!validProfileName(name))return;const existing=profiles.find(p=>sameProfile(p,name));if(existing)selectProfile(existing);else createProfile(name)}}/>
 return <div className="app-shell workspace-design" data-page={page}>
  <aside className="sidebar">
   <div className="brand"><img className="brand-mascot" src={yeekLogo} alt="Yeek mascot"/><div className="brand-lockup"><div className="brand-name">Yeek</div><small>Server studio</small></div></div>
   <nav className="navigation" aria-label="Workspace navigation">{['Workspace','Application'].map(group=><div className="nav-group" key={group}>
    <div className="nav-caption">{group==='Application'?'Settings':group}</div>{nav.filter(n=>n.group===group).map(({name,label,icon:Icon})=><button key={name} aria-label={name} title={label} className={'nav-item '+(page===name?'active':'')} onClick={()=>go(name)}><span className="nav-icon"><Icon size={20}/></span><span className="nav-label">{label}</span>{page===name&&<i className="nav-indicator"/>}</button>)}
   </div>)}</nav>
   <div className="sidebar-bottom"><div className="sidebar-status"><i className={!serversLoaded?'is-loading':''}/><span>{!serversLoaded?'Loading workspace':servers.some(s=>s.status==='Online')?'Server running':'Workspace ready'}</span></div>
    <div className="profile-menu-wrap" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node)&&popover==='profile')setPopover(null)}}>
     {popover==='profile'&&<div className="profile-popover studio-popover"><button onClick={()=>go('Settings')}><Settings size={16}/> Profile settings</button><button onClick={()=>{setPopover(null);setUserDialog(true)}}><UserRound size={16}/> Switch local users</button></div>}
     <button className="profile-chip" aria-label="Profile menu" title="Profile menu" aria-expanded={popover==='profile'} onClick={()=>setPopover(popover==='profile'?null:'profile')}><span className="profile-avatar">{profile.slice(0,1).toUpperCase()}</span><span><b>{profile}</b><small>Local profile</small></span><ChevronDown size={16}/></button>
    </div>
   </div>
   <div className="sidebar-footer"><span>v{appVersion}</span><span>Yeek Studio</span></div>
  </aside>
  <main className="main-area">
   <header className="topbar">
    <div className="topbar-location"><span>Studio</span><ChevronRight size={15}/><b>{page==='Backup & Restore'?'Backups':page}</b></div>
    <div className="search-wrap" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setQueryOpen(false)}}>
     <Search size={19}/><input id="global-search" value={search} onChange={e=>{setSearch(e.target.value);setSearchIndex(0);setQueryOpen(true)}} onFocus={()=>setQueryOpen(true)} placeholder="Search workspace…" aria-label="Search workspace"
      onKeyDown={e=>{if(e.key==='ArrowDown'){e.preventDefault();setSearchIndex(i=>Math.min(i+1,searchItems.length-1))}else if(e.key==='ArrowUp'){e.preventDefault();setSearchIndex(i=>Math.max(0,i-1))}else if(e.key==='Enter'&&searchItems[searchIndex]){searchItems[searchIndex].run();setQueryOpen(false);document.getElementById('global-search')?.blur()}}}/>
     <kbd>Ctrl K</kbd>{queryOpen&&<div className="search-popover"><div className="search-popover-label">Workspace results</div>
      {searchItems.map((item,i)=><button key={item.key} className={i===searchIndex?'selected':''} onMouseDown={e=>e.preventDefault()} onClick={()=>{item.run();document.getElementById('global-search')?.blur()}}><item.icon size={17}/><span><b>{item.label}</b><small>{item.detail}</small></span><ArrowRight size={14}/></button>)}
      {!searchItems.length&&<p>No matching pages or servers.</p>}</div>}
    </div>
    <div className="header-tools" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node)&&popover==='notifications')setPopover(null)}}>
     <button className="header-tool notification-button" aria-label="Notifications" aria-expanded={popover==='notifications'} onClick={()=>{setPopover(popover==='notifications'?null:'notifications');if(popover!=='notifications')setActivity(v=>v.map(a=>({...a,read:true})))}}><Bell size={19}/>{activity.some(a=>!a.read)&&<i>{activity.filter(a=>!a.read).length}</i>}</button>
     {popover==='notifications'&&<div className="studio-popover notification-popover"><div className="popover-heading"><b>Notifications</b><button onClick={()=>setActivity([])} disabled={!activity.length}>Clear</button></div>{activity.length?activity.map(a=><div className="notification-row" key={a.id}><Activity size={16}/><span>{a.message}<small>{new Date(a.time).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'})}</small></span></div>):<p>No notifications yet.</p>}</div>}
     <button className="header-tool" aria-label={theme==='dark'?'Switch to light mode':'Switch to dark mode'} title={theme==='dark'?'Switch to light mode':'Switch to dark mode'} onClick={()=>setTheme(theme==='dark'?'light':'dark')}>{theme==='dark'?<Sun size={19}/>:<Moon size={19}/>}</button>
     <div className="window-controls"><button aria-label="Minimize" onClick={()=>window.yeekAPI.window.minimize()}><Minus size={18}/></button><button aria-label="Maximize" onClick={()=>{window.yeekAPI.window.toggleMaximize();setMaximized(!maximized)}}><Square size={15}/></button><button aria-label="Close" onClick={()=>window.yeekAPI.window.close()}><X size={19}/></button></div>
    </div>
   </header>
   <div className="page-scroll" ref={scrollArea}>
    {!serversLoaded?<WorkspaceLoading/>:<>
    {page==='Home'&&<HomePage profile={profile} servers={servers} select={id=>{setSelectedId(id);setTab('Overview');go('Servers')}} create={()=>setShowCreate(true)} go={go} update={update} betaUpdates={betaUpdates} onCheckUpdate={()=>void checkForUpdates()} onDownloadUpdate={()=>void window.yeekAPI.downloadUpdate()} onInstallUpdate={installUpdate}/>}
    {page==='Instances'&&<InstancesPage server={servers.find(s=>s.status==='Online')} stats={stats} open={id=>{setSelectedId(id);setTab('Overview');go('Servers')}} library={()=>go('Servers')}/>}
    {page==='Servers'&&<ServersPage servers={servers} activeId={servers.find(s=>s.status==='Online')?.id} server={server} onSelect={selectServer} onToggleFavorite={toggleFavorite} onDelete={deleteServer} create={()=>setShowCreate(true)} tab={tab} setTab={changeTab} act={act} notify={notify} progress={progress} stats={stats} consoleText={consoleText} setConsoleText={setConsoleText} openRam={()=>setRamOpen(true)} setPage={go}/>}
    {page==='Modrinth'&&<><ServerContext servers={servers} selected={server?.id} onSelect={selectServer} onBack={()=>go('Servers')}/><ModrinthStudio server={server} notify={notify} act={act}/></>}
    {page==='Backup & Restore'&&<><ServerContext servers={servers} selected={server?.id} onSelect={selectServer} onBack={()=>go('Servers')}/><BackupsPage server={server} act={act} notify={notify}/></>}
    {page==='Settings'&&<SettingsPage key={profile} profile={profile} setProfile={renameProfile} theme={theme} setTheme={setTheme} reduceMotion={reduceMotion} setReduceMotion={setReduceMotion} betaUpdates={betaUpdates} onBetaUpdatesChange={updateBetaPreference} update={update} onCheckUpdate={()=>void checkForUpdates()} onDownloadUpdate={()=>void window.yeekAPI.downloadUpdate()} onInstallUpdate={installUpdate}/>}
    {page==='About'&&<AboutPage version={appVersion}/>}
    </>}
   </div>
  </main>
  {showCreate&&<CreateServerDialog close={()=>setShowCreate(false)} act={act} onCreated={s=>{setServers(v=>[s,...v.filter(x=>x.id!==s.id)]);setSelectedId(s.id);setShowCreate(false);setPage('Servers');setTab('Overview');notify('Server created and installed')}}/>}
  {userDialog&&<LocalUserDialog profiles={profiles} active={profile} close={()=>setUserDialog(false)} select={selectProfile} create={createProfile}/>}
  {ramOpen&&server&&<RamDialog server={server} close={()=>setRamOpen(false)} act={act} onSave={patch=>{setServers(v=>v.map(s=>s.id===server.id?{...s,...patch}:s));setRamOpen(false)}}/>}
{busy&&<div className="busy-overlay"><div className="busy-card"><LoaderCircle className="spin"/><b>{busy}</b>{progress&&<><small>{progress.message}</small><div className="progress-track"><i className={progress.percent===null?'indeterminate-progress':undefined} style={{width:progress.percent===null?'25%':progress.percent+'%'}}/></div>{progress.percent!==null&&<small>{progress.percent}%</small>}</>}</div></div>}
  {notice&&!busy&&<div className="toast"><Check size={17}/>{notice}</div>}
 </div>
}
function WorkspaceLoading(){return <div className="workspace-loading" role="status" aria-live="polite" aria-busy="true"><div className="workspace-loading-card"><span className="workspace-loading-mascot"><img src={yeekLogo} alt=""/><i/></span><div className="workspace-loading-copy"><span className="section-kicker">LOCAL WORKSPACE</span><h1>Opening your studio</h1><p>Checking your servers and preparing your workspace.</p><div className="loading-signal" aria-hidden="true"><i/><i/><i/></div></div></div></div>}
function ServerContext({servers,selected,onSelect,onBack}:{servers:YeekServer[];selected?:string;onSelect:(id:string)=>void;onBack:()=>void}){
 return <div className="server-context">
  <button className="text-button" onClick={onBack}><ChevronLeft size={16}/> Server library</button>
  <label><Server size={17}/><span>Active workspace</span><select value={selected||''} disabled={!servers.length} onChange={e=>onSelect(e.target.value)}>
   {!servers.length&&<option value="">No servers</option>}{servers.map(s=><option key={s.id} value={s.id}>{s.name} · {s.software}</option>)}
  </select></label>
 </div>
}
function Login({username,setUsername,onLogin}:{username:string;setUsername:(v:string)=>void;onLogin:()=>void}){
 const valid=/^[A-Za-z0-9_]{3,16}$/.test(username)
 return <main className="login-screen workspace-login"><div className="login-scene" aria-hidden="true"><WorldScene/></div><div className="login-window-controls"><button aria-label="Minimize" onClick={()=>window.yeekAPI.window.minimize()}><Minus/></button><button aria-label="Maximize" onClick={()=>window.yeekAPI.window.toggleMaximize()}><Square/></button><button aria-label="Close" onClick={()=>window.yeekAPI.window.close()}><X/></button></div>
  <div className="login-brand"><img src={yeekLogo} alt=""/><div><h1>Yeek</h1><p>Local server workspace</p></div></div>
  <form className="login-form" onSubmit={e=>{e.preventDefault();if(valid)onLogin()}}>
   <div className="section-kicker">LOCAL PROFILE</div><h2>Enter your workspace</h2><p>Your display name stays on this device.</p>
   <label htmlFor="username">Display name</label><div className="login-input-wrap"><UserRound/><input id="username" value={username} onChange={e=>setUsername(e.target.value)} placeholder="Your name" maxLength={16} autoFocus/></div>
   <small>{username&&!valid?'Use 3–16 letters, numbers or underscores.':'3–16 letters, numbers or underscores'}</small>
   <button className="login-submit" disabled={!valid}>Continue <ArrowRight size={18}/></button>
  </form>
 </main>
}
function PageHero({title,subtitle,icon}:{title:string;subtitle:ReactNode;icon?:ReactNode}){
 const Icon=title==='Servers'?Server:title==='Settings'?Settings:title.includes('Backup')?History:title==='Modrinth'?Compass:Info
 return <header className="workspace-heading"><div className="heading-icon">{icon||<Icon size={24}/>}</div><div><div className="section-kicker">LOCAL WORKSPACE</div><h1>{title}</h1><p>{subtitle}</p></div></header>
}
function HomePage({profile,servers,select,create,go,update,betaUpdates,onCheckUpdate,onDownloadUpdate,onInstallUpdate}:{profile:string;servers:YeekServer[];select:(id:string)=>void;create:()=>void;go:(p:Page)=>void;update:UpdateState;betaUpdates:boolean;onCheckUpdate:()=>void;onDownloadUpdate:()=>void;onInstallUpdate:()=>void}){
 const running=servers.find(s=>s.status==='Online')
 const scene=useRef<HTMLDivElement>(null), frame=useRef(0)
 useEffect(()=>()=>cancelAnimationFrame(frame.current),[])
 const moveScene=(e:PointerEvent<HTMLElement>)=>{if(!scene.current||document.documentElement.dataset.motion==='reduced'||matchMedia('(prefers-reduced-motion: reduce)').matches)return;const rect=e.currentTarget.getBoundingClientRect(),x=(e.clientX-rect.left)/rect.width-.5,y=(e.clientY-rect.top)/rect.height-.5;cancelAnimationFrame(frame.current);frame.current=requestAnimationFrame(()=>{scene.current?.style.setProperty('--scene-x',x*5+'px');scene.current?.style.setProperty('--scene-y',y*3+'px')})}
 const resetScene=()=>{cancelAnimationFrame(frame.current);scene.current?.style.setProperty('--scene-x','0px');scene.current?.style.setProperty('--scene-y','0px')}
 const greet=()=>{const art=scene.current;if(!art||document.documentElement.dataset.motion==='reduced'||matchMedia('(prefers-reduced-motion: reduce)').matches)return;art.getAnimations().forEach(a=>{if(a.id==='greeting')a.cancel()});const animation=art.animate([{translate:'0 0'},{translate:'0 -3px'},{translate:'0 0'}],{duration:380,easing:'cubic-bezier(.2,.8,.3,1)'});animation.id='greeting'}
 const actions=[{title:'Create server',description:'Set up a new world',kind:'create',color:'blue',run:create},{title:'Server library',description:'Manage local worlds',kind:'library',color:'violet',run:()=>go('Servers')},{title:'Discover content',description:'Find compatible mods',kind:'discover',color:'orange',run:()=>go('Modrinth')},{title:'Backups',description:'Protect your worlds',kind:'backups',color:'green',run:()=>go('Backup & Restore')}] as const
 return <div className="content home-content dashboard-workspace">
  <section className="dashboard-hero" onPointerMove={moveScene} onPointerLeave={resetScene}>
   <div className="welcome-art" ref={scene} aria-hidden="true"/>
   <button className="mascot-hit" aria-label="Interact with Yeek mascot" title="Say hello to Yeek" onClick={greet}/>
   <div className="dashboard-intro"><div className="section-kicker"><span className="live-indicator"/> LOCAL WORKSPACE</div>
    <h1>Welcome back, <span>{profile}.</span></h1><p>Your Minecraft servers, tools and world data in one workspace.</p>
    <div className="hero-buttons"><button className="button primary" onClick={create}><Plus size={18}/> Create server</button><button className="button secondary" onClick={()=>go('Servers')}><Server size={17}/> Server library</button></div>
   </div>
  </section>
  <div className="dashboard-section-heading"><div><div className="section-kicker">WORKSPACE ACTIVITY</div><h2>Server overview</h2></div><button className="text-button" onClick={()=>go('Servers')}>View library <ArrowRight size={16}/></button></div>
  <div className="dashboard-stats">
   <div><span className="semantic-icon blue"><StudioIcon kind="servers"/></span><small>Local servers</small><b>{servers.length}</b></div>
   <div><span className="semantic-icon green"><StudioIcon kind="running"/></span><small>Running now</small><b>{running?1:0}</b></div>
   <div><span className="semantic-icon violet"><StudioIcon kind="installed"/></span><small>Installed</small><b>{servers.filter(s=>s.installed).length}</b></div>
  </div>
  <section className="panel dashboard-library"><div className="panel-heading"><h2><Server/>Recent servers</h2><button className="text-button" onClick={()=>go('Servers')}>View all <ArrowRight size={15}/></button></div>
   {servers.length?<div className="dashboard-server-list">{servers.slice(0,4).map(s=><button key={s.id} onClick={()=>select(s.id)}><span className={'semantic-icon software-thumbnail '+(s.status==='Online'?'green':'blue')}><SoftwareGlyph software={s.software}/></span><span><b>{s.name}</b><small>{s.software} · Minecraft {s.minecraftVersion}</small></span><em className={'status-pill '+s.status.toLowerCase()}>{displayStatus(s)}</em><ChevronRight size={17}/></button>)}</div>:<div className="dashboard-empty"><span className="semantic-icon blue"><Server/></span><div><b>Your server library is empty</b><p>Create a server to start managing a world here.</p></div><button className="button secondary" onClick={create}><Plus size={16}/> Create</button></div>}
  </section>
  <div className="dashboard-section-heading"><div><div className="section-kicker">TOOLS</div><h2>Quick actions</h2></div></div>
  <div className="dashboard-actions">{actions.map(({title,description,kind,color,run})=><button key={title} onClick={run}><span className={'semantic-icon '+color}><StudioIcon kind={kind}/></span><b>{title}</b><small>{description}</small><ArrowRight className="action-arrow" size={16}/></button>)}</div>
  <section className="panel dashboard-update"><div className="panel-heading"><h2><Bell/>Yeek updates</h2></div><UpdateCard update={update} betaUpdates={betaUpdates} onCheck={onCheckUpdate} onDownload={onDownloadUpdate} onInstall={onInstallUpdate}/></section>
 </div>
}
function InstancesPage({server,stats,open,library}:{server?:YeekServer;stats:Stats|null;open:(id:string)=>void;library:()=>void}){
 return <div className="content instance-page"><PageHero title="Instances" subtitle="Monitor the server currently running on this device." icon={<Radio/>}/>
  {server?<section className="panel instance-panel"><div className="instance-heading"><span className="semantic-icon green"><Radio/></span><div><div className="section-kicker">ACTIVE INSTANCE</div><h2>{server.name}</h2><small>{server.software} · Minecraft {server.minecraftVersion}</small></div><span className="status-pill online">Online</span></div>
   <div className="server-metrics"><Metric title="CPU usage" value={stats?.serverId===server.id&&stats.cpu!=null?stats.cpu+'%':'—'} icon={<Cpu/>}/><Metric title="Memory" value={stats?.serverId===server.id&&stats.memoryBytes?fmtBytes(stats.memoryBytes):'—'} icon={<MemoryStick/>}/><Metric title="Uptime" value={stats?.serverId===server.id?fmtUptime(stats.uptimeSeconds):'—'} icon={<Clock3/>}/></div>
   <button className="button primary" onClick={()=>open(server.id)}>Open server workspace <ArrowRight size={16}/></button></section>:
   <section className="panel instance-panel"><div className="empty-inline"><Radio size={30}/><b>No instance running</b><small>Open a server in the library to start it. Yeek runs one server at a time.</small><button className="button secondary" onClick={library}>Server library <ArrowRight size={16}/></button></div></section>}
 </div>
}
function ServersPage({servers,server,activeId,onSelect,onToggleFavorite,onDelete,create,tab,setTab,act,notify,progress,stats,consoleText,setConsoleText,openRam,setPage}:{servers:YeekServer[];server?:YeekServer;activeId?:string;onSelect:(id:string)=>void;onToggleFavorite:(server:YeekServer)=>void;onDelete:(id:string)=>void;create:()=>void;tab:Tab;setTab:(t:Tab)=>void;act:<T,>(label:string,fn:()=>Promise<T>)=>Promise<T|undefined>;notify:(s:string)=>void;progress:any;stats:Stats|null;consoleText:string;setConsoleText:(s:string)=>void;openRam:()=>void;setPage:(p:Page)=>void}){
 const [filter,setFilter]=useState<'All'|'Online'|'Offline'>('All')
 const visible=servers.filter(s=>filter==='All'||s.status===filter)
 useEffect(()=>{if(visible.length&&!visible.some(s=>s.id===server?.id))onSelect(visible[0].id)},[filter,servers,server?.id])
 return <div className="content"><PageHero title="Servers" subtitle={<>Host, manage and monitor your <em className="lime-text">Minecraft</em> servers.</>}/><div className="server-manager-toolbar"><button className="button primary" onClick={create}><Plus size={17}/>Add Server</button>{(['All','Online','Offline'] as const).map(f=><button key={f} className={'pill '+(filter===f?'chosen':'')} aria-pressed={filter===f} onClick={()=>setFilter(f)}>{f==='All'?<Grid2X2 size={16}/>:<i className={f==='Online'?'green-dot':'grey-dot'}/>} {f} ({servers.filter(s=>f==='All'||s.status===f).length})</button>)}</div>
  {!visible.length?<section className="panel empty-state"><Server size={48}/><h2>{servers.length?'No matching servers':'No servers yet'}</h2><p>{servers.length?'Choose another filter to see your servers.':'Create a server to install and manage it on this PC.'}</p><button className="button primary" onClick={servers.length?()=>setFilter('All'):create}>{servers.length?'Show all':'Create Server'}</button></section>:<div className="server-layout"><div className="server-library-caption"><span className="section-kicker">LOCAL LIBRARY</span><span>{visible.length} {visible.length===1?'server':'servers'}</span></div><div className="server-list-column">{visible.map(s=><div key={s.id} className={'server-card '+(server?.id===s.id?'chosen-card':'')}><button type="button" className="server-card-main" aria-label={'Open '+s.name} onClick={()=>onSelect(s.id)}><div className="server-thumb large-thumb"><SoftwareGlyph software={s.software}/></div><div className="server-card-copy"><b>{s.name}</b><small>{s.software} · Minecraft {s.minecraftVersion}</small></div><span className={'status-pill '+(s.status==='Online'?'online':'offline')}>{displayStatus(s)}</span><ArrowRight/></button><button type="button" className={'server-favorite '+(s.favorite?'is-favorite':'')} aria-label={s.favorite?'Remove '+s.name+' from Favorites':'Add '+s.name+' to Favorites'} aria-pressed={Boolean(s.favorite)} title={s.favorite?'Remove from Favorites':'Add to Favorites'} onClick={()=>onToggleFavorite(s)}><Star size={18} fill={s.favorite?'currentColor':'none'}/></button></div>)}<button className="server-create-tile" onClick={create}><span><Plus size={21}/></span><b>New server</b><small>Open server studio</small></button></div>
   {server&&visible.some(s=>s.id===server.id)&&<ServerDetails server={server} anotherRunning={Boolean(activeId&&activeId!==server.id)} tab={tab} setTab={setTab} act={act} notify={notify} progress={progress} stats={stats} consoleText={consoleText} setConsoleText={setConsoleText} openRam={openRam} setPage={setPage} onToggleFavorite={onToggleFavorite} onDelete={onDelete}/>}</div>}
 </div>
}
function ServerDetails({server:s,anotherRunning,tab,setTab,act,notify,progress,stats,consoleText,setConsoleText,openRam,setPage,onToggleFavorite,onDelete}:{server:YeekServer;anotherRunning:boolean;tab:Tab;setTab:(t:Tab)=>void;act:any;notify:(s:string)=>void;progress:any;stats:Stats|null;consoleText:string;setConsoleText:(s:string)=>void;openRam:()=>void;setPage:(p:Page)=>void;onToggleFavorite:(server:YeekServer)=>void;onDelete:(id:string)=>void}){
 const [command,setCommand]=useState('')
 const [lifecycle,setLifecycle]=useState('')
 const tabs:Tab[]=['Overview','Console','Plugins & Mods','Properties','Files','Backups']
 const run=(label:string,fn:()=>Promise<any>)=>{
  if(['Starting server','Stopping server','Restarting server','Killing server'].includes(label)){
   setLifecycle(label);void fn().catch((e:unknown)=>notify(String(e))).finally(()=>setLifecycle(''));return
  }
  void act(label,async()=>{await fn()})
 }
 const send=()=>{const v=command;setCommand('');run('Sending command',()=>window.yeekAPI.sendCommand(s.id,v))}
 const memory=stats?.memoryBytes?fmtBytes(stats.memoryBytes):'—'
 return <section className="panel server-detail-full"><div className="server-detail-head"><div className="detail-thumb"><SoftwareGlyph software={s.software}/></div><div className="detail-title"><div className="section-kicker">SERVER WORKSPACE</div><h2>{s.name}</h2><span className={s.status==='Online'?'ready':'muted'}><i/>{s.status==='Online'&&!s.ready?'Starting':s.status}</span><small>{s.software} · Minecraft {s.minecraftVersion} · {s.installedVersion||(s.installed?'Installed':'Not installed')}</small><small className="server-location">{s.directory}</small></div><div className="server-header-actions"><button type="button" className={'mini-icon server-favorite '+(s.favorite?'is-favorite':'')} aria-label={s.favorite?'Remove from Favorites':'Add to Favorites'} aria-pressed={Boolean(s.favorite)} title={s.favorite?'Remove from Favorites':'Add to Favorites'} onClick={()=>onToggleFavorite(s)}><Star size={19} fill={s.favorite?'currentColor':'none'}/></button><button type="button" className="mini-icon danger-text" aria-label="Delete server" title={s.favorite?'Remove this server from Favorites before deleting it':s.status==='Online'?'Stop this server before deleting it':'Delete server and its local files'} disabled={s.favorite||s.status==='Online'} onClick={()=>{if(confirm('Delete '+s.name+' and all of its server files and backups? This cannot be undone.'))onDelete(s.id)}}><Trash2 size={18}/></button><button type="button" className="mini-icon" title="Configure RAM" aria-label="Configure RAM" onClick={openRam}><Settings size={21}/></button></div></div>{(s.favorite||s.status==='Online')&&<small className="server-delete-hint">{s.favorite?'Remove this server from Favorites before deleting it.':'Stop this server before deleting it.'}</small>}
<div className="server-control-row"><button className="button primary" disabled={Boolean(lifecycle)||anotherRunning||s.status==='Online'||!s.installed||!s.eulaAccepted} title={anotherRunning?'Stop the current server first':undefined} onClick={()=>run('Starting server',()=>window.yeekAPI.startServer(s.id))}><Play size={15} fill="currentColor"/>Start</button><button className="button secondary" disabled={Boolean(lifecycle)||s.status!=='Online'} onClick={()=>run('Restarting server',()=>window.yeekAPI.restartServer(s.id))}><RefreshCw size={15}/>Restart</button><button className="button secondary" disabled={Boolean(lifecycle)||s.status!=='Online'} onClick={()=>run('Stopping server',()=>window.yeekAPI.stopServer(s.id))}><CircleStop size={15}/>Stop</button><button className="button danger" disabled={s.status!=='Online'} onClick={()=>{if(confirm('Force kill '+s.name+'? Unsaved world changes may be lost.'))run('Killing server',()=>window.yeekAPI.killServer(s.id))}}><Skull size={15}/>Kill</button></div>
  {lifecycle&&<div className="notice-row" role="status"><LoaderCircle className="spin" size={17}/>{lifecycle}…</div>}
  {anotherRunning&&<div className="notice-row"><Activity size={17}/>Another server is running. Stop it before starting this one.</div>}
  {!s.eulaAccepted&&<div className="notice-row"><Shield size={18}/>Minecraft EULA acceptance is required before this server can start. <button onClick={()=>{if(confirm('Have you read and accepted the Minecraft EULA at https://www.minecraft.net/eula?'))run('Accepting EULA',()=>window.yeekAPI.acceptEula(s.id,true))}}>Accept EULA</button></div>}
  {!s.installed&&<div className="notice-row"><LoaderCircle size={18}/>Server software is not installed. <button onClick={()=>run('Installing server software',()=>window.yeekAPI.installServer(s.id))}>Install now</button></div>}
  <div className="server-metrics"><Metric title="CPU usage" value={stats?.cpu===null||stats?.cpu===undefined?'—':stats.cpu+'%'} icon={<Cpu/>}/><Metric title="RAM usage" value={memory+' / '+s.maxMemory+' GB'} icon={<MemoryStick/>} action={openRam}/><Metric title="Uptime" value={stats?.uptimeSeconds?fmtUptime(stats.uptimeSeconds):'—'} icon={<Clock3/>}/></div>
  <div className="server-tabbar">{tabs.map(t=><button className={tab===t?'active':''} key={t} onClick={()=>{setTab(t);if(t==='Backups')setPage('Backup & Restore')}}>{t==='Plugins & Mods'?(s.software==='Paper'?'Plugins':s.software==='Fabric'||s.software==='Forge'||s.software==='NeoForge'?'Mods':'Plugins & Mods'):t}</button>)}</div>
  {tab==='Overview'&&<ServerOverview server={s} text={consoleText} openTab={setTab}/>}
  {tab==='Console'&&<ConsolePanel key={s.id} server={s} text={consoleText} setText={setConsoleText} command={command} setCommand={setCommand} send={send}/>}
  {tab==='Plugins & Mods'&&<InstalledMods server={s} act={act} notify={notify} openModrinth={()=>setPage('Modrinth')}/>}
  {tab==='Properties'&&<PropertiesEditor server={s} notify={notify}/>}
  {tab==='Files'&&<FileManager key={s.id} server={s} notify={notify} act={act}/>}
  {tab==='Backups'&&<BackupsPage server={s} act={act} notify={notify}/>}
  {progress?.id===s.id&&<div className="operation-status"><span>{progress.message}</span>{progress.percent!==null&&<span>{progress.percent}%</span>}<div className="progress-track"><i className={progress.percent===null?'indeterminate-progress':undefined} style={{width:progress.percent===null?'25%':progress.percent+'%'}}/></div></div>}
 </section>
}
function ServerOverview({server,text,openTab}:{server:YeekServer;text:string;openTab:(tab:Tab)=>void}){
 const tools:{tab:Tab;title:string;detail:string;icon:typeof Server;color:string}[]=[
  {tab:'Console',title:'Console',detail:'View logs and send commands',icon:SquareTerminal,color:'green'},
  {tab:'Plugins & Mods',title:server.software==='Paper'?'Plugins':'Mods',detail:'Manage server content',icon:Package,color:'violet'},
  {tab:'Properties',title:'Properties',detail:'Configure gameplay',icon:SlidersHorizontal,color:'orange'},
  {tab:'Files',title:'Files',detail:'Browse world files',icon:Folder,color:'blue'}
 ]
 const lines=text.trim().split('\n').slice(-5).join('\n')
 return <div className="server-overview">
  <div className="overview-heading"><div><div className="section-kicker">SERVER CONTROL</div><h3>Workspace tools</h3></div></div>
  <div className="overview-tools">{tools.map(({tab,title,detail,icon:Icon,color})=><button key={tab} onClick={()=>openTab(tab)}><span className={'semantic-icon '+color}><Icon size={20}/></span><span><b>{title}</b><small>{detail}</small></span><ChevronRight size={16}/></button>)}</div>
  <section className="overview-activity"><div className="panel-heading"><h3><Activity size={18}/> Recent activity</h3><button className="text-button" onClick={()=>openTab('Console')}>Open console <ArrowRight size={15}/></button></div>
   {lines?<pre>{lines}</pre>:<div className="activity-empty"><Terminal size={20}/><span>{server.status==='Online'?'Waiting for console output.':'Start this server to see live activity.'}</span></div>}
  </section>
  <div className="server-location-detail"><HardDrive size={17}/><span><small>Storage location</small><code>{server.directory}</code></span></div>
 </div>
}
function Metric({title,value,icon,action}:{title:string;value:string;icon:ReactNode;action?:()=>void}){return <div className="metric-card">{icon}<div><small>{title}</small><b>{value}</b></div>{action&&<button className="mini-icon" aria-label={'Configure '+title} onClick={action}><Settings size={17}/></button>}</div>}
function ConsolePanel({server,text,setText,command,setCommand,send}:{server:YeekServer;text:string;setText:(s:string)=>void;command:string;setCommand:(s:string)=>void;send:()=>void}){
 const terminal=useRef<HTMLDivElement>(null),[query,setQuery]=useState(''),[paused,setPaused]=useState(false),[snapshot,setSnapshot]=useState(''),[copied,setCopied]=useState(false)
 const source=paused?snapshot:text,shown=query?source.split('\n').filter(line=>line.toLowerCase().includes(query.toLowerCase())).join('\n'):source
 useEffect(()=>{if(terminal.current&&!paused&&!query)terminal.current.scrollTop=terminal.current.scrollHeight},[shown,paused,query])
 const copy=async()=>{try{await navigator.clipboard.writeText(shown);setCopied(true);setTimeout(()=>setCopied(false),1800)}catch{setCopied(false)}}
 return <section className="panel terminal-panel"><div className="panel-heading"><h2><Terminal/>Console · {server.name}</h2><span className={'status-pill '+(server.status==='Online'?'online':'offline')}>{server.status==='Online'&&!server.ready?'Starting':server.status}</span></div>
  <div className="console-tools"><label className="console-search"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search console output"/></label>
   <button className="button secondary" aria-pressed={paused} onClick={()=>{if(!paused)setSnapshot(text);setPaused(!paused)}}>{paused?'Resume live':'Pause view'}</button>
   <button className="button secondary" onClick={()=>void copy()} disabled={!shown}>{copied?'Copied':'Copy view'}</button>
   <button className="button secondary" onClick={()=>{setText('');setSnapshot('')}}>Clear view</button></div>
  <div className="terminal-window" ref={terminal}><pre>{shown||(query?'No matching lines.':'Server console output will appear here after the server starts.')}</pre></div>
  <form className="console-input" onSubmit={e=>{e.preventDefault();send()}}><Terminal size={18}/><input aria-label="Server command" value={command} onChange={e=>setCommand(e.target.value)} placeholder="Enter server command..." disabled={server.status!=='Online'}/><button className="button primary" disabled={server.status!=='Online'||!command.trim()}><Play size={15} fill="currentColor"/>Send</button></form>
  <small className="hint">Recent output is stored locally. Pausing and clearing the view do not stop or delete server logs.</small></section>
}
function InstalledMods({server,act,notify,openModrinth}:{server:YeekServer;act:any;notify:(s:string)=>void;openModrinth:()=>void}){
 const folder=server.software==='Paper'?'plugins':'mods',[rows,setRows]=useState<FileRow[]>([])
 const refresh=()=>window.yeekAPI.listFiles(server.id,folder).then(setRows).catch(()=>setRows([]))
 useEffect(()=>{void refresh()},[server.id,folder])
 const upload=(files:FileList|null)=>{if(!files?.length)return;void act('Uploading files',async()=>{const n=await window.yeekAPI.uploadFiles(server.id,folder,Array.from(files));await refresh();notify('Uploaded '+n+' file(s)')})}
 const drop=(e:React.DragEvent)=>{e.preventDefault();void act('Uploading files',async()=>{await window.yeekAPI.uploadFiles(server.id,folder,Array.from(e.dataTransfer.files));await refresh();notify('Files uploaded')})}
 return <section className="panel"><div className="panel-heading"><h2><Package/>{folder==='plugins'?'Installed Plugins':'Installed Mods'}</h2><div className="inline-actions"><span className="pill"><i className="green-dot"/>{rows.filter(x=>x.type==='file'&&x.name.toLowerCase().endsWith('.jar')).length} JARs</span><button className="button secondary" onClick={openModrinth}><Compass size={16}/>Browse Modrinth</button></div></div>
  {rows.filter(x=>x.type==='file'&&x.name.toLowerCase().endsWith('.jar')).length?<div className="installed-grid">{rows.filter(x=>x.type==='file'&&x.name.toLowerCase().endsWith('.jar')).map(row=><div className="installed-card" key={row.path}><div className="mod-icon"><Package size={24}/></div><div><b>{row.name}</b><small>{fmtBytes(row.size)} · {server.minecraftVersion}</small></div><button className="button danger" onClick={()=>{if(confirm('Remove '+row.name+'?'))void act('Removing file',async()=>{await window.yeekAPI.removeModrinth(server.id,row.name);await refresh()})}}><Trash2 size={15}/>Remove</button></div>)}</div>:<div className="empty-inline"><Package size={28}/><b>No JAR files in {folder}</b><small>Install a compatible project from Modrinth or upload a JAR.</small></div>}
  <label className="upload-zone" onDragOver={e=>e.preventDefault()} onDrop={drop}><Upload size={25}/><b>Drop files here or choose from your computer</b><small>Uploads are copied into this server's {folder} folder.</small><input type="file" multiple onChange={e=>upload(e.target.files)}/></label>
 </section>
}
const popularProperties=[
 {key:'online-mode',label:'Online Mode',description:'Require valid Minecraft accounts.',kind:'boolean'},
 {key:'difficulty',label:'Difficulty',description:'The world difficulty.',kind:'select',options:['peaceful','easy','normal','hard']},
 {key:'view-distance',label:'View Distance',description:'How far players can see.',kind:'number'},
 {key:'simulation-distance',label:'Simulation Distance',description:'How far entities are simulated.',kind:'number'},
 {key:'max-players',label:'Max Players',description:'Maximum number of players.',kind:'number'},
 {key:'pvp',label:'PvP',description:'Allow player versus player combat.',kind:'boolean'},
 {key:'allow-flight',label:'Allow Flight',description:'Allow players to fly.',kind:'boolean'},
 {key:'spawn-protection',label:'Spawn Protection',description:'Protected blocks around spawn.',kind:'number'},
 {key:'motd',label:'Message of the Day',description:'Text shown in the server list.',kind:'text'},
] as const
function PropertiesEditor({server,notify}:{server:YeekServer;notify:(s:string)=>void}){
 const [values,setValues]=useState<Record<string,string>>({}),[all,setAll]=useState(false),[saved,setSaved]=useState(true),[search,setSearch]=useState('')
 const [saveError,setSaveError]=useState(false)
 const pending=useRef(new Map<string,{timer:number;value:string;serverId:string}>())
 const writes=useRef(0),live=useRef(true)
 const flush=(key:string)=>{
  const entry=pending.current.get(key);if(!entry)return
  window.clearTimeout(entry.timer);pending.current.delete(key);writes.current++
  let failed=false
  void window.yeekAPI.setProperty(entry.serverId,key,entry.value).catch((e:any)=>{failed=true;if(live.current)setSaveError(true);notify(String(e))}).finally(()=>{
   writes.current--;if(!failed&&live.current&&writes.current===0&&pending.current.size===0)setSaved(true)
  })
 }
 useEffect(()=>{live.current=true;return()=>{live.current=false;for(const key of [...pending.current.keys()])flush(key)}},[server.id])
 useEffect(()=>{let live=true;void window.yeekAPI.properties(server.id).then((v:any)=>{if(live){setValues(v);setSaved(true)}}).catch((e:any)=>notify(String(e)));return()=>{live=false}},[server.id])
 const change=(key:string,value:string)=>{setValues(v=>({...v,[key]:value}));setSaved(false);setSaveError(false);const old=pending.current.get(key);if(old)window.clearTimeout(old.timer);pending.current.set(key,{value,serverId:server.id,timer:window.setTimeout(()=>flush(key),350)})}
 const field=(item:typeof popularProperties[number])=>{const value=values[item.key]??'';if(item.kind==='boolean')return <button role="switch" aria-label={item.label} aria-checked={value==='true'} className={'switch '+(value==='true'?'on':'')} onClick={()=>change(item.key,value==='true'?'false':'true')}><i/></button>;if(item.kind==='select')return <select aria-label={item.label} className="dark-select" value={value||'normal'} onChange={e=>change(item.key,e.target.value)}>{item.options.map(x=><option key={x}>{x}</option>)}</select>;return <input aria-label={item.label} className="property-input" type={item.kind==='number'?'number':'text'} value={value} onChange={e=>change(item.key,e.target.value)}/>}
 return <section className="panel property-panel"><div className="panel-heading"><div><h2><SlidersHorizontal/>Server Properties</h2><small>Changes are written to server.properties automatically.</small></div><span className={saved?'saved-indicator':'unsaved-indicator'}><i/>{saveError?'Save failed':saved?'All changes saved':'Saving changes…'}</span></div><div className="property-grid">{popularProperties.map(item=><div className="property-card" key={item.key}><div><b>{item.label}</b><small>{item.description}</small></div>{field(item)}</div>)}</div><label className="property-search"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Search all properties"/><button className="button secondary" onClick={()=>setAll(!all)}>{all?'Hide':'Show'} all properties</button></label>{all&&<div className="all-properties">{Object.entries(values).filter(([key])=>key.toLowerCase().includes(search.toLowerCase())).sort(([a],[b])=>a.localeCompare(b)).map(([key,value])=><label key={key}><span>{key}</span><input value={value} onChange={e=>change(key,e.target.value)}/></label>)}</div>}<p className="hint">Minecraft reads most property changes after the next server restart.</p></section>
}
function FileManager({server,notify,act}:{server:YeekServer;notify:(s:string)=>void;act:any}){
 const [folder,setFolder]=useState(''),[rows,setRows]=useState<FileRow[]>([]),[filter,setFilter]=useState(''),[selected,setSelected]=useState<FileRow|null>(null),[preview,setPreview]=useState(''),[sort,setSort]=useState('name'),[editor,setEditor]=useState<{server:YeekServer;path:string;text:string}|null>(null)
 const request=useRef(0),mounted=useRef(false)
 const refresh=()=>{const token=++request.current;return window.yeekAPI.listFiles(server.id,folder).then((rows:FileRow[])=>{if(mounted.current&&token===request.current)setRows(rows)}).catch((e:any)=>{if(mounted.current&&token===request.current)notify(String(e))})}
 useEffect(()=>{mounted.current=true;return()=>{mounted.current=false;request.current++}},[])
 useEffect(()=>{setRows([]);setSelected(null);setPreview('');void refresh();return()=>{request.current++}},[server.id,folder])
 useEffect(()=>{let live=true;if(selected?.type==='file')void window.yeekAPI.readFile(server.id,selected.path).then((v:any)=>{if(live)setPreview(v.slice(0,1200))}).catch(()=>{if(live)setPreview('Preview unavailable for this file.')});else setPreview('');return()=>{live=false}},[selected?.path,server.id])
 const visible=[...rows].filter(x=>x.name.toLowerCase().includes(filter.toLowerCase())).sort((a,b)=>sort==='modified'?b.modifiedAt.localeCompare(a.modifiedAt):sort==='size'?b.size-a.size:a.name.localeCompare(b.name))
 const openEditor=async(row:FileRow)=>{try{const text=await window.yeekAPI.readFile(server.id,row.path);if(mounted.current)setEditor({server,path:row.path,text})}catch(e){notify(String(e))}}
 const upload=(files:FileList|null)=>{if(files?.length)void act('Uploading server files',async()=>{await window.yeekAPI.uploadFiles(server.id,folder,Array.from(files));await refresh();notify('Files uploaded')})}
 const crumbs=folder?folder.split('/'):[],parent=()=>setFolder(crumbs.slice(0,-1).join('/'))
 if(editor)return <EditorView key={editor.server.id+':'+editor.path} server={editor.server} file={editor.path} initial={editor.text} close={()=>setEditor(null)} notify={notify}/>
 return <section className="panel file-panel"><div className="panel-heading"><h2><Folder/>Server Files</h2><div className="inline-actions"><button className="button secondary" onClick={()=>void refresh()}><RefreshCw size={15}/>Refresh</button><button className="button secondary" onClick={()=>{const name=prompt('Folder name');if(name)void act('Creating folder',async()=>{await window.yeekAPI.createFolder(server.id,folder,name);await refresh()})}}><FolderPlus size={15}/>New Folder</button><label className="button primary"><Upload size={15}/>Upload<input type="file" multiple onChange={e=>upload(e.target.files)}/></label></div></div>
  <div className="file-toolbar"><div className="breadcrumbs"><button onClick={()=>setFolder('')}><HomeIcon size={15}/>Root</button>{crumbs.map((c,i)=><span key={i}><ChevronRight size={14}/><button onClick={()=>setFolder(crumbs.slice(0,i+1).join('/'))}>{c}</button></span>)}</div><div className="file-search"><Search size={15}/><input value={filter} onChange={e=>setFilter(e.target.value)} placeholder="Search this folder"/></div><select className="dark-select" value={sort} onChange={e=>setSort(e.target.value)}><option value="name">Name (A-Z)</option><option value="size">Largest first</option><option value="modified">Recently changed</option></select></div>
  <div className="file-table-wrap" onDragOver={e=>e.preventDefault()} onDrop={e=>{e.preventDefault();upload(e.dataTransfer.files)}}><table className="file-table"><thead><tr><th>Name</th><th>Type</th><th>Size</th><th>Modified</th><th>Actions</th></tr></thead><tbody>{visible.map(row=><tr key={row.path} className={selected?.path===row.path?'file-selected':''} onClick={()=>setSelected(row)} onDoubleClick={()=>row.type==='folder'?setFolder(row.path):undefined}><td><button className="file-name" onClick={e=>{e.stopPropagation();if(row.type==='folder'){setFolder(row.path);setSelected(null)}else setSelected(row)}}>{row.type==='folder'?<Folder size={18}/>:<FileText size={18}/>} {row.name}</button></td><td>{row.type==='folder'?'Folder':row.name.split('.').pop()?.toUpperCase()+' file'}</td><td>{row.type==='folder'?'—':fmtBytes(row.size)}</td><td>{new Date(row.modifiedAt).toLocaleString()}</td><td><button className="mini-icon" title="Rename" onClick={e=>{e.stopPropagation();const name=prompt('New name',row.name);if(name)void act('Renaming file',async()=>{await window.yeekAPI.renameFile(server.id,row.path,name);await refresh()})}}><Pencil size={15}/></button>{row.type==='file'&&<button className="mini-icon" title="Download" onClick={e=>{e.stopPropagation();void act('Saving file',()=>window.yeekAPI.downloadFile(server.id,row.path))}}><Download size={15}/></button>}<button className="mini-icon danger-text" title="Delete" onClick={e=>{e.stopPropagation();if(confirm('Delete '+row.name+'?'))void act('Deleting file',async()=>{await window.yeekAPI.deleteFile(server.id,row.path);setSelected(null);await refresh()})}}><Trash2 size={15}/></button></td></tr>)}</tbody></table>{!visible.length&&<div className="empty-inline">This folder is empty.</div>}</div>
{selected&&<aside className="file-preview"><div className="panel-heading"><b>{selected.name}</b><button className="mini-icon" onClick={()=>setSelected(null)}><X size={16}/></button></div>{selected.type==='folder'?<p>Folder · {selected.path}</p>:<><small>{fmtBytes(selected.size)} · Modified {new Date(selected.modifiedAt).toLocaleString()}</small><pre>{preview}</pre>{/\.(ya?ml|toml|json|properties|txt|conf|cfg|md)$/i.test(selected.name)&&<button className="button primary" onClick={()=>void openEditor(selected)}><Code2 size={15}/>{/\.(ya?ml|toml)$/i.test(selected.name)?'Edit configuration':'Edit file'}</button>}</>}</aside>}
 </section>
}
function escapeHtml(value:string){return value.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;')}
function highlight(value:string){return escapeHtml(value).replace(/^(\s*[A-Za-z0-9_.-]+)(?=:)/gm,'<span class="code-key">$1</span>').replace(/([:=]\s*)(true|false|null|\d+)/g,'$1<span class="code-value">$2</span>').replace(/(#.*)$/gm,'<span class="code-comment">$1</span>')}
function EditorView({server,file,initial,close,notify}:{server:YeekServer;file:string;initial:string;close:()=>void;notify:(s:string)=>void}){
 const [text,setText]=useState(initial),[saved,setSaved]=useState(initial),[scroll,setScroll]=useState(0),[saving,setSaving]=useState(false)
 const highlightRef=useRef<HTMLPreElement>(null)
 const yaml=/\.ya?ml$/i.test(file),toml=/\.toml$/i.test(file),json=/\.json$/i.test(file)
 const language=yaml?'YAML':toml?'TOML':json?'JSON':'Text'
 const error=useMemo(()=>{try{if(yaml)parseYaml(text);else if(toml)parseToml(text);else if(json)JSON.parse(text);return ''}catch(e){return e instanceof Error?e.message:String(e)}},[text,yaml,toml,json])
 const discardAllowed=useRef(false)
 useEffect(()=>{
  const guard=(e:globalThis.Event)=>{if(text===saved||discardAllowed.current)return;if(confirm('Discard unsaved changes in '+file+' on '+server.name+'?'))discardAllowed.current=true;else e.preventDefault()}
  const unload=(e:BeforeUnloadEvent)=>{if(text!==saved&&!discardAllowed.current){e.preventDefault();e.returnValue=''}}
  window.addEventListener('yeek:before-navigate',guard);window.addEventListener('beforeunload',unload)
  return()=>{window.removeEventListener('yeek:before-navigate',guard);window.removeEventListener('beforeunload',unload)}
 },[text,saved,file,server.id,server.name])
const save=async()=>{if(error||saving||text===saved)return;setSaving(true);try{await window.yeekAPI.saveFile(server.id,file,text,saved);setSaved(text);notify('Configuration saved')}catch(e){notify(String(e))}finally{setSaving(false)}}
 const goBack=()=>{if(text===saved||confirm('Discard unsaved changes?'))close()}
 return <section className="panel config-editor">
  <div className="panel-heading"><div><button className="button secondary" onClick={goBack}><ChevronLeft size={15}/>Back to files</button><h2><FileText/>{file}</h2><small>Editing {server.name}</small></div>
   <div className="inline-actions"><span className={text===saved?'saved-indicator':'unsaved-indicator'}><i/>{text===saved?'Saved':'Unsaved changes'}</span>
    <button className="button secondary" disabled={text===saved} onClick={()=>setText(saved)}><RotateCcw size={15}/>Revert</button>
    <button className="button primary" disabled={Boolean(error)||text===saved||saving} onClick={()=>void save()}><Save size={15}/>{saving?'Saving…':'Save'}</button></div></div>
  <div className="editor-language"><Code2 size={16}/>{language}<span>UTF-8</span></div>
  <div className="editor-wrap"><pre ref={highlightRef} aria-hidden="true" dangerouslySetInnerHTML={{__html:highlight(text)+'\n'}}/>
   <div className="line-numbers" aria-hidden="true"><div style={{transform:'translateY(-'+scroll+'px)'}}>{text.split('\n').map((_,i)=><span key={i}>{i+1}</span>)}</div></div>
   <textarea aria-label={language+' editor'} spellCheck={false} wrap="off" value={text} onChange={e=>setText(e.target.value)}
    onScroll={e=>{setScroll(e.currentTarget.scrollTop);if(highlightRef.current){highlightRef.current.scrollTop=e.currentTarget.scrollTop;highlightRef.current.scrollLeft=e.currentTarget.scrollLeft}}}
    onKeyDown={e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='s'){e.preventDefault();void save()}else if(e.key==='Tab'){e.preventDefault();const target=e.currentTarget,start=target.selectionStart,end=target.selectionEnd;setText(text.slice(0,start)+'  '+text.slice(end));requestAnimationFrame(()=>{target.selectionStart=target.selectionEnd=start+2})}}}/>
  </div>
  <div className={'validation-row '+(error?'bad':'good')}><Check size={17}/>{error||'No validation errors'}</div>
 </section>
}
function BackupsPage({server,act,notify}:{server?:YeekServer;act:any;notify:(s:string)=>void}){
 const [rows,setRows]=useState<Backup[]>([]),[schedule,setSchedule]=useState(0)
 const refresh=()=>server?window.yeekAPI.listBackups(server.id).then(setRows).catch((e:any)=>notify(String(e))):undefined
 useEffect(()=>{void refresh();setSchedule(server?.backupHours||0)},[server?.id])
 if(!server)return <div className="content"><PageHero title="Backups & Restore" subtitle="Server-specific snapshots and recovery." icon={<History/>}/><section className="panel empty-state"><Server size={40}/><h2>Select a server first</h2><p>Create or select a server from the Servers page to manage its backups.</p></section></div>
 const create=()=>void act('Creating backup',async()=>{await window.yeekAPI.createBackup(server.id,false);await refresh();notify('Backup created')})
 const setHours=(value:number)=>{setSchedule(value);void act('Saving schedule',async()=>{await window.yeekAPI.updateServer(server.id,{backupHours:value});await refresh();notify(value?'Automatic backup schedule updated':'Automatic backups turned off')})}
 return <div className="content"><PageHero title="Backups & Restore" subtitle={<>Protect the files for <em className="lime-text">{server.name}</em>.</>} icon={<History/>}/>
  <div className="backup-summary-grid"><section className="panel backup-create"><h2><HardDrive/>Server backup</h2><p>Each archive belongs to {server.name}. Restore makes a safety backup first.</p><button className="button primary" onClick={create}><CloudUpload size={17}/>Create Backup</button></section><section className="panel backup-schedule"><h2><Clock3/>Automatic backups</h2><label>Backup interval<select className="dark-select" value={schedule} onChange={e=>setHours(Number(e.target.value))}><option value="0">Off</option><option value="1">Every hour</option><option value="6">Every 6 hours</option><option value="12">Every 12 hours</option><option value="24">Every day</option></select></label><small>Runs while Yeek is open. Backups are stored locally on this PC.</small></section></div>
  <section className="panel backup-history"><div className="panel-heading"><h2><History/>Backup history · {server.name}</h2><button className="button secondary" onClick={()=>void refresh()}><RefreshCw size={15}/>Refresh</button></div>{rows.length?rows.map(row=><div className="backup-row" key={row.id}><div className="backup-file-icon"><HardDrive size={22}/></div><div className="backup-row-copy"><b>{row.name}</b><small>{new Date(row.createdAt).toLocaleString()} · {fmtBytes(row.size)} · {row.automatic?'Automatic':'Manual'}</small></div><button className="button secondary" onClick={()=>{const name=prompt('Rename backup',row.name);if(name)void act('Renaming backup',async()=>{await window.yeekAPI.renameBackup(server.id,row.id,name);await refresh()})}}><Pencil size={14}/>Rename</button><button className="button secondary" onClick={()=>{if(confirm('Restore this backup to '+server.name+'? A safety backup is made first.'))void act('Restoring backup',async()=>{await window.yeekAPI.restoreBackup(server.id,row.id);await refresh();notify('Backup restored')})}}><RotateCcw size={14}/>Restore</button><button className="button danger" onClick={()=>{if(confirm('Delete this backup permanently?'))void act('Deleting backup',async()=>{await window.yeekAPI.deleteBackup(server.id,row.id);await refresh()})}}><Trash2 size={14}/>Delete</button></div>):<div className="empty-inline"><CloudUpload size={32}/><b>No backups for this server</b><small>Create a manual backup or set an automatic schedule.</small></div>}</section>
 </div>
}
function UpdateCard({update,betaUpdates,onCheck,onDownload,onInstall}:{update:UpdateState;betaUpdates:boolean;onCheck:()=>void;onDownload:()=>void;onInstall:()=>void}){
 const channel=betaUpdates?'Beta':'Stable'
 const title=update.status==='not-available'&&update.message?'No stable release yet':update.status==='checking'?'Checking for updates…':update.status==='available'?channel+' update available':update.status==='downloading'?'Downloading Yeek update':update.status==='downloaded'?'Update ready to install':update.status==='error'?'Update check failed':'Yeek is up to date'
 const detail=update.message||(update.status==='checking'?'Looking for '+channel.toLowerCase()+' releases on GitHub.':update.status==='available'?'Version '+update.version+' is ready to download.':update.status==='downloading'?'Keep Yeek open while the installer downloads.':update.status==='downloaded'?'Restart Yeek to finish installing version '+update.version+'.':update.status==='error'?(update.error||'Could not reach the release server.'):'You have the latest available version ('+(update.version||update.currentVersion)+').')
 const channelClass=betaUpdates&&(update.status==='available'||update.status==='downloaded')?' beta-channel':''
 return <div className="update-content"><div className="update-row"><div className="update-image"><img src={yeekLogo} alt="Yeek"/></div><div className="update-copy"><span className={'tag '+(update.status==='available'||update.status==='downloaded'?'lime':'')+channelClass}>{update.status==='checking'?'Checking':update.status==='available'?'New '+channel: update.status==='downloading'?'Downloading':update.status==='downloaded'?channel+' ready':update.status==='error'?'Unavailable':update.message?'Stable only':'Up to date'}</span><b>{title}</b><small>{detail}</small>{update.notes&&update.status==='available'&&<small className="update-notes">{update.notes}</small>}</div></div>
  {update.status==='downloading'&&<div className="update-progress"><div><span>Download progress</span><b>{Math.round(update.percent||0)}%</b></div><div className="progress-track"><i style={{width:(update.percent||0)+'%'}}/></div></div>}
  <div className="update-actions">{update.status==='available'&&<button className="button primary" onClick={onDownload}><Download size={15}/>Download update</button>}{update.status==='downloaded'&&<button className="button primary" onClick={onInstall}><RefreshCw size={15}/>Restart and install</button>}{update.status!=='downloading'&&update.status!=='downloaded'&&<button className="button secondary" disabled={update.status==='checking'} onClick={onCheck}><RefreshCw size={14}/>Check for updates</button>}</div>
 </div>
}
function SettingsPage({profile,setProfile,theme,setTheme,reduceMotion,setReduceMotion,betaUpdates,onBetaUpdatesChange,update,onCheckUpdate,onDownloadUpdate,onInstallUpdate}:{profile:string;setProfile:(v:string)=>string;theme:'dark'|'light';setTheme:(v:'dark'|'light')=>void;reduceMotion:boolean;setReduceMotion:(v:boolean)=>void;betaUpdates:boolean;onBetaUpdatesChange:(enabled:boolean)=>void;update:UpdateState;onCheckUpdate:()=>void;onDownloadUpdate:()=>void;onInstallUpdate:()=>void}){
 const [name,setName]=useState(profile)
 const [nameError,setNameError]=useState('')
 const valid=validProfileName(name)
 return <div className="content settings-workspace"><PageHero title="Settings" subtitle="Manage your local profile and Yeek updates." icon={<Settings/>}/>
  <div className="settings-grid">
   <section className="panel profile-settings"><div className="section-kicker">LOCAL PROFILE</div><h2><UserRound/>Profile</h2><div className="profile-settings-body"><div className="avatar-large"><img src={yeekLogo} alt=""/></div><div className="profile-edit"><label htmlFor="profile-name">Display name</label><input id="profile-name" value={name} maxLength={16} onChange={e=>{setName(e.target.value);setNameError('')}}/><small>3–16 letters, numbers or underscores.</small>{nameError&&<small role="alert">{nameError}</small>}<button className="button primary" disabled={!valid||name===profile} onClick={()=>setNameError(setProfile(name))}>Save profile</button></div></div></section>
   <section className="panel latest-settings"><div className="section-kicker">UPDATE CHANNEL</div><h2><Bell/>Updates</h2><UpdateCard update={update} betaUpdates={betaUpdates} onCheck={onCheckUpdate} onDownload={onDownloadUpdate} onInstall={onInstallUpdate}/>
    <div className="motion-setting update-channel-preference"><span><b>Beta updates <em className={'channel-state '+(betaUpdates?'is-beta':'')}>{betaUpdates?'ON':'OFF'}</em></b><small id="beta-updates-help">On checks for early, less-tested Beta builds. Off checks stable releases only.</small></span><button role="switch" aria-label="Beta updates" aria-describedby="beta-updates-help" aria-checked={betaUpdates} className={'switch '+(betaUpdates?'on':'')} disabled={update.status==='checking'||update.status==='downloading'||update.status==='downloaded'} onClick={()=>onBetaUpdatesChange(!betaUpdates)}><i/></button></div>
   </section>
   <section className="panel general-settings"><div className="section-kicker">THIS DEVICE</div><h2><HardDrive/>Local workspace</h2><p>Server files, runtimes and backups are stored in Yeek's application data folder. Java and memory are configured per server.</p></section>
   <section className="panel appearance-settings"><div className="section-kicker">INTERFACE</div><h2><Palette/>Workspace appearance</h2><p>Colors identify actions, server states and tools throughout the workspace.</p><div className="semantic-swatches"><i/><i/><i/><i/><i/></div>
    <div className="motion-setting"><span><b>Color mode</b><small>Choose the workspace appearance on this device.</small></span>
     <div className="theme-options" aria-label="Color mode" role="group">
      <button className="button secondary" aria-pressed={theme==='light'} onClick={()=>setTheme('light')}><Sun size={16}/> Light</button>
      <button className="button secondary" aria-pressed={theme==='dark'} onClick={()=>setTheme('dark')}><Moon size={16}/> Dark</button>
     </div>
    </div>
    <div className="motion-setting"><span><b>Reduce motion</b><small>Turn off decorative animation. System motion preferences are always respected.</small></span>
     <button role="switch" aria-label="Reduce motion" aria-checked={reduceMotion} className={'switch '+(reduceMotion?'on':'')} onClick={()=>setReduceMotion(!reduceMotion)}><i/></button>
    </div></section>
  </div></div>
}
function AboutPage({version}:{version:string}){return <div className="content"><PageHero title="About Yeek" subtitle="A modern server manager for Minecraft." icon={<Info/>}/><section className="panel about-page"><div className="about-logo"><img src={yeekLogo} alt="Yeek mascot"/><b>Yeek</b></div><h2>Yeek v{version}</h2><p>Manage Minecraft servers, files, Modrinth projects, and backups from one place.</p><small>Server files and profile settings are stored locally.</small></section></div>}
function RamDialog({server,close,act,onSave}:{server:YeekServer;close:()=>void;act:any;onSave:(p:{initialMemory:number;maxMemory:number})=>void}){
 const [a,setA]=useState(server.initialMemory),[b,setB]=useState(server.maxMemory)
 const dialog=useRef<HTMLDivElement>(null)
 useModalFocus(dialog)
 const valid=Number.isInteger(a)&&Number.isInteger(b)&&a>=1&&b>=a&&b<=64
 const save=()=>void act('Saving RAM settings',async()=>{await window.yeekAPI.updateServer(server.id,{initialMemory:a,maxMemory:b});onSave({initialMemory:a,maxMemory:b})})
return <div className="modal-backdrop" onClick={close}><div ref={dialog} className="modal" role="dialog" aria-modal="true" aria-label="Server RAM" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={close}><X size={18}/></button><h2><MemoryStick/>Server RAM</h2><p>These values apply the next time {server.name} starts.</p><label>Initial RAM (GB)<input type="number" min="1" max="64" value={a} onChange={e=>setA(Number(e.target.value))}/></label><label>Maximum RAM (GB)<input type="number" min={a} max="64" value={b} onChange={e=>setB(Number(e.target.value))}/></label><div className="modal-actions"><button className="button secondary" onClick={close}>Cancel</button><button className="button primary" disabled={!valid} onClick={save}><Save size={15}/>Apply</button></div></div></div>
}
export default App
