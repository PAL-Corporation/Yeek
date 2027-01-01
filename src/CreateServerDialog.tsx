import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Box, Check, CircleAlert, Cpu, Download, Layers3, LoaderCircle, MemoryStick, Package, RefreshCw, Server, ShieldCheck, Sparkles, X, Zap } from 'lucide-react'
import type { Sw, YeekServer } from './App'
import { SoftwareGlyph, SoftwareModel } from './SoftwareModel'
import { useModalFocus } from './useModalFocus'

const editions: { id: Sw; description: string; detail: string; icon: typeof Box; color: string }[] = [
  { id: 'Paper', description: 'Optimized multiplayer', detail: 'Bukkit and Paper plugins', icon: Zap, color: '#78b7ff' },
  { id: 'Fabric', description: 'Lightweight modding', detail: 'Fabric mods and modpacks', icon: Layers3, color: '#bca2ff' },
  { id: 'Vanilla', description: 'Official Minecraft', detail: 'Unmodified server software', icon: Box, color: '#87d7ad' },
  { id: 'Forge', description: 'Classic modding', detail: 'Forge mod ecosystem', icon: Package, color: '#f3ad79' },
  { id: 'NeoForge', description: 'Modern modding', detail: 'NeoForge mod ecosystem', icon: Sparkles, color: '#ed91ad' }
]
const steps = ['Server software', 'World setup', 'Review & install']

type JavaStatus = { major:number; ready:boolean; managed:boolean; canInstall:boolean }

export function CreateServerDialog({ close, act, onCreated }: {
  close: () => void
  act: (label: string, fn: () => Promise<YeekServer>) => Promise<YeekServer | undefined>
  onCreated: (server: YeekServer) => void
}) {
  const [step, setStep] = useState(0)
  const [software, setSoftware] = useState<Sw>('Paper')
  const [versions, setVersions] = useState<string[]>([])
  const [version, setVersion] = useState('')
  const [versionError, setVersionError] = useState('')
  const [retry, setRetry] = useState(0)
  const [name, setName] = useState('')
  const [initial, setInitial] = useState(2)
  const [maximum, setMaximum] = useState(4)
  const [eula, setEula] = useState(false)
  const [submitting, setSubmitting] = useState(false)
  const [java, setJava] = useState<JavaStatus|null>(null)
  const [javaError, setJavaError] = useState('')
  const [javaBusy, setJavaBusy] = useState(false)
  const [javaProgress, setJavaProgress] = useState<{message:string;percent:number|null}|null>(null)
  const [javaRetry, setJavaRetry] = useState(0)
  const heading = useRef<HTMLHeadingElement>(null)
  const dialog = useRef<HTMLElement>(null)
  useModalFocus(dialog)
  const selected = editions.find(e => e.id === software)!
  const nameValid = name.trim().length >= 2
  const memoryValid = Number.isInteger(initial) && Number.isInteger(maximum) && initial >= 1 && maximum >= initial && maximum <= 64

  useEffect(() => {
    let live = true
    setVersions([]); setVersion(''); setVersionError('')
    void window.yeekAPI.versions(software).then((rows: string[]) => {
      if (live) { setVersions(rows); setVersion(rows[0] || ''); if (!rows.length) setVersionError('No versions were returned.') }
    }).catch((error: unknown) => { if (live) setVersionError(String(error)) })
    return () => { live = false }
  }, [software, retry])
  useEffect(() => {
    let live = true
    setJava(null); setJavaError('')
    if (version) void window.yeekAPI.javaStatus(software, version)
      .then((status:JavaStatus) => { if (live) setJava(status) })
      .catch((error:unknown) => { if (live) setJavaError(String(error)) })
    return () => { live = false }
  }, [software, version, javaRetry])
  useEffect(() => window.yeekAPI.onEvent((event:{type:string;message:string;percent:number|null}) => {
    if (event.type === 'runtime-progress') setJavaProgress({message:event.message,percent:event.percent})
  }), [])
  const installJava = async () => {
    if (!version || javaBusy) return
    setJavaBusy(true); setJavaError(''); setJavaProgress({message:'Preparing Java download',percent:null})
    try { setJava(await window.yeekAPI.installJava(software,version)) }
    catch (error) { setJavaError(error instanceof Error ? error.message : String(error)) }
    finally { setJavaBusy(false); setJavaProgress(null) }
  }
  useEffect(() => { heading.current?.focus() }, [step])
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !submitting && !javaBusy) { event.stopPropagation(); close() }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [close, submitting, javaBusy])

  const install = async () => {
    if (!nameValid || !memoryValid || !version || !java?.ready || !eula || submitting) return
    setSubmitting(true)
    const result = await act('Installing ' + software + ' server', () => window.yeekAPI.createServer({
      name: name.trim(), software, minecraftVersion: version,
      initialMemory: initial, maxMemory: maximum, eulaAccepted: eula
    }))
    setSubmitting(false)
    if (result) onCreated(result)
  }

  return <div className="modal-backdrop wizard-backdrop">
    <section ref={dialog} className="server-wizard" role="dialog" aria-modal="true" aria-labelledby="wizard-title" tabIndex={-1} style={{ '--block-color': selected.color } as React.CSSProperties}>
      <aside className="wizard-rail">
        <div className="wizard-mark"><Server size={19}/> Server studio</div>
        <SoftwareModel software={software} color={selected.color}/>
        <div className="wizard-rail-copy"><span className="section-kicker">NEW SERVER</span><h2>{software}</h2><p>{selected.detail}</p></div>
        <ol className="wizard-steps">
          {steps.map((label, index) => <li key={label} aria-current={index === step ? 'step' : undefined} className={index === step ? 'current' : index < step ? 'complete' : ''}>
            <span>{index < step ? <Check size={16}/> : String(index + 1).padStart(2, '0')}</span>{label}
          </li>)}
        </ol>
      </aside>
      <div className="wizard-main">
        <div className="wizard-top"><span>CREATE SERVER <b> / </b> STEP {step + 1} OF 3</span><button className="mini-icon" aria-label="Close server wizard" disabled={submitting || javaBusy} onClick={close}><X size={19}/></button></div>
        <div className="wizard-body" key={step}>
          <h1 id="wizard-title" tabIndex={-1} ref={heading}>{step === 0 ? 'Choose your server engine' : step === 1 ? 'Configure your server' : 'Ready to install?'}</h1>
          <p className="wizard-intro">{step === 0 ? 'Choose the software that fits your world and the version your players use.' : step === 1 ? 'Give your server a name and set its Java memory allocation.' : 'Review the installation settings and accept the Minecraft EULA to continue.'}</p>
          {step === 0 && <>
            <div className="edition-grid">{editions.map(({ id, description, detail, color }) =>
              <button key={id} type="button" className={'edition-card ' + (software === id ? 'selected' : '')} style={{ '--edition-color': color } as React.CSSProperties} aria-pressed={software === id} onClick={() => setSoftware(id)}>
                <span className="edition-icon"><SoftwareGlyph software={id}/></span><span><b>{id}</b><small>{description}</small><em>{detail}</em></span>
                {software === id && <Check className="edition-check" size={16}/>}
              </button>)}</div>
            <label className="wizard-field">Minecraft version
              {versionError ? <span className="wizard-error"><CircleAlert size={16}/> <span role="alert">{versionError}</span> <button onClick={() => setRetry(n => n + 1)}><RefreshCw size={14}/> Retry</button></span> :
                versions.length ? <select value={version} onChange={e => { setJava(null); setJavaError(''); setVersion(e.target.value) }}>{versions.map(v => <option key={v}>{v}</option>)}</select> :
                <span className="wizard-loading" role="status"><LoaderCircle className="spin" size={16}/> Loading available versions</span>}
            </label>
          </>}
          {step === 1 && <>
            <label className="wizard-field">Server name<input autoFocus value={name} maxLength={48} onChange={e => setName(e.target.value)} placeholder="e.g. Survival Realm"/><small>Use at least two characters. You can rename it later.</small></label>
            <div className={'runtime-card '+(java?.ready?'runtime-ready':'')}>
              <div className="runtime-symbol"><Cpu size={21}/></div>
              <div className="runtime-copy" aria-live="polite"><b>{javaError ? 'Java runtime check failed' : java ? 'Java '+java.major+' runtime' : 'Checking Java runtime'}</b>
                <small>{javaBusy ? javaProgress?.message : javaError ? javaError : java?.ready ? (java.managed?'Managed by Yeek · Ready':'Installed on this PC · Ready') : java ? 'Required for '+software+' '+version : 'Scanning this PC for a compatible runtime.'}</small>
                {javaBusy && <div className="runtime-progress"><i style={{width:(javaProgress?.percent??20)+'%'}}/></div>}
              </div>
              {javaBusy ? <LoaderCircle className="spin" size={18}/> : javaError ? <button className="runtime-action" onClick={()=>setJavaRetry(n=>n+1)}><RefreshCw size={15}/> Retry</button> :
                java && !java.ready && (java.canInstall ? <button className="runtime-action" onClick={()=>void installJava()}><Download size={15}/> Install Java</button> : <small>Install Java {java.major} and set JAVA_HOME.</small>)}
            </div>
            <div className="memory-config"><div className="memory-heading"><MemoryStick size={20}/><b>Java memory</b><span>{maximum} GB maximum</span></div>
              <div className="wizard-field-grid">
                <label className="wizard-field">Initial RAM (GB)<input type="number" min={1} max={64} value={initial} onChange={e => setInitial(Number(e.target.value))}/></label>
                <label className="wizard-field">Maximum RAM (GB)<input type="number" min={initial} max={64} value={maximum} onChange={e => setMaximum(Number(e.target.value))}/></label>
              </div>
              <input aria-label="Maximum RAM in GB" type="range" min={1} max={32} value={Math.min(32, maximum)} onChange={e => setMaximum(Number(e.target.value))}/>
              <small>Maximum must be at least the initial allocation. Leave memory available for Windows.</small>
              {!memoryValid && <span className="wizard-error">Enter whole numbers from 1 to 64 GB, with maximum at least initial.</span>}
            </div>
          </>}
          {step === 2 && <>
            <div className="review-list">
              <div><Server size={19}/><span>Server name</span><b>{name}</b><button onClick={() => setStep(1)}>Edit</button></div>
              <div><Box size={19}/><span>Software</span><b>{software} · {version}</b><button onClick={() => setStep(0)}>Edit</button></div>
              <div><Cpu size={19}/><span>Java memory</span><b>{initial}–{maximum} GB</b><button onClick={() => setStep(1)}>Edit</button></div>
              <div><ShieldCheck size={19}/><span>Runtime</span><b>Java {java?.major} · Ready</b><button onClick={() => setStep(1)}>Edit</button></div>
            </div>
            <div className="review-note"><ShieldCheck size={20}/><p>Yeek will download the official server software. Installation requires internet access.</p></div>
            <label className="wizard-consent"><input type="checkbox" checked={eula} onChange={e => setEula(e.target.checked)}/><span>I have read and accept the <a href="https://www.minecraft.net/eula" target="_blank" rel="noreferrer">Minecraft EULA</a> for this server.</span></label>
          </>}
        </div>
        <footer className="wizard-footer">
          <button className="button secondary" disabled={submitting || javaBusy} onClick={() => step ? setStep(step - 1) : close()}>{step > 0 && <ArrowLeft size={16}/>} {step ? 'Back' : 'Cancel'}</button>
          {step < 2 ? <button className="button primary" disabled={step === 0 ? !version : !nameValid || !memoryValid || !java?.ready || javaBusy} onClick={() => setStep(step + 1)}>Continue <ArrowRight size={16}/></button> :
            <button className="button primary" disabled={!eula || !java?.ready || submitting} onClick={() => void install()}><Check size={16}/> Install server</button>}
        </footer>
      </div>
    </section>
  </div>
}
