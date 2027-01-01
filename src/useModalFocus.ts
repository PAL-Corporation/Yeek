import { useEffect, useRef, type RefObject } from 'react'

export function useModalFocus(ref:RefObject<HTMLElement>, open=true) {
  useEffect(()=>{
    if(!open)return
    const dialog=ref.current
    if(!dialog)return
    const previous=document.activeElement as HTMLElement|null
    const background:HTMLElement[]=[]
    let layer:HTMLElement=dialog
    while(layer.parentElement){
      const parent=layer.parentElement
      for(const child of Array.from(parent.children))if(child!==layer&&child instanceof HTMLElement&&!child.contains(dialog))background.push(child)
      if(parent.classList.contains('app-shell'))break
      layer=parent
    }
    const prior=background.map(el=>el.inert)
    background.forEach(el=>{el.inert=true})
    const focusable=()=>Array.from(dialog.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])')).filter(el=>el.getClientRects().length>0)
    const key=(event:KeyboardEvent)=>{
      if(event.key!=='Tab')return
      const items=focusable()
      if(!items.length){event.preventDefault();dialog.focus();return}
      const current=items.indexOf(document.activeElement as HTMLElement)
      const next=event.shiftKey?(current<=0?items.length-1:current-1):(current<0||current===items.length-1?0:current+1)
      event.preventDefault()
      items[next].focus()
    }
    document.addEventListener('keydown',key)
    ;(focusable()[0]||dialog).focus()
    return()=>{document.removeEventListener('keydown',key);background.forEach((el,i)=>{el.inert=prior[i]});if(previous?.isConnected)previous.focus()}
  },[ref,open])
}
