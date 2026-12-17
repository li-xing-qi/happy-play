// Run from a reviewed checkout. No network downloads or shell commands.
const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')
const {createHash,randomUUID}=require('node:crypto')
// Files changed since 1373228. Only replace verified originals, never local edits.
const previous={
  'SKILL.md':'39815fc15d41af81ff858a6050d26c8c5e2ab1bd27995c5cf6971c6528bd1efa',
  'scripts/play.js':'89e8b9cb6e218423512539fb81cb025b55cbaa9e931c5ffaab30ff96c8d294e8',
  'scripts/bridge.js':'428b44ac0c43714f7262cb035726738a6fc319e985bcb2cddabc59150e342284',
  'references/protocol.md':'07fd72535b198a6117676063ed6e64a52e1eb13c3723688a76af7c8a25be9cc2'
}
const hash=data=>createHash('sha256').update(data.toString('utf8').replaceAll('\r\n','\n')).digest('hex')
const release05={
  'SKILL.md':'327a8d51bdb55263d6fcb7565ad07e086d3ccb6e802754bd17df90abe967c6f4',
  'scripts/build.js':'df413e01b0c9d8eb5946d8f1f0a877e8d709ed5ae6bc14b14a7f12c31776410a',
  'references/art-guide.md':'4826b30cdb8c78516133d4d818ba8ccbdaae3f35d3966d499bd7bbe52f52c29d'
}
const release04={
  'SKILL.md':'f4c3bf589a7f8d3bf5c47d00271c3192d7dd333f1cb4f8311d0c495c6f00d48d',
  'scripts/play.js':'10eb9cc2d7d097707544461c714b543b4b37bd142b9bc89dfc108951c7759bd3',
  'scripts/bridge.js':'4d245042fc7818f9193625aed3b07018ca4be222061de3cacc98ec336598f8ff',
  'references/protocol.md':'7da7759dfa2f5c87a67acfdd54cf09d29ba6985f2d67f2d760926560399d45a0',
  'sdk/game.js':'b67c91668491889a2832f928792d133e97b1e82dd770a134124a489ab1dbd087',
  'game.html':'05035bab737dfb6d2397f26051eb961f73bc5e99ae1abfb91b3bea3442c449da',
  'examples/orbit.html':'6c9d6e93dcc48a40e876172d0ea17429d028350006962f9fa5144c6d4cb6bca3',
  'scripts/build.js':'0d7065083bfc3fb16ef858ce0db7f08e7cf093e92d129528f09b3cbc7ca0a841'
}
const waitRelease={
  'sdk/game.js':'095c19b8746752f50d8a6ad753441afa61c96d1989650af0293eef9162656d5e',
  'game.html':'98b5dbf8e16d5f758d06c80d77b67ff981ea58e869980503ae5136e1820f51ef',
  'SKILL.md':'27fa3cb014286f71b43ad9debaf5c0df499c51204ad530691b07e204efd7f281',
  'scripts/play.js':'7f495669e72427910ec3682833901ef151aab77083906028edb4c25c0cfb67b3',
  'scripts/bridge.js':'ff66c503540eaa9da4ba295175d7eeaff7ea01a10708384d75635f37f86cce13',
  'references/protocol.md':'6a82d5778758597cd91d359f58d28cf46ca8c2bb6d51b24bb67640d9d7a01737'
}
const {execFileSync}=require('node:child_process')
const release051={
  'SKILL.md':'bdcd49fcfb0878a045d21fb7a91ac369a5bdb3ba349298ae85e3dd76ab3582e3',
  'scripts/build.js':'5be542e9fb199e829b2507d37bcb51cda4b201ee8e456e4deb175eea41d23fe2',
  'scripts/play.js':'0383e9a5f542d199827d0e3d8eb3ddca953e01729f59a913f8599198e6e829e9',
  'scripts/bridge.js':'b4dd04e600236feedef1651f41a69ca86f019a8aab25bfc4c0bf67f997ddc7aa'
}
const client=require('./mcp-client')
const root=path.resolve(__dirname,'..')
const release060={"SKILL.md": "51846c491f14f05027406cef8bac3a4bc3fef2f07cd462d46244e80b6215abf3", "scripts/play.js": "6f320d195205e05d96ffc73a63bfe5640b25cb3c0e331927441270d4e2cac2df"}
const release070={
  'scripts/build.js':'89893b687403193fc25740d458d08c52f8d83bf51aeff8a37f72554e7af1283f',
  'scripts/live-build.cjs':'a3df0690a9c3c217e808ca90a0ae20562dc0ef2a4e142a352addf03a1cec688c',
  'examples/collector.html':'5c889879026e2a27f9efb82a52e99c76032be46f8dad965cd3f1100338bfe1fe',
  'scripts/play.js':'65913b2bde83c119bd26b5649a1113fc18d2b24c78ab5510499831a20f1182ad',
  'scripts/bridge.js':'11060d4f75068acecd383aeaa6262d920f152f963f74a3245eb33277330f47da',
  'sdk/game.js':'d096ee75de52b9cce63702843ab485389a872eff04751da4b8c222daa6a6f6ca',
  'sdk/live.js':'0c96c211752b02bc139d2fadfa02d0a5c6557c228cc098daf692e4be7a1bf9fa',
  'examples/word-duel.html':'09ea065405e44d0d16bb8c95ee625f8d630af6c9854d1f36a5f71b4c52042c0b',
  'game.html':'1190a52db6217e25d1bc6a26675c05964d7e3578b29ab5c2f52afa1017a0d337',
  'collector.html':'bee2f797a50f7ffaff5dd1c7a9872ce42eb2f750b2b46f419c5661bab2a0cc76',
  'word-duel.html':'b976a46aaaeac536843112ca1d4549826c1482070c67f726fcd83fe49f0f9b66',
  'references/protocol.md':'a70e39ce146a2048a09c0564b5b4fc58ec8ebece836dabc3ac08939d3b779437',
  'references/live.md':'86be98124378ff0e15c93a9923c8e65afd8d2a29e2c313c30e73a2467e79dcd5',
}
const portable=root
const native=path.join(root,'dist/HappyPlay-DSH')
const extras=['examples/word-duel.html','word-duel.html','references/art-guide.md','references/recipes.md']
extras.push('scripts/live-build.cjs','sdk/live.js','sdk/pilot.cjs','references/live.md',
  'examples/collector.html','examples/collector.pilot.json','collector.html',
  'examples/poop-brawl.html','examples/poop-brawl.pilot.json','poop-brawl.html',
  'examples/star-duel.html','star-duel.html')
extras.push('scripts/art.cjs','references/gallery.html','references/assets.json','references/assets/README.md')
for(const file of Object.keys(require('./art.cjs').catalog)){
  if(!/^[\w-]+\.(png|webp)$/.test(file))throw Error('Invalid image name')
  extras.push('references/assets/'+file)
}
const skill=[...extras,'SKILL.md','agents/openai.yaml','scripts/play.js','scripts/build.js','scripts/bridge.js',
  'sdk/game.js','references/protocol.md','examples/orbit.html','game.html']

function installSkill(parent){
  if(!parent||!path.isAbsolute(parent))throw Error('Expected an absolute skills directory')
  const target=path.join(parent,'happy-play')
  const files=new Map(skill.map(name=>[name,fs.readFileSync(path.join(root,name))]))
  files.set('package.json',Buffer.from('{"private":true,"type":"commonjs"}\n'))
  fs.mkdirSync(parent,{recursive:true})
  if(fs.existsSync(target)){
    const updates=[]
    if(fs.lstatSync(target).isSymbolicLink())throw Error('Refusing linked destination')
    for(const [name,data] of files){
      const file=path.join(target,name)
      for(let p=path.dirname(file);p!==target;p=path.dirname(p)){
        if(fs.existsSync(p)&&fs.lstatSync(p).isSymbolicLink())throw Error('Linked directory: '+p)
      }
      if((extras.includes(name)||name==='package.json')&&!fs.existsSync(file)&&process.argv.includes('--update')&&
        !fs.lstatSync(file,{throwIfNoEntry:false})){
        updates.push({file,data});continue
      }
      if(!fs.existsSync(file)||fs.lstatSync(file).isSymbolicLink()||
          fs.lstatSync(path.dirname(file)).isSymbolicLink())throw Error('Missing or linked file: '+name)
      const original=fs.readFileSync(file)
      if(/\.(png|webp)$/.test(name)){
        if(!original.equals(data))throw Error('Local image preserved: '+name)
        continue
      }
      const current=hash(original)
      if(current===hash(data))continue
      if(!process.argv.includes('--update')||![previous,waitRelease,release04,release05,release051,release060,release070].some(version=>version[name]===current))
        throw Error('Different installation exists. Preserved '+target+' ('+name+')')
      updates.push({file,data})
    }
    for(const {file,data} of updates){
      fs.mkdirSync(path.dirname(file),{recursive:true})
      const tmp=file+'.'+randomUUID()
      fs.writeFileSync(tmp,data,{flag:'wx'})
      fs.renameSync(tmp,file)
    }
    return {target,changed:updates.length>0}
  }
  const stage=fs.mkdtempSync(path.join(parent,'.happy-play-stage-'))
  try{
    for(const [name,data] of files){
      const dest=path.join(stage,name)
      fs.mkdirSync(path.dirname(dest),{recursive:true})
      fs.writeFileSync(dest,data,{flag:'wx'})
    }
    execFileSync(process.execPath,['--check',path.join(stage,'scripts/play.js')])
    execFileSync(process.execPath,[path.join(stage,'scripts/build.js'),path.join(stage,'examples/orbit.html'),path.join(stage,'probe.html')])
    fs.unlinkSync(path.join(stage,'probe.html'))
    fs.renameSync(stage,target)
  }catch(err){
    fs.rmSync(stage,{recursive:true,force:true})
    throw err
  }
  return {target,changed:true}
}

async function main(){
  const [major,minor]=process.versions.node.split('.').map(Number)
  if(major<20||major===20&&minor<3)throw Error('HappyPlay requires Node.js 20.3+')
  const mode=process.argv[2]||'check'
  if(!['check','codex','skill','dsh','mcp'].includes(mode))throw Error('check | codex | skill <absolute skills directory> | dsh | mcp')
  const c=client(portable)
  const timeout=setTimeout(()=>{console.error('MCP check timed out');process.exit(1)},15000)
  try{
    await c.initialize()
    const result=await c.invoke({op:'check'})
    console.log(JSON.stringify({preflight:result}))
  }finally{await c.close();clearTimeout(timeout)}
  if(mode==='check')return
  if(mode==='dsh'){
    require('./native.cjs')(native)
    const pkg=JSON.parse(fs.readFileSync(path.join(native,'package.json')))
    if(!fs.existsSync(path.join(native,pkg.dsh.bundle.patch)))throw Error('Missing patch')
    console.log(JSON.stringify({tool:'plugin_manager',arguments:{action:'install_bundle',target:native},installed:false}))
  }else if(mode==='mcp'){
    console.log(JSON.stringify({mcpServers:{happyplay:{command:process.execPath,args:[path.join(portable,'chatgpt/server.mjs')]}}}))
  }else{
    const parent=mode==='codex'?path.join(os.homedir(),'.agents','skills'):process.argv[3]
    console.log(JSON.stringify(installSkill(parent)))
  }
}
main().catch(err=>{console.error(err.message);process.exitCode=1})
