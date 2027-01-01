import { useId } from 'react'

type Kind = 'servers'|'running'|'installed'|'create'|'library'|'discover'|'backups'
const colors:Record<Kind,[string,string,string]> = {
  servers:['#9deaff','#45a9e8','#2863aa'], running:['#b2ffbc','#59c77b','#287b55'],
  installed:['#e3b9ff','#ae76f1','#7046b8'], create:['#9deaff','#45a9e8','#2863aa'],
  library:['#e3b9ff','#ae76f1','#7046b8'], discover:['#ffdda1','#f39a55','#b9643d'],
  backups:['#b2ffbc','#59c77b','#287b55']
}
export function StudioIcon({kind}:{kind:Kind}) {
  const id=useId().replace(/:/g,''), [light,mid,dark]=colors[kind]
  const face='url(#'+id+')'
  return <svg className="studio-icon" viewBox="0 0 48 48" aria-hidden="true" strokeLinejoin="round">
    <defs><linearGradient id={id} x1="0" y1="0" x2=".85" y2="1"><stop stopColor={light}/><stop offset=".42" stopColor={mid}/><stop offset="1" stopColor={dark}/></linearGradient></defs>
    {(kind==='servers'||kind==='library')&&<g fill={face} stroke={light} strokeWidth="1.7">
      <rect x="5" y="7" width="38" height="12" rx="4"/><rect x="5" y="21" width="38" height="12" rx="4"/>
      {kind==='library'&&<rect x="5" y="35" width="38" height="9" rx="3"/>}
      <path d="M12 13h4m5 0h14M12 27h4m5 0h14" fill="none" stroke={dark} strokeWidth="2.7" strokeLinecap="round"/>
    </g>}
    {kind==='running'&&<g><rect x="4" y="4" width="40" height="40" rx="12" fill={face}/><path d="M8 26h8l4-13 6 23 5-14 3 4h6" fill="none" stroke={light} strokeWidth="3" strokeLinecap="round"/></g>}
    {kind==='installed'&&<g><path d="M24 3 42 9v13c0 11-8 18-18 23C14 40 6 33 6 22V9Z" fill={face} stroke={light} strokeWidth="2"/><path d="m16 23 6 6 11-13" fill="none" stroke={light} strokeWidth="3.5" strokeLinecap="round"/></g>}
    {(kind==='create'||kind==='discover')&&<g stroke={light} strokeWidth="1.8">
      <path d="m5 14 19-10 19 10-19 11Z" fill={light}/><path d="m5 14 19 11v20L5 34Z" fill={face}/><path d="m24 25 19-11v20L24 45Z" fill={dark}/>
      {kind==='discover'?<path d="m15 9 19 11v9l-5 3v-9L10 12Z" fill={mid}/>:<path d="m10 18 10 6v14l-10-6Zm18 9 11-7v12l-11 7Z" fill="none" opacity=".65"/>}
    </g>}
    {kind==='backups'&&<g><path d="M12 37a9 9 0 0 1-2-18 13 13 0 0 1 25-3 10 10 0 0 1 1 21Z" fill={face} stroke={light} strokeWidth="2"/><path d="M24 33V17m-7 7 7-7 7 7" fill="none" stroke={light} strokeWidth="3" strokeLinecap="round"/></g>}
  </svg>
}
