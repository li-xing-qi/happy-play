const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const bridge=require('../scripts/bridge')
const {execFileSync}=require('node:child_process')

function sandbox(t){
  const dir=fs.mkdtempSync(path.join(__dirname,'../.happy-test-'))
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}))
  return dir
}
test('CLI process loss restores the prior frame and scratch on a fresh link',{timeout:15000},async t=>{
  const cwd=sandbox(t)
  const script=path.resolve(__dirname,'../scripts/play.js')
  const game=path.resolve(__dirname,'../word-duel.html')
  const {spawn,execFile}=require('node:child_process')
  const cli=async(...args)=>JSON.parse((await require('node:util').promisify(execFile)(
    process.execPath,[script,...args],{cwd,timeout:4000})).stdout)
  async function launch(...flags){
    const child=spawn(process.execPath,[script,'start',game,...flags],{cwd,stdio:['ignore','pipe','inherit']})
    t.after(()=>{if(child.exitCode===null&&child.signalCode===null)child.kill()})
    const exit=new Promise(resolve=>child.once('exit',resolve))
    const url=await Promise.race([
      new Promise(resolve=>child.stdout.once('data',buf=>resolve(buf.toString().trim()))),
      exit.then(()=>{throw Error('CLI stopped before startup')})
    ])
    return {child,url,exit}
  }
  const first=await launch()
  const frame={turn:'agent',revision:0,actions:['q'],state:{secret:'hidden'},agentState:{hint:'water'}}
  const sent=await fetch(first.url+'sync',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(frame)})
  assert.ok(sent.ok)
  await cli('action','--scratch','fact','0','q','hello')
  first.child.kill('SIGKILL')
  await first.exit
  const restored=await launch('--resume')
  assert.notEqual(first.url,restored.url)
  const status=await cli('observe')
  assert.deepEqual(status.frame.state,frame.agentState)
  assert.equal(status.scratch,'fact')
  assert.ok(status.queued)
  assert.ok((await cli('stop')).stopped)
  await restored.exit
})
test('durable moves, Unicode boundaries, private scratch, rematch and torn tail recovery',async t=>{
  const file=path.join(sandbox(t),'frames.ndjson')
  let room
  const start=async resume=>{room=await bridge('game',undefined,undefined,undefined,{file,resume})}
  await start(false)
  t.after(()=>room.close())
  async function post(route,body={},code=200,agent=false){
    const headers={'content-type':'application/json'}
    if(agent)headers.authorization='Bearer '+room.control
    const res=await fetch(new URL(route,room.url),{method:'POST',headers,body:JSON.stringify(body)})
    assert.equal(res.status,code)
    return res.json()
  }
  const control=(route,body,code)=>post('/'+route,body,code,true)
  const frame={turn:'agent',state:{hidden:'private'},agentState:{clue:1},actions:['g'],revision:0}
  await post('sync',{...frame,scratch:'injected'})
  assert.equal((await control('observe')).scratch,undefined)
  await post('/scratch',{scratch:'no'},404)
  const move={revision:0,move:'g',scratch:'hints',say:'🌊'.repeat(500)}
  await control('action',{...move,say:move.say+'x'},400)
  await control('action',move)
  const old=room
  room.close()
  fs.appendFileSync(file,'{"game":"partial')
  await start(true)
  assert.notEqual(old.control,room.control)
  assert.ok(!fs.readFileSync(file,'utf8').includes(old.control))
  const view=await control('observe')
  assert.equal(view.queued,true)
  assert.equal(view.scratch,'hints')
  assert.deepEqual(view.frame.state,{clue:1})
  assert.deepEqual(await post('sync',{resume:true}),{frame})
  assert.deepEqual((await post('watch',{revision:0})).action,{revision:0,move:'g',say:move.say})
  await post('sync',{turn:'over',state:{},actions:[],revision:1})
  const again=control('observe',{wait:true,after:1})
  await post('sync',{...frame,revision:2},409)
  await post('sync',{...frame,revision:2,reset:true})
  assert.equal((await again).frame.revision,2)
  await control('action',move,409)
  await control('scratch',{scratch:''})
  assert.equal((await control('observe')).scratch,undefined)
  room.close()
  await assert.rejects(async()=>bridge('different',undefined,undefined,undefined,{file,resume:true}),/original HTML/)
})

test('a rejection survives restart and an old receipt cannot cancel the correction',async t=>{
  const file=path.join(sandbox(t),'frames.ndjson')
  const launch=resume=>bridge('page',undefined,undefined,undefined,{file,resume})
  let room=await launch(false)
  t.after(()=>room.close())
  const post=(route,body)=>fetch(new URL(route,room.url),{method:'POST',
    headers:{'content-type':'application/json',authorization:'Bearer '+room.control},
    body:JSON.stringify(body)})
  const frame={turn:'agent',actions:['ask'],state:{},revision:0}
  assert.ok((await post('sync',frame)).ok)
  assert.ok((await post('/action',{revision:0,move:'ask'})).ok)
  const {receipt}=await (await post('watch',{revision:0})).json()
  const reject={revision:0,reject:true,receipt}
  assert.equal((await post('sync',{...reject,receipt:undefined})).status,409)
  const waiting=post('/observe',{wait:true,waitMs:1000})
  assert.ok((await post('sync',reject)).ok)
  assert.ok((await (await waiting).json()).rejected)
  room.close()
  room=await launch(true)
  assert.equal((await (await post('/observe',{})).json()).queued,false)
  assert.ok((await post('/action',{revision:0,move:'ask',say:'corrected'})).ok)
  assert.equal((await post('sync',reject)).status,409)
  const retry=await (await post('watch',{revision:0})).json()
  assert.equal(retry.action.say,'corrected')
  assert.ok((await post('sync',{...frame,turn:'human',revision:1,receipt:retry.receipt})).ok)
})

test('desktop restore reopens saved source without exposing scratch',async t=>{
  const {createRuntime}=await import('../dsh/index.mjs')
  const dir=sandbox(t)
  let runtime=createRuntime(dir)
  t.after(()=>runtime.dispose())
  const call=async args=>JSON.parse(await runtime.tool.execute({...args,open:false},{agent:{id:'tester'}}))
  const start=await call({op:'start',html:'<!-- HAPPYPLAY --><script>HappyPlay({})</script>',save:true})
  const room=start.room
  const other=createRuntime(dir)
  t.after(()=>other.dispose())
  const resume=()=>other.tool.execute({op:'start',resume:start.saveId,open:false},{agent:{id:'another'}})
  await assert.rejects(resume(),/Save already open/)
  await call({op:'scratch',room,scratch:'note'})
  runtime.dispose()
  runtime=createRuntime(dir)
  const restored=await call({op:'start',resume:start.saveId})
  assert.notEqual(restored.room,room)
  assert.equal((await call({op:'status',room:restored.room})).scratch,'note')
  assert.equal((await (await fetch(restored.url)).text()).includes('note'),false)
  runtime.dispose()
  assert.equal(JSON.parse(await resume()).saveId,start.saveId)
})

test('a second process cannot rotate an active checkpoint, even during resume failure',async t=>{
  const dir=sandbox(t)
  const file=path.join(dir,'frames.ndjson')
  const start=(html,resume)=>bridge(html,undefined,undefined,undefined,{file,resume})
  const room=await start('game',false)
  t.after(room.close)
  const script="require('./scripts/bridge')('other',undefined,undefined,undefined,{file:process.argv[1]}).then(room=>room.close())"
  const probe=require('node:child_process').spawnSync(process.execPath,['-e',script,file],
    {cwd:path.join(__dirname,'..'),encoding:'utf8',timeout:5000})
  assert.notEqual(probe.status,0)
  assert.match(probe.stderr,/Save already open/)
  room.close()
  await assert.rejects(async()=>start('different',true),/original HTML/)
  const reopened=await start('game',true)
  reopened.close()
  assert.deepEqual(fs.readdirSync(dir),['frames.ndjson'])
})

test('CLI budget returns early and asset markers are inlined locally',async t=>{
  const cwd=sandbox(t)
  const dir=path.join(cwd,'.happy-play')
  fs.mkdirSync(dir)
  const room=await bridge('test')
  t.after(room.close)
  fs.writeFileSync(path.join(dir,'session.json'),JSON.stringify(room))
  const cli=path.resolve(__dirname,'../scripts/play.js')
  const run=require('node:util').promisify(require('node:child_process').execFile)
  const {stdout}=await run(process.execPath,[cli,'turn','--budget','80'],{cwd,timeout:4000})
  assert.equal(JSON.parse(stdout).waiting,true)
  fs.mkdirSync(path.join(cwd,'assets'))
  fs.writeFileSync(path.join(cwd,'assets/test.png'),Buffer.from([137,80,78,71]))
  fs.writeFileSync(path.join(cwd,'in.html'),'<!-- HAPPYPLAY --><img src="{{asset:test.png}}">')
  execFileSync(process.execPath,[path.resolve(__dirname,'../scripts/build.js'),'in.html','out.html'],{cwd})
  assert.ok(fs.readFileSync(path.join(cwd,'out.html'),'utf8').includes('data:image/png;base64,iVBORw=='))
})
