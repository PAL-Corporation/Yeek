'use strict'
const assert=require('node:assert/strict'),fs=require('node:fs'),os=require('node:os'),path=require('node:path')
const {spawnSync}=require('node:child_process')
const temp=fs.mkdtempSync(path.join(os.tmpdir(),'yeek-crypto-test-'))
const repo=path.join(temp,'repo'),script=path.join(repo,'scripts','continuation.cjs'),key=path.join(temp,'key')
function run(args,input=''){
  return spawnSync(process.execPath,[script,...args],{cwd:repo,input,encoding:'utf8',env:{...process.env,YEEK_CONTINUATION_KEY:''}})
}
try{
  fs.mkdirSync(path.dirname(script),{recursive:true})
  fs.copyFileSync(path.join(__dirname,'..','scripts','continuation.cjs'),script)
  assert.equal(run(['keygen',key]).status,0)
  const plain=path.join(temp,'plain'),sealed=path.join(repo,'continuation','current.enc.json')
  fs.writeFileSync(plain,'Private handoff test')
  assert.equal(run(['seal',plain,sealed]).status,0)
  assert.ok(!fs.readFileSync(sealed,'utf8').includes('Private handoff test'))
  const secret=fs.readFileSync(key,'utf8'),result=run(['open',sealed],secret)
  assert.equal(result.status,0);assert.equal(JSON.parse(result.stdout).text,'Private handoff test')
  assert.notEqual(run(['open',sealed],'invalid-key').status,0)
  const altered=JSON.parse(fs.readFileSync(sealed,'utf8'))
  altered.ciphertext=(altered.ciphertext[0]==='A'?'B':'A')+altered.ciphertext.slice(1)
  fs.writeFileSync(sealed,JSON.stringify(altered))
  assert.notEqual(run(['open',sealed],secret).status,0)
  console.log('Continuation encryption, decryption and tamper checks passed.')
}finally{fs.rmSync(temp,{recursive:true,force:true})}
