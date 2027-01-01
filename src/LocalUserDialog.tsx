import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, Plus, UserRound, X } from 'lucide-react'
import { sameProfile, validProfileName } from './localProfiles'
import { useModalFocus } from './useModalFocus'

export function LocalUserDialog({ profiles, active, close, select, create }: {
  profiles: string[]
  active: string
  close: () => void
  select: (name: string) => void
  create: (name: string) => void
}) {
  const [creating, setCreating] = useState(false)
  const [name, setName] = useState('')
  const dialog = useRef<HTMLElement>(null)
  const first = useRef<HTMLButtonElement>(null)
  const input = useRef<HTMLInputElement>(null)
  useModalFocus(dialog)
  useEffect(() => {
    if (creating) input.current?.focus()
    else first.current?.focus()
  }, [creating])
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.stopPropagation(); close() }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [close])
  const duplicate = profiles.some(p => sameProfile(p, name.trim()))
  const valid = validProfileName(name.trim()) && !duplicate
  return <div className="modal-backdrop user-dialog-backdrop" onClick={close}>
    <section ref={dialog} className="modal local-user-dialog" role="dialog" aria-modal="true" aria-labelledby="local-user-title" onClick={e => e.stopPropagation()}>
      <button className="modal-close" aria-label="Close local users" onClick={close}><X size={18}/></button>
      <div className="section-kicker">LOCAL PROFILES</div>
      <h2 id="local-user-title"><UserRound size={21}/> {creating ? 'Create local user' : 'Switch local users'}</h2>
      {creating ? <form onSubmit={e => { e.preventDefault(); if (valid) create(name.trim()) }}>
        <p>Create a display name saved on this device.</p>
        <label className="wizard-field" htmlFor="new-local-user">Display name
          <input ref={input} id="new-local-user" value={name} maxLength={16} onChange={e => setName(e.target.value)} aria-describedby="new-user-help"/>
        </label>
        <small id="new-user-help" role={duplicate ? 'alert' : undefined}>{duplicate ? 'A local user with this name already exists.' : 'Use 3–16 letters, numbers or underscores.'}</small>
        <div className="modal-actions">
          <button type="button" className="button secondary" onClick={() => { setCreating(false); setName('') }}><ArrowLeft size={16}/> Back</button>
          <button className="button primary" disabled={!valid}><Plus size={16}/> Create and switch</button>
        </div>
      </form> : <>
        <p>Choose a saved user for this workspace.</p>
        <div className="local-user-list">
          {profiles.map((profile, index) => <button ref={index === 0 ? first : undefined} key={profile} className="local-user-row" onClick={() => select(profile)}>
            <span className="local-user-avatar">{profile[0].toUpperCase()}</span>
            <b>{profile}</b>
            {sameProfile(profile, active) && <span className="local-user-current"><Check size={15}/> Current</span>}
          </button>)}
        </div>
        <button className="button primary local-user-create" onClick={() => setCreating(true)}><Plus size={16}/> Create new user</button>
      </>}
    </section>
  </div>
}
