import { useEffect, useRef, type RefObject } from 'react'

export function useModalFocus(ref:RefObject<HTMLElement>) {
  useEffect(()=>{
    const dialog=ref.current
    if(!dialog)return
    const previous=document.activeElement as HTMLElement|null
    const background=Array.from(document.querySelectorAll<HTMLElement>('.app-shell > .sidebar, .app-shell > .main-area'))
    const prior=background.map(el=>el.inert)
    background.forEach(el=>{el.inert=true})
    const focusable=()=>Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')).filter(el=>el.getClientRects().length>0)
    const key=(event:KeyboardEvent)=>{
      if(event.key!=='Tab')return
      const items=focusable(),first=items[0],last=items.at(-1)
      if(!first||!last){event.preventDefault();dialog.focus();return}
      if(event.shiftKey&&(document.activeElement===first||!dialog.contains(document.activeElement))){event.preventDefault();last.focus()}
      else if(!event.shiftKey&&(document.activeElement===last||!dialog.contains(document.activeElement))){event.preventDefault();first.focus()}
    }
    document.addEventListener('keydown',key)
    return()=>{document.removeEventListener('keydown',key);background.forEach((el,i)=>{el.inert=prior[i]});if(previous?.isConnected)previous.focus()}
  },[ref])
}
