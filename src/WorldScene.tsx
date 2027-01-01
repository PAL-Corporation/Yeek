import { useId } from 'react'

// An original isometric illustration for the workspace.
export function WorldScene({ className = '' }: { className?: string }) {
  const id = useId().replace(/:/g, '')
  const paint = (name:string) => 'url(#'+id+'-'+name+')'
  const block = (x:number,y:number,w:number,d:number,h:number,colors:string[],key:string) =>
    <g key={key} transform={`translate(${x} ${y})`}>
      <path d={`M0 0 L${w} ${w/2} L${w-d} ${(w+d)/2} L${-d} ${d/2}Z`} fill={colors[0]} stroke="#ffffff38" strokeWidth="1.2"/>
      <path d={`M${-d} ${d/2} L${w-d} ${(w+d)/2} v${h} L${-d} ${d/2+h}Z`} fill={colors[1]} stroke="#ffffff19"/>
      <path d={`M${w} ${w/2} L${w-d} ${(w+d)/2} v${h} L${w} ${w/2+h}Z`} fill={colors[2]} stroke="#ffffff19"/>
    </g>
  const deck=['#81bde2','#365779','#253b60'], stone=['#7189bf','#45558b','#303968']
  return <svg className={'world-scene '+className} viewBox="0 0 440 320" aria-hidden="true">
    <defs>
      <radialGradient id={id+'-halo'}><stop stopColor="#6d79ff" stopOpacity=".48"/><stop offset="1" stopColor="#655dff" stopOpacity="0"/></radialGradient>
      <linearGradient id={id+'-glass'} x2="1" y2="1"><stop stopColor="#a1f5ff"/><stop offset=".48" stopColor="#55c8ed"/><stop offset="1" stopColor="#5278db"/></linearGradient>
      <linearGradient id={id+'-core'} x2="1" y2="1"><stop stopColor="#ffe6a1"/><stop offset="1" stopColor="#ff799a"/></linearGradient>
      <filter id={id+'-blur'}><feGaussianBlur stdDeviation="6"/></filter>
    </defs>
    <ellipse cx="240" cy="142" rx="210" ry="140" fill={paint('halo')}/>
    <g className="scene-orbit" fill="none" stroke="#a7baff" strokeOpacity=".27">
      <ellipse cx="231" cy="160" rx="185" ry="75" transform="rotate(-9 231 160)" strokeDasharray="3 7"/>
      <path d="M43 182 Q200 239 414 143" stroke="#79d9ee" strokeOpacity=".34"/>
    </g>
    <g className="scene-sparkles" fill="#aeeeff">
      <path d="M63 66 l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2Z"/>
      <path d="M369 42 l2 5 5 2 -5 2 -2 5 -2 -5 -5 -2 5 -2Z"/>
      <circle cx="397" cy="101" r="2.5"/><circle cx="102" cy="44" r="2"/><circle cx="342" cy="232" r="2"/>
    </g>
    <ellipse cx="227" cy="246" rx="126" ry="17" fill="#0b1026" opacity=".65" filter={paint('blur')}/>
    <g className="scene-platform">
      {block(235,168,118,112,20,stone,'base')}
      {block(235,161,115,109,8,deck,'deck')}
      <path d="M131 224 l42 21 M183 250 l33 16 M248 266 l39 -20" fill="none" stroke="#88e5ff" strokeWidth="2" opacity=".8"/>
      {block(235,146,73,69,11,['#a3d8eb','#4e7f9a','#365574'],'plinth')}
      <g className="scene-tower">
        {block(235,55,52,51,89,['#bcecff','#5c91b6','#3f5b9d'],'tower')}
        <path d="M185 90 l48 24 v13 l-48 -24Z M185 112 l48 24 v13 l-48 -24Z M185 134 l48 24 v10 l-48 -24Z" fill="#243d72" stroke="#a1d7ff55"/>
        <path d="M194 100 l23 11 M194 121 l23 11 M194 143 l23 11" stroke="#70e5ed" strokeWidth="3" strokeLinecap="round"/>
        <path d="M240 113 l39 -20 v13 l-39 20Z M240 135 l39 -20 v13 l-39 20Z" fill="#314678" stroke="#9dcaff45"/>
        <path d="M247 116 l23 -12 M247 138 l23 -12" stroke="#b69dff" strokeWidth="3" strokeLinecap="round"/>
        {block(235,49,54,53,8,['#a2eaff','#598fba','#4969a1'],'roof')}
        <path d="M235 51 l25 12 -25 13 -25 -13Z" fill={paint('glass')} stroke="#daf7ff" strokeWidth="1.5"/>
      </g>
      <g className="scene-bot">
        {block(156,154,32,30,32,['#b4e9fa','#558cae','#405d96'],'bot')}
        <path d="M128 173 l25 13 v11 l-25 -13Z" fill="#24396a"/>
        <circle cx="137" cy="180" r="2.5" fill="#8ff5e6"/>
      </g>
      <g className="scene-core">
        {block(311,157,25,24,25,['#ffcd9e','#c76d82','#8c4b78'],'core')}
        <path d="M311 130 l12 15 -12 8 -11 -9Z" fill={paint('core')} stroke="#ffe4bd"/>
      </g>
    </g>
    <g className="scene-float">
      {block(105,103,12,11,13,['#a4e9ff','#5b87ca','#455ca8'],'sat1')}
      {block(350,103,13,12,13,['#e8baff','#9369d4','#6651a6'],'sat2')}
    </g>
  </svg>
}
