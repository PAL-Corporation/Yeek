'use strict'
const crypto=require('node:crypto'), fs=require('node:fs'), path=require('node:path')
const {execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..')
const publicPath=path.join(root,'continuation','public-key.pem')
const currentPath=path.join(root,'continuation','current.enc.json')
const aad=Buffer.from('Yeek continuation v1')
const encode=b=>Buffer.from(b).toString('base64url')
const decode=s=>Buffer.from(s,'base64url')
function derive(privateKey,publicKey,salt){
  const shared=crypto.diffieHellman({privateKey,publicKey})
  return Buffer.from(crypto.hkdfSync('sha256',shared,salt,aad,32))
}
function seal(value){
  const recipient=crypto.createPublicKey(fs.readFileSync(publicPath))
  const ephemeral=crypto.generateKeyPairSync('x25519')
  const salt=crypto.randomBytes(32),iv=crypto.randomBytes(12)
  const cipher=crypto.createCipheriv('aes-256-gcm',derive(ephemeral.privateKey,recipient,salt),iv)
  cipher.setAAD(aad)
  const ciphertext=Buffer.concat([cipher.update(JSON.stringify(value),'utf8'),cipher.final()])
  return {schema:1,ephemeral:encode(ephemeral.publicKey.export({type:'spki',format:'der'})),
    salt:encode(salt),iv:encode(iv),tag:encode(cipher.getAuthTag()),ciphertext:encode(ciphertext)}
}
function open(envelope,key){
  if(envelope.schema!==1)throw new Error('Unsupported continuation format.')
  const privateKey=crypto.createPrivateKey({key:decode(key),type:'pkcs8',format:'der'})
  const ephemeral=crypto.createPublicKey({key:decode(envelope.ephemeral),type:'spki',format:'der'})
  const decipher=crypto.createDecipheriv('aes-256-gcm',derive(privateKey,ephemeral,decode(envelope.salt)),decode(envelope.iv))
  decipher.setAAD(aad);decipher.setAuthTag(decode(envelope.tag))
  return JSON.parse(Buffer.concat([decipher.update(decode(envelope.ciphertext)),decipher.final()]).toString('utf8'))
}
function git(args){return execFileSync('git',args,{cwd:root,encoding:'utf8',maxBuffer:1024*1024}).trim()}
function write(file,value){fs.writeFileSync(file,JSON.stringify(value,null,2)+'\n','utf8')}
async function main(){
  const [command,input,output]=process.argv.slice(2)
  if(command==='keygen'){
    if(!input)throw new Error('Provide a private key path outside the repository.')
    const dest=path.resolve(input),rel=path.relative(root,dest)
    if(!rel.startsWith('..'+path.sep)||fs.existsSync(publicPath)||fs.existsSync(dest))throw new Error('Use a new private key path outside the repository. Existing keys are never overwritten.')
    const keys=crypto.generateKeyPairSync('x25519')
    fs.mkdirSync(path.dirname(publicPath),{recursive:true})
    fs.writeFileSync(dest,encode(keys.privateKey.export({type:'pkcs8',format:'der'}))+'\n',{mode:0o600,flag:'wx'})
    fs.writeFileSync(publicPath,keys.publicKey.export({type:'spki',format:'pem'}),{flag:'wx'})
    return
  }
  if(command==='seal'){
    if(!input||!output)throw new Error('Usage: seal <private text file> <encrypted output>')
    write(output,seal({kind:'handoff',text:fs.readFileSync(input,'utf8')}));return
  }
  if(command==='open'){
    if(!input)throw new Error('Usage: open <encrypted file> with private key on stdin.')
    let stdin='';for await(const chunk of process.stdin)stdin+=chunk
    const key=(process.env.YEEK_CONTINUATION_KEY||stdin).trim()
    if(!key)throw new Error('Private continuation key required on stdin.')
    const value=open(JSON.parse(fs.readFileSync(input,'utf8')),key)
    if(value.kind==='build'&&value.handoff)value.handoff=open(value.handoff,key)
    process.stdout.write(JSON.stringify(value,null,2)+'\n');return
  }
  if(command==='report'){
    if(!input)throw new Error('Provide an encrypted report output path.')
    let changes
    try{changes=git(['diff','--name-status','HEAD^','HEAD'])}catch{changes=git(['diff-tree','--root','--no-commit-id','--name-status','-r','HEAD'])}
    const pkg=JSON.parse(fs.readFileSync(path.join(root,'package.json'),'utf8'))
    write(input,seal({kind:'build',commit:git(['rev-parse','HEAD']),version:pkg.version,
      message:git(['log','-1','--format=%B']),changes,run:process.env.GITHUB_RUN_ID||null,
      status:process.env.YEEK_BUILD_STATUS||'local',createdAt:new Date().toISOString(),
      handoff:JSON.parse(fs.readFileSync(currentPath,'utf8'))}));return
  }
  throw new Error('Commands are keygen, seal, open and report.')
}
main().catch(error=>{console.error(error.message);process.exitCode=1})
