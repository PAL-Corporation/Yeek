import { useState } from 'react'
import type { Sw } from './App'

type Point = [number, number, number]
type Face = { points: Point[]; color: string }
type XY = [number, number]

function extrude(faces: Face[], outline: XY[], back: number, front: number, color: string) {
  let area = 0
  outline.forEach(([x,y],i) => { const [a,b] = outline[(i+1)%outline.length]; area += x*b-a*y })
  const shape = area < 0 ? [...outline].reverse() : outline
  const f = shape.map(([x,y]) => [x,y,front] as Point)
  const b = shape.map(([x,y]) => [x,y,back] as Point)
  faces.push({points:f,color}, {points:[...b].reverse(),color})
  f.forEach((p,i) => { const j=(i+1)%f.length; faces.push({points:[p,b[i],b[j],f[j]],color}) })
}
function box(f: Face[], x:number,y:number,z:number, w:number,h:number,d:number,c:string) {
  extrude(f, [[x,y],[x+w,y],[x+w,y+h],[x,y+h]], z,z+d,c)
}
function cylinder(f:Face[], y:number, h:number, radius:number, color:string) {
  const ring = (height:number):Point[] => Array.from({length:12},(_,i) => {
    const a=-i*Math.PI/6; return [Math.cos(a)*radius,height,Math.sin(a)*radius]
  })
  const top=ring(y+h), bottom=ring(y)
  f.push({points:top,color},{points:[...bottom].reverse(),color})
  top.forEach((p,i) => {const j=(i+1)%top.length; f.push({points:[p,bottom[i],bottom[j],top[j]],color})})
}
function anvil(f:Face[], metal:string, edge:string) {
  box(f,-.88,-1.08,-.48,1.76,.22,.96,edge)
  box(f,-.62,-.86,-.37,1.24,.19,.74,metal)
  extrude(f,[[-.5,-.67],[.5,-.67],[.36,-.36],[.58,-.12],[.93,.06],[-.95,.06],[-.4,-.33]],-.34,.34,metal)
  extrude(f,[[-1.12,.05],[.62,.05],[1.43,.35],[1.48,.49],[-1.12,.49]],-.48,.48,metal)
  box(f,-1.08,.49,-.43,1.7,.12,.86,edge)
}
function makeModel(sw:Sw):Face[] {
  const f:Face[]=[]
  if(sw==='Paper') {
    for(let i=0;i<4;i++) {
      const z=-.42+i*.21, offset=(3-i)*.045
      extrude(f,[[-.78+offset,-.94],[.71+offset,-.94],[.71+offset,.55], [.34+offset,.98],[-.78+offset,.98]],z,z+.085,i===3?'#e8f1ff':'#89a9d6')
    }
    extrude(f,[[.32,.55],[.71,.55],[.32,.98]],.31,.34,'#a7c9f7')
    for(let i=0;i<4;i++) box(f,-.54,.37-i*.29,.33, .91-(i===3?.25:0),.035,.025,'#739aca')
  } else if(sw==='Fabric') {
    cylinder(f,-1,.18,.78,'#7453ad')
    cylinder(f,-.82,1.46,.48,'#b99afa')
    for(let i=0;i<9;i++) cylinder(f,-.76+i*.15,.045,.505,'#8058c9')
    cylinder(f,.64,.18,.78,'#d5baff')
    cylinder(f,.82,.08,.24,'#644399')
  } else if(sw==='Vanilla') {
    box(f,-.85,-.95,-.85,1.7,.68,1.7,'#806047')
    box(f,-.85,-.27,-.85,1.7,.25,1.7,'#66954f')
    box(f,-.85,-.02,-.85,1.7,.29,1.7,'#83b968')
    for(let i=0;i<5;i++) {
      box(f,-.72+i*.31,-.81+(i%2)*.18,.85,.17,.13,.012,i%2?'#ad8056':'#67452f')
      box(f,-.72+i*.31,.27,-.69+(i%3)*.5,.19,.012,.18,i%2?'#a6d389':'#659d4e')
    }
  } else if(sw==='Forge') {
    anvil(f,'#78828f','#adb6c0')
    box(f,-.45,-.84,.48,.9,.045,.02,'#f4a45b')
  } else {
    anvil(f,'#86516a','#c9829d')
    box(f,-.71,-.79,-.43,1.42,.08,.86,'#fa7f98')
    extrude(f,[[-.42,.65],[0,1.13],[.42,.65],[0,.48]],-.16,.17,'#ff91ad')
    box(f,-.27,.08,.48,.54,.14,.035,'#ffad77')
  }
  return f
}
function renderFaces(faces:Face[], yaw:number) {
  const a=yaw*Math.PI/180, c=Math.cos(a), s=Math.sin(a)
  const rotate=([x,y,z]:Point):Point => [x*c+z*s,y,-x*s+z*c]
  return faces.map(({points,color}) => {
    const p=points.map(rotate)
    const screen=p.map(([x,y,z]) => [110+x*38,85+(-.89*y+.46*z)*38])
    let area=0
    screen.forEach(([x,y],i) => {const [u,v]=screen[(i+1)%screen.length];area+=x*v-u*y})
    const u=p[1].map((n,i)=>n-p[0][i]), v=p[2].map((n,i)=>n-p[0][i])
    const normal=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]]
    const length=Math.hypot(...normal)||1
    const light=Math.max(.48,Math.min(1.18,.76+(-.32*normal[0]+.68*normal[1]+.3*normal[2])/length*.4))
    const rgb=[1,3,5].map(i=>Math.min(255,Math.round(parseInt(color.slice(i,i+2),16)*light)))
    return {screen,area,depth:p.reduce((sum,[,y,z])=>sum+.46*y+.89*z,0)/p.length,fill:'rgb('+rgb.join(',')+')'}
  }).filter(f=>f.area<-.01).sort((a,b)=>a.depth-b.depth)
}
export function SoftwareModel({software,color}:{software:Sw;color:string}) {
  const [tilt,setTilt]=useState(0)
  return <div className="model-stage" style={{'--block-color':color} as React.CSSProperties} aria-hidden="true"
    onPointerMove={e=>{const r=e.currentTarget.getBoundingClientRect();setTilt(((e.clientX-r.left)/r.width-.5)*24)}}
    onPointerLeave={()=>setTilt(0)}>
    <div className="model-orbit"/><div className="model-shadow"/>
    <svg key={software} className="model-art" viewBox="0 0 220 160">
      {renderFaces(makeModel(software),32+tilt).map((face,i)=><polygon key={i} points={face.screen.map(p=>p.join(',')).join(' ')} fill={face.fill} stroke={face.fill} strokeWidth=".55" strokeLinejoin="round"/>)}
    </svg>
  </div>
}
export function SoftwareGlyph({software}:{software:Sw}) {
  return <svg className="software-glyph" viewBox="26 12 170 137" aria-hidden="true">
    {renderFaces(makeModel(software),32).map((face,i)=><polygon key={i} points={face.screen.map(p=>p.join(',')).join(' ')} fill={face.fill} stroke={face.fill} strokeWidth=".55" strokeLinejoin="round"/>)}
  </svg>
}
