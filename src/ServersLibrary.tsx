import { useMemo, useState } from 'react'
import { ArrowDownUp, Check, ChevronRight, CircleHelp, Plus, Search, Server, Star } from 'lucide-react'
import type { YeekServer } from './App'
import { SoftwareGlyph } from './SoftwareModel'

type Props = {
  servers: YeekServer[]
  onOpen: (id: string) => void
  onToggleFavorite: (server: YeekServer) => void
  onCreate: () => void
}

const statusLabel = (server: YeekServer) => server.status === 'Online' && !server.ready ? 'Starting' : server.status

export function ServersLibrary({ servers, onOpen, onToggleFavorite, onCreate }: Props) {
  const [query, setQuery] = useState('')
  const [filter, setFilter] = useState<'All' | 'Online' | 'Offline'>('All')
  const [sort, setSort] = useState<'recent' | 'name'>('recent')
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return servers
      .filter(server => filter === 'All' || server.status === filter)
      .filter(server => !needle || `${server.name} ${server.software} ${server.minecraftVersion}`.toLowerCase().includes(needle))
      .sort((a, b) => sort === 'name' ? a.name.localeCompare(b.name) : b.createdAt.localeCompare(a.createdAt))
  }, [servers, query, filter, sort])

  return <section className="content servers-library-page">
    <header className="library-heading">
      <div className="library-heading-copy">
        <span className="section-kicker"><i className="live-indicator"/> LOCAL WORLDS</span>
        <h1>Server library</h1>
        <p>Every world you manage on this device, ready to open in its own workspace.</p>
      </div>
      <button className="button primary library-create" onClick={onCreate}><Plus size={18}/> Create server</button>
    </header>

    <div className="library-toolbar">
      <label className="library-search"><Search size={18}/><input aria-label="Search servers" placeholder="Find a server by name, software, or version" value={query} onChange={event => setQuery(event.target.value)}/>{query&&<button className="mini-icon" aria-label="Clear search" onClick={()=>setQuery('')}>×</button>}</label>
      <div className="library-toolbar-actions" aria-label="Server filters">
        {(['All', 'Online', 'Offline'] as const).map(value => <button key={value} className={'library-filter '+(filter===value?'selected':'')} aria-pressed={filter===value} onClick={()=>setFilter(value)}>{value==='Online'&&<i className="status-dot online"/>}{value==='Offline'&&<i className="status-dot offline"/>}{value} <small>{servers.filter(server=>value==='All'||server.status===value).length}</small></button>)}
        <button className="library-sort" aria-label="Change server sort order" title={sort==='recent'?'Sorted by newest':'Sorted by name'} onClick={()=>setSort(sort==='recent'?'name':'recent')}><ArrowDownUp size={16}/><span>{sort==='recent'?'Recent':'Name'}</span></button>
      </div>
    </div>

    <div className="library-list" aria-live="polite">
      {visible.map(server => {
        const state = statusLabel(server)
        return <article className={'library-row '+(server.status==='Online'?'is-online':'')} key={server.id}>
          <button className="library-row-open" onClick={()=>onOpen(server.id)} aria-label={`Open ${server.name} workspace`}>
            <span className={'library-software '+server.software.toLowerCase()}><SoftwareGlyph software={server.software}/></span>
            <span className="library-server-copy"><b>{server.name}</b><small>{server.software} <i/> Minecraft {server.minecraftVersion}</small></span>
            <span className={'server-status-tag '+state.toLowerCase()}><i className={'status-dot '+state.toLowerCase()}/>{state}</span>
            <span className={'install-state '+(server.installed?'installed':'not-installed')}>{server.installed?<Check size={13}/>:<CircleHelp size={13}/>} {server.installed?'Installed':'Not installed'}</span>
            <ChevronRight className="library-open-arrow" size={18}/>
          </button>
          <button className={'library-favorite '+(server.favorite?'is-favorite':'')} aria-label={server.favorite?`Remove ${server.name} from favorites`:`Add ${server.name} to favorites`} aria-pressed={Boolean(server.favorite)} title={server.favorite?'Remove from favorites':'Add to favorites'} onClick={()=>onToggleFavorite(server)}><Star size={18} fill={server.favorite?'currentColor':'none'}/></button>
        </article>
      })}
      {!visible.length && servers.length>0 && <section className="library-empty"><Search size={25}/><h2>No servers match</h2><p>Try another name, software, or status filter.</p><button className="button secondary" onClick={()=>{setQuery('');setFilter('All')}}>Clear filters</button></section>}
      {!servers.length && <section className="library-empty library-first-server"><span className="empty-world-mark"><Server size={30}/></span><span className="section-kicker">A WORLD OF YOUR OWN</span><h2>Your library is waiting</h2><p>Create a local Minecraft server and Yeek will guide you through the software, Java runtime, memory, and first install.</p><button className="button primary" onClick={onCreate}><Plus size={17}/> Create your first server</button></section>}
    </div>
    {servers.length>0&&<div className="library-footnote"><Check size={15}/> Server files and backups stay on this device <span>·</span> Only one server can run at a time</div>}
  </section>
}
