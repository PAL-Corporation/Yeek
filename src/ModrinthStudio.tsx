import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Box, ChevronRight, Compass, Download, Layers3, LoaderCircle, Package, RefreshCw, Search, Shield, X } from 'lucide-react'
import type { YeekServer } from './App'

type Kind = 'mod'|'plugin'|'modpack'
type Project = {project_id:string;title:string;description:string;author:string;downloads:number;icon_url:string|null}
type Version = {id:string;version_number:string;loaders:string[];game_versions:string[]}
type Act = <T>(label:string,fn:()=>Promise<T>)=>Promise<T|undefined>
const kinds: {id:Kind;label:string;icon:typeof Box}[] = [
  {id:'mod',label:'Mods',icon:Box}, {id:'plugin',label:'Plugins',icon:Shield}, {id:'modpack',label:'Modpacks',icon:Layers3}
]
function supported(server:YeekServer|undefined,kind:Kind) {
  return Boolean(server && (kind==='plugin'?server.software==='Paper':kind==='modpack'?server.software==='Fabric':['Fabric','Forge','NeoForge'].includes(server.software)))
}
function defaultKind(server?:YeekServer):Kind { return server?.software==='Paper'?'plugin':'mod' }
function ProjectArt({url,large=false}:{url:string|null;large?:boolean}) {
  const [failed,setFailed]=useState(false)
  return <span className={'project-art '+(large?'project-art-large':'')} aria-hidden="true">
    {url&&!failed?<img src={url} alt="" width={large?64:48} height={large?64:48} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>:<Package size={large?29:22}/>}
  </span>
}
export function ModrinthStudio({server,act,notify}:{server?:YeekServer;act:Act;notify:(s:string)=>void}) {
  const [kind,setKind]=useState<Kind>(defaultKind(server))
  const [query,setQuery]=useState(''),[results,setResults]=useState<Project[]>([])
  const [chosen,setChosen]=useState<Project|null>(null),[versions,setVersions]=useState<Version[]>([])
  const [detailOpen,setDetailOpen]=useState(false),[showAllVersions,setShowAllVersions]=useState(false)
  const [suggestions,setSuggestions]=useState<Project[]>([]),[focused,setFocused]=useState(false),[active,setActive]=useState(-1)
  const [loading,setLoading]=useState(false),[versionLoading,setVersionLoading]=useState(false)
  const [error,setError]=useState(''),[versionError,setVersionError]=useState('')
  const [searchedTerm,setSearchedTerm]=useState('')
  const [versionRetry,setVersionRetry]=useState(0)
  const request=useRef(0),input=useRef<HTMLInputElement>(null),detailHeading=useRef<HTMLHeadingElement>(null)
  const returnFocus=useRef(false)
  const good=supported(server,kind)
  useEffect(()=>{
    setKind(defaultKind(server));setChosen(null);setDetailOpen(false);setResults([]);setQuery('');setSearchedTerm('')
    setSuggestions([]);setFocused(false);setError('');setLoading(false);setActive(-1)
  },[server?.id,server?.minecraftVersion,server?.software])
  useEffect(()=>{if(detailOpen){document.querySelector('.page-scroll')?.scrollTo(0,0);window.setTimeout(()=>detailHeading.current?.focus({preventScroll:true}),0)}else if(returnFocus.current){returnFocus.current=false;window.setTimeout(()=>input.current?.focus({preventScroll:true}),0)}},[detailOpen])
  useEffect(()=>setShowAllVersions(false),[chosen?.project_id])
  const search=async(term:string)=>{
    if(!server||!supported(server,kind))return
    const id=++request.current
    setLoading(true);setError('');setSuggestions([]);setFocused(false);setActive(-1)
    try {
      const rows=await window.yeekAPI.searchModrinth(term,server.minecraftVersion,server.software,kind) as Project[]
      if(id===request.current){setResults(rows);setSearchedTerm(term);setChosen(null);setDetailOpen(false)}
    } catch(e){if(id===request.current)setError(e instanceof Error?e.message:String(e))}
    finally{if(id===request.current)setLoading(false)}
  }
  useEffect(()=>{
    if(!server||!good)return
    void search('')
    return()=>{request.current++}
  },[server?.id,server?.minecraftVersion,server?.software,kind,good])
  useEffect(()=>{
    let live=true
    setSuggestions([]);setActive(-1)
    if(!server||!good||!focused||query.trim().length<2)return
    const timer=window.setTimeout(()=>{
      void window.yeekAPI.searchModrinth(query.trim(),server.minecraftVersion,server.software,kind)
        .then((rows:Project[])=>{if(live)setSuggestions(rows.slice(0,6))}).catch(()=>{if(live)setSuggestions([])})
    },300)
    return()=>{live=false;window.clearTimeout(timer)}
  },[query,focused,server?.id,kind,good])
  useEffect(()=>{
    let live=true
    setVersions([]);setVersionError('')
    if(!chosen||!server){setVersionLoading(false);return}
    setVersionLoading(true)
    void window.yeekAPI.modrinthVersions(chosen.project_id,server.minecraftVersion,server.software,kind)
      .then((rows:Version[])=>{if(live)setVersions(rows)})
      .catch((e:unknown)=>{if(live)setVersionError(String(e))})
      .finally(()=>{if(live)setVersionLoading(false)})
    return()=>{live=false}
  },[chosen?.project_id,server?.id,server?.minecraftVersion,server?.software,kind,versionRetry])
  const openProject=(project:Project,returnResults:Project[],returnQuery=query,returnTerm=searchedTerm)=>{
    setResults(returnResults);setQuery(returnQuery);setSearchedTerm(returnTerm);setChosen(project);setShowAllVersions(false);setDetailOpen(true)
  }
  const backToResults=()=>{returnFocus.current=true;setDetailOpen(false)}
  const selectSuggestion=(project:Project)=>{
    request.current++;setLoading(false);openProject(project,results,query,searchedTerm)
    setSuggestions([]);setFocused(false);setActive(-1);input.current?.blur()
  }
  const changeKind=(next:Kind)=>{request.current++;setKind(next);setChosen(null);setDetailOpen(false);setResults([]);setQuery('');setSearchedTerm('');setSuggestions([]);setFocused(false);setError('');setLoading(false)}
  const install=async(version:string)=>{
    if(!server||!chosen||!good)return
    await act('Installing '+chosen.title,async()=>{
      const message=kind==='modpack'?await window.yeekAPI.installModpack(server.id,chosen.project_id,version):await window.yeekAPI.installModrinth(server.id,chosen.project_id,version)
      notify(message)
    })
  }
  return <div className="content discovery-studio">
    <header className="discovery-heading">
      <div className="discovery-heading-icon"><Compass size={26}/></div>
        <div><div className="section-kicker">CONTENT LIBRARY</div><h1>Modrinth</h1><p>Find projects for your selected Minecraft server.</p></div>
    </header>
    <section className="discovery-shell">
      {!detailOpen&&<>
      <div className="discovery-toolbar">
        <div className="discovery-tabs" aria-label="Project type">
          {kinds.map(({id,label,icon:Icon})=><button key={id} className={kind===id?'active':''} aria-pressed={kind===id}
            disabled={!supported(server,id)} onClick={()=>changeKind(id)}><Icon size={16}/>{label}</button>)}
        </div>
        <div className="discovery-target"><span className={server?.status==='Online'?'target-dot online':'target-dot'}/>{server?<><b>{server.name}</b><span>{server.software} · {server.minecraftVersion}</span></>:'No server selected'}</div>
      </div>
      <form className="discovery-search" onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget as Node))setFocused(false)}}
        onSubmit={e=>{e.preventDefault();if(focused&&active>=0&&suggestions[active])selectSuggestion(suggestions[active]);else void search(query.trim())}}>
        <Search size={19}/>
        <input ref={input} value={query} disabled={!good} placeholder={good?'Search Modrinth projects…':'Select a compatible server first'}
          role="combobox" aria-label="Search Modrinth projects" aria-autocomplete="list" aria-expanded={focused&&suggestions.length>0}
          aria-controls="discovery-suggestions" aria-activedescendant={active>=0?'suggestion-'+active:undefined}
          onFocus={()=>setFocused(true)} onChange={e=>{setQuery(e.target.value);setFocused(true)}}
          onKeyDown={e=>{
            if(e.key==='Escape'){setFocused(false);setActive(-1)}
            if(e.key==='ArrowDown'&&suggestions.length){e.preventDefault();setActive(n=>(n+1)%suggestions.length)}
            if(e.key==='ArrowUp'&&suggestions.length){e.preventDefault();setActive(n=>n<=0?suggestions.length-1:n-1)}
          }}/>
        {query&&<button type="button" className="discovery-clear" aria-label="Clear search" onClick={()=>{setQuery('');input.current?.focus()}}><X size={16}/></button>}
        <button className="button primary" disabled={!good||loading}>{loading?'Searching…':'Search'}</button>
        {focused&&suggestions.length>0&&<div className="discovery-suggestions" id="discovery-suggestions" role="listbox">
          {suggestions.map((p,i)=><button type="button" role="option" aria-selected={active===i} id={'suggestion-'+i} key={p.project_id}
            className={active===i?'active':''} onMouseDown={e=>e.preventDefault()} onClick={()=>selectSuggestion(p)}>
            <ProjectArt key={p.icon_url||p.project_id} url={p.icon_url}/><span><b>{p.title}</b><small>{p.description}</small></span><ChevronRight size={15}/>
          </button>)}
        </div>}
      </form>
      </>}
      <div className="discovery-columns">
        {detailOpen&&chosen?<section className="project-detail-page" aria-labelledby="project-detail-title">
          <div className="project-detail-topline"><button className="project-detail-back" onClick={backToResults}><ArrowLeft size={17}/>Back to projects</button>
            <div className="project-detail-target"><span className={server?.status==='Online'?'target-dot online':'target-dot'}/><span>Target server</span><b>{server?.name}</b><small>{server?.software} · Minecraft {server?.minecraftVersion}</small></div>
          </div>
          <header className="project-detail-hero"><ProjectArt key={chosen.icon_url||chosen.project_id} url={chosen.icon_url} large/><div className="project-detail-intro"><div className="section-kicker">MODRINTH PROJECT</div><div className="discovery-project-heading"><div><h2 id="project-detail-title" ref={detailHeading} tabIndex={-1}>{chosen.title}</h2><small>by {chosen.author}</small></div></div><p>{chosen.description||'No project description provided.'}</p>
            <div className="project-detail-stats"><span><b>{chosen.downloads.toLocaleString()}</b><small>downloads</small></span><span><b>{kind==='modpack'?'Modpack':kind==='plugin'?'Plugin':'Mod'}</b><small>project type</small></span><span><b>{server?.software}</b><small>server software</small></span><span><b>{server?.minecraftVersion}</b><small>Minecraft version</small></span></div>
          </div></header>
          <section className="project-versions-panel"><div className="project-versions-heading"><div><div className="section-kicker">INSTALL OPTIONS</div><h3>Compatible versions</h3></div><span>{versionLoading?'Checking compatibility…':versions.length+' compatible '+(versions.length===1?'version':'versions')}</span></div>
            {server?.status==='Online'&&<p className="project-server-warning" role="status">Stop this server before installing content.</p>}
            {versionLoading?<div className="project-detail-state" role="status"><LoaderCircle className="spin"/><span>Checking versions for this server…</span></div>:versionError?<div className="project-detail-state error" role="alert"><b>Could not load compatible versions</b><span>{versionError}</span><button className="button secondary" onClick={()=>setVersionRetry(value=>value+1)}><RefreshCw size={15}/>Retry versions</button></div>:versions.length?<><div className="project-version-list">{(showAllVersions?versions:versions.slice(0,10)).map(v=>{const current=server?.minecraftVersion,gameTags=current&&v.game_versions.includes(current)?[current,...v.game_versions.filter(game=>game!==current).slice(0,7)]:v.game_versions.slice(0,8);return <article className="project-version-row" key={v.id}><div className="project-version-copy"><b>{v.version_number}</b><div className="project-version-tags">{v.loaders.map(loader=><span key={loader}>{loader}</span>)}{gameTags.map(game=><span key={game}>{game}</span>)}{v.game_versions.length>gameTags.length&&<span>+{v.game_versions.length-gameTags.length} more</span>}</div></div><button className="button primary project-install-button" aria-label={'Install '+chosen.title+' '+v.version_number} disabled={server?.status==='Online'} onClick={()=>void install(v.id)}><Download size={15}/>Install</button></article>})}</div>{versions.length>10&&<button className="project-version-expand" aria-expanded={showAllVersions} onClick={()=>setShowAllVersions(value=>!value)}>{showAllVersions?'Show fewer versions':'Show all '+versions.length+' versions'}<ChevronRight size={16}/></button>}</>:<div className="project-detail-state"><Package size={24}/><b>No compatible version found</b><span>Choose another project type or server version to see compatible releases.</span></div>}
          </section>
        </section>:<>
        <section className="discovery-list">
          <div className="discovery-list-heading"><div><div className="section-kicker">PROJECTS</div><h2>{searchedTerm?'Search results':'Popular projects'}</h2>{searchedTerm&&<small>Results for “{searchedTerm}”</small>}</div><span>{results.length} found</span></div>
          {loading?<div className="discovery-empty"><LoaderCircle className="spin"/><b>Loading projects</b></div>:
            error?<div className="discovery-empty"><b>Could not load projects</b><small>{error}</small><button className="button secondary" onClick={()=>void search(query)}><RefreshCw size={15}/>Retry</button></div>:
            results.length?<div className="discovery-results">{results.map(p=><button key={p.project_id} className={'discovery-result '+(chosen?.project_id===p.project_id?'selected':'')}
              aria-pressed={chosen?.project_id===p.project_id} onClick={()=>{openProject(p,results,query,searchedTerm);setFocused(false)}}>
              <ProjectArt key={p.icon_url||p.project_id} url={p.icon_url}/><span><b>{p.title}</b><small>by {p.author} · {p.downloads.toLocaleString()} downloads</small><em>{p.description}</em></span><ChevronRight size={17}/>
            </button>)}</div>:<div className="discovery-empty"><Compass/><b>{good?'No matching projects':'No compatible server'}</b><small>{good?'Try another search term.':'Select a Paper, Fabric, Forge or NeoForge server to browse compatible content.'}</small></div>}
        </section>
        </>}
      </div>
    </section>
  </div>
}
