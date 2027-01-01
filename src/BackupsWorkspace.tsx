import { useEffect, useMemo, useRef, useState } from 'react'
import { AlertTriangle, Archive, ChevronDown, Clock3, CloudUpload, HardDrive, History, Pencil, RefreshCw, RotateCcw, Search, Server, ShieldCheck, Trash2 } from 'lucide-react'
import type { YeekServer } from './App'
import { useModalFocus } from './useModalFocus'

type Backup = { id: string; serverId: string; name: string; file: string; createdAt: string; size: number; automatic: boolean }
type BackupRow = Backup & { serverName: string; serverStatus: YeekServer['status'] }
type ConfirmAction = { kind: 'restore' | 'delete'; row: BackupRow }
type Props = {
  servers: YeekServer[]
  server?: YeekServer
  initialTarget?: string
  act: <T,>(label: string, fn: () => Promise<T>) => Promise<T | undefined>
  notify: (message: string) => void
}

const bytes = (value: number) => value < 1024 * 1024 ? `${Math.max(1, Math.round(value / 1024))} KB` : `${(value / 1024 / 1024).toFixed(1)} MB`
async function readBackups(sources: YeekServer[]): Promise<{ rows: BackupRow[]; failures: string[] }> {
  const failures: string[] = []
  const groups = await Promise.all(sources.map(async source => {
    try { return { source, backups: await window.yeekAPI.listBackups(source.id) as Backup[] } }
    catch { failures.push(source.name); return { source, backups: [] as Backup[] } }
  }))
  const rows = groups.flatMap(({ source, backups }) => backups.map(backup => ({ ...backup, serverName: source.name, serverStatus: source.status }))).sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  return { rows, failures }
}

export function BackupsWorkspace({ servers, server, initialTarget, act, notify }: Props) {
  const [targetId, setTargetId] = useState(server?.id || initialTarget || servers[0]?.id || '')
  const [rows, setRows] = useState<BackupRow[]>([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [schedule, setSchedule] = useState(server?.backupHours || 0)
  const [ownerFilter, setOwnerFilter] = useState('all')
  const [typeFilter, setTypeFilter] = useState<'all' | 'manual' | 'automatic'>('all')
  const [search, setSearch] = useState('')
  const [confirm, setConfirm] = useState<ConfirmAction | null>(null)
  const confirmRef = useRef<HTMLElement>(null)
  const loadGeneration = useRef(0)
  useModalFocus(confirmRef, Boolean(confirm))
  const [renaming, setRenaming] = useState<string | null>(null)
  const [renameValue, setRenameValue] = useState('')
  const scopeKey = server?.id || 'all'
  const sourceServers = useMemo(() => server ? [server] : servers, [server, servers])
  const idKey = sourceServers.map(item => `${item.id}:${item.name}:${item.status}`).join('|')

  useEffect(() => {
    let live = true
    const generation = ++loadGeneration.current
    setLoading(true)
    setLoadError('')
    readBackups(sourceServers)
      .then(result => {
        if (!live || generation !== loadGeneration.current) return
        setRows(result.rows)
        if (result.failures.length) setLoadError(`Could not load backup history for ${result.failures.join(', ')}.`)
      })
      .catch(error => { if (live && generation === loadGeneration.current) setLoadError(error instanceof Error ? error.message : String(error)) })
      .finally(() => { if (live && generation === loadGeneration.current) setLoading(false) })
    return () => { live = false; loadGeneration.current++ }
  }, [scopeKey, idKey])

  useEffect(() => { if (server) setSchedule(server.backupHours) }, [server?.id, server?.backupHours])
  useEffect(() => { if (!server && !servers.some(item => item.id === targetId)) setTargetId(servers[0]?.id || '') }, [server, idKey, targetId])
  useEffect(() => {
    if (!confirm) return
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape') setConfirm(null) }
    window.addEventListener('keydown', closeOnEscape)
    return () => window.removeEventListener('keydown', closeOnEscape)
  }, [confirm])

  const refresh = async () => {
    const generation = ++loadGeneration.current
    setLoading(true)
    const result = await readBackups(sourceServers)
    if (generation !== loadGeneration.current) return
    setRows(result.rows)
    setLoadError(result.failures.length ? `Could not load backup history for ${result.failures.join(', ')}.` : '')
    setLoading(false)
  }

  const create = async () => {
    const target = servers.find(item => item.id === (server?.id || targetId))
    if (!target) return
    let completed = false
    await act('Creating backup', async () => { await window.yeekAPI.createBackup(target.id, false); completed = true })
    if (completed) { await refresh(); notify(`Backup created for ${target.name}`) }
  }
  const updateSchedule = async (value: number) => {
    if (!server) return
    const previous = schedule
    setSchedule(value)
    let completed = false
    await act('Saving backup schedule', async () => { await window.yeekAPI.updateServer(server.id, { backupHours: value }); completed = true })
    if (completed) notify(value ? 'Automatic backup schedule updated' : 'Automatic backups turned off')
    else setSchedule(previous)
  }
  const submitRename = async (row: BackupRow) => {
    const name = renameValue.trim()
    if (!name || name === row.name) { setRenaming(null); return }
    let completed = false
    await act('Renaming backup', async () => { await window.yeekAPI.renameBackup(row.serverId, row.id, name); completed = true })
    if (completed) { setRenaming(null); await refresh(); notify('Backup renamed') }
  }
  const performConfirmed = async () => {
    if (!confirm) return
    const action = confirm
    setConfirm(null)
    let completed = false
    if (action.kind === 'restore') {
      await act('Restoring backup', async () => { await window.yeekAPI.restoreBackup(action.row.serverId, action.row.id); completed = true })
      if (completed) notify(`Restored ${action.row.name}; Yeek created a safety backup first`)
    } else {
      await act('Deleting backup', async () => { await window.yeekAPI.deleteBackup(action.row.serverId, action.row.id); completed = true })
      if (completed) notify(`Deleted backup ${action.row.name}`)
    }
    if (completed) await refresh()
  }

  const title = server ? `${server.name} backups` : 'Backups'
  const visibleRows = rows.filter(row => (ownerFilter === 'all' || row.serverId === ownerFilter) && (typeFilter === 'all' || (typeFilter === 'automatic') === row.automatic) && (!search.trim() || `${row.name} ${row.serverName}`.toLowerCase().includes(search.trim().toLowerCase())))
  return <section className={'content backups-page '+(server?'server-backups-page':'global-backups-page')}>
    {!server && <header className="library-heading backup-page-heading">
      <div className="library-heading-copy"><span className="section-kicker"><ShieldCheck size={14}/> WORLD SAFETY</span><h1>Backups</h1><p>Restore points for every server on this device, in one place.</p></div>
      <button className="button secondary backup-refresh" onClick={()=>void refresh()} disabled={loading}><RefreshCw size={16}/> Refresh</button>
    </header>}
    {server && <div className="backup-workspace-heading"><div><span className="section-kicker">SERVER RESTORE POINTS</span><h2>{title}</h2><p>Snapshots for this world. Restoring always creates a safety copy first.</p></div><span className="backup-server-chip"><Server size={15}/>{server.name}</span></div>}

    <div className="backup-tools-row">
      <section className="backup-create-panel">
        <span className="backup-tool-icon"><CloudUpload size={21}/></span>
        <div className="backup-create-copy"><span className="section-kicker">MANUAL SNAPSHOT</span><h2>Create a backup</h2><p>{server ? `Capture the current files for ${server.name}.` : 'Choose a server and save a restore point before a big change.'}</p>
          {!server && <label className="backup-server-select"><span>Server</span><select aria-label="Choose server for backup" value={targetId} onChange={event=>setTargetId(event.target.value)} disabled={!servers.length}>{!servers.length&&<option value="">No servers available</option>}{servers.map(item=><option key={item.id} value={item.id}>{item.name} · {item.software}</option>)}</select><ChevronDown size={15}/></label>}
        </div>
        <button className="button primary backup-create-button" onClick={()=>void create()} disabled={!servers.length||loading}><CloudUpload size={16}/> Create backup</button>
      </section>
      {server&&<section className="backup-schedule-panel"><span className="backup-tool-icon schedule"><Clock3 size={21}/></span><div><span className="section-kicker">AUTOMATIC CARE</span><h2>Backup schedule</h2><label className="backup-schedule-control"><span>Run</span><select aria-label="Automatic backup schedule" value={schedule} onChange={event=>void updateSchedule(Number(event.target.value))}><option value="0">Off</option><option value="1">Every hour</option><option value="6">Every 6 hours</option><option value="12">Every 12 hours</option><option value="24">Every day</option></select></label><small>Runs while Yeek is open. Archives stay on this device.</small></div></section>}
    </div>

    <section className="backup-history-panel">
      <div className="backup-history-heading"><div><span className="section-kicker">{server?'THIS SERVER':'ALL SERVERS'}</span><h2><History size={19}/>{server?'Restore points':'Backup library'} <span>{visibleRows.length}{visibleRows.length!==rows.length?` / ${rows.length}`:''}</span></h2></div><button className="icon-button" aria-label="Refresh backups" title="Refresh backups" onClick={()=>void refresh()} disabled={loading}><RefreshCw size={16}/></button></div>
      {!server&&<div className="backup-filters"><label className="backup-filter-search"><Search size={15}/><input aria-label="Search backups" placeholder="Search backups or servers" value={search} onChange={event=>setSearch(event.target.value)}/></label><label className="backup-owner-filter"><span>Server</span><select aria-label="Filter backups by server" value={ownerFilter} onChange={event=>setOwnerFilter(event.target.value)}><option value="all">All servers</option>{servers.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label><div className="backup-kind-filters" aria-label="Filter backup type">{(['all','manual','automatic'] as const).map(value=><button key={value} className={typeFilter===value?'selected':''} aria-pressed={typeFilter===value} onClick={()=>setTypeFilter(value)}>{value==='all'?'All types':value==='manual'?'Manual':'Automatic'}</button>)}</div></div>}
      {loading && <div className="backup-loading" role="status"><i/><i/><i/> Loading backup history…</div>}
      {!loading&&loadError&&<div className={'backup-error '+(rows.length?'partial':'')} role="alert"><AlertTriangle size={19}/><span><b>{rows.length?'Some backup history is unavailable.':'Backup history could not load.'}</b><small>{loadError}</small></span><button className="button secondary" onClick={()=>void refresh()}>Try again</button></div>}
      {!loading&&!rows.length&&!loadError&&<div className="backup-empty"><span><Archive size={24}/></span><h3>No backups yet</h3><p>{server?'Create a manual snapshot or enable a schedule to protect this world.':'Choose a server above to save your first restore point.'}</p></div>}
      {!loading&&rows.length>0&&!visibleRows.length&&<div className="backup-empty"><span><Search size={24}/></span><h3>No backups match</h3><p>Try a different search, server, or backup type.</p><button className="button secondary" onClick={()=>{setSearch('');setOwnerFilter('all');setTypeFilter('all')}}>Clear filters</button></div>}
      {!loading&&visibleRows.length>0&&<div className="backup-list">{visibleRows.map(row=><article className="backup-item" key={`${row.serverId}:${row.id}`}>
        <span className={'backup-item-mark '+(row.automatic?'automatic':'manual')}><HardDrive size={19}/></span>
        <div className="backup-item-copy">{renaming===row.id?<form className="backup-rename-form" onSubmit={event=>{event.preventDefault();void submitRename(row)}}><input aria-label="Backup name" value={renameValue} onChange={event=>setRenameValue(event.target.value)} maxLength={80} autoFocus/><button className="button primary" disabled={!renameValue.trim()}>Save</button><button type="button" className="button secondary" onClick={()=>setRenaming(null)}>Cancel</button></form>:<><b>{row.name}</b><small>{new Date(row.createdAt).toLocaleString()} <i/> {bytes(row.size)} <i/> {row.automatic?'Automatic':'Manual'}</small></>}</div>
        {!server&&<span className="backup-owner"><Server size={13}/>{row.serverName}</span>}
        <div className="backup-actions">{row.serverStatus==='Online'&&<span className="backup-running-note" title="Stop the server before restoring this backup">Server online</span>}
          <button className="backup-action" aria-label={`Rename ${row.name}`} title="Rename backup" disabled={renaming!==null} onClick={()=>{setRenameValue(row.name);setRenaming(row.id)}}><Pencil size={15}/><span>Rename</span></button>
          <button className="backup-action restore" aria-label={`Restore ${row.name}`} title={row.serverStatus==='Online'?'Stop the server before restore':'Restore this backup'} disabled={row.serverStatus==='Online'||renaming!==null} onClick={()=>setConfirm({kind:'restore',row})}><RotateCcw size={15}/><span>Restore</span></button>
          <button className="backup-action danger" aria-label={`Delete ${row.name}`} title="Delete backup permanently" disabled={renaming!==null} onClick={()=>setConfirm({kind:'delete',row})}><Trash2 size={15}/><span>Delete</span></button>
        </div>
      </article>)}</div>}
    </section>

    {confirm&&<div className="backup-confirm-backdrop"><section ref={confirmRef} className="backup-confirm-dialog" role="dialog" aria-modal="true" aria-labelledby="backup-confirm-title" tabIndex={-1}><span className={'confirm-mark '+confirm.kind}><AlertTriangle size={20}/></span><h2 id="backup-confirm-title">{confirm.kind==='restore'?'Restore this world?':'Delete this backup?'}</h2><p>{confirm.kind==='restore'?<>Restore <b>{confirm.row.name}</b> to <b>{confirm.row.serverName}</b>? Yeek will create a safety backup of the current files first.</>:<>Permanently delete <b>{confirm.row.name}</b> from <b>{confirm.row.serverName}</b>? This cannot be undone.</>}</p><div className="backup-confirm-actions"><button className="button secondary" onClick={()=>setConfirm(null)}>Cancel</button><button className={'button '+(confirm.kind==='delete'?'danger':'primary')} onClick={()=>void performConfirmed()}>{confirm.kind==='restore'?<RotateCcw size={15}/>:<Trash2 size={15}/>} {confirm.kind==='restore'?'Restore backup':'Delete backup'}</button></div></section></div>}
  </section>
}
