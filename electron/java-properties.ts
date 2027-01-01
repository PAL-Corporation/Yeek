// Java .properties logical lines retain their original text until edited.
type Entry={raw:string;key?:string;value?:string}
function decode(value:string):string {
  return value.replace(/\\(u[0-9a-fA-F]{4}|.)/g,(_,escape:string)=>{
    if(escape[0]==='u'&&escape.length===5)return String.fromCharCode(parseInt(escape.slice(1),16))
    return ({t:'\t',n:'\n',r:'\r',f:'\f'} as Record<string,string>)[escape]??escape
  })
}
function entries(text:string):Entry[] {
  const lines=text.split(/\r?\n/),result:Entry[]=[]
  for(let i=0;i<lines.length;i++){
    let raw=lines[i],logical=raw
    if(/^\s*[#!]/.test(raw)||!raw.trim()){result.push({raw});continue}
    while((logical.match(/\\+$/)?.[0].length||0)%2===1&&i+1<lines.length){
      logical=logical.slice(0,-1)+lines[++i].replace(/^[ \t\f]+/,'')
      raw+='\n'+lines[i]
    }
    logical=logical.replace(/^[ \t\f]+/,'')
    let end=0,escaped=false
    for(;end<logical.length;end++){
      const c=logical[end]
      if(!escaped&&/[=: \t\f]/.test(c))break
      if(c==='\\'&&!escaped)escaped=true;else escaped=false
    }
    let start=end
    while(/[ \t\f]/.test(logical[start]||'\0'))start++
    if(logical[start]==='='||logical[start]===':')start++
    while(/[ \t\f]/.test(logical[start]||'\0'))start++
    result.push({raw,key:decode(logical.slice(0,end)),value:decode(logical.slice(start))})
  }
  return result
}
export function parseProperties(text:string):Record<string,string>{
  const result:Record<string,string>=Object.create(null)
  for(const item of entries(text))if(item.key!==undefined)result[item.key]=item.value||''
  return result
}
export function updateProperty(text:string,key:string,value:string):string{
  const newline=text.includes('\r\n')?'\r\n':'\n',items=entries(text),out:string[]=[]
  const encoded=value.replace(/\\/g,'\\\\').replace(/\n/g,'\\n').replace(/\r/g,'\\r').replace(/\t/g,'\\t').replace(/\f/g,'\\f').replace(/^ /,'\\ ')
  let found=false
  for(const item of items){
    if(item.key===key){if(!found)out.push(key+'='+encoded);found=true}
    else out.push(item.raw.replace(/\n/g,newline))
  }
  if(!found){if(out.at(-1)==='')out.pop();out.push(key+'='+encoded,'')}
  return out.join(newline)
}
