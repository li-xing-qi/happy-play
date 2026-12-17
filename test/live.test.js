const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const vm=require('node:vm')
const {setTimeout:delay}=require('node:timers/promises')
const pilot=require('../sdk/pilot.cjs')
const bridge=require('../scripts/bridge')
const strategy=require('../examples/collector.pilot.json')

test('collector builds with its sibling strategy or fails before writing a broken page',t=>{
  const path=require('node:path')
  const {execFileSync}=require('node:child_process')
  const tmp=fs.mkdtempSync(path.join(__dirname,'../.happy-test-'))
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}))
  const build=(...args)=>execFileSync(process.execPath,[require.resolve('../scripts/build.js'),...args],
    {cwd:tmp,stdio:'pipe'})
  const page=path.join(__dirname,'../examples/collector.html')
  const dest=path.join(tmp,'game.html')
  fs.copyFileSync(page,path.join(tmp,'test.html'))
  assert.throws(()=>build('test.html',dest),/Missing strategy/)
  assert.ok(!fs.existsSync(dest))
  build(page,dest)
  const read=file=>fs.readFileSync(file,'utf8').replaceAll('\r\n','\n')
  assert.equal(read(dest),read(path.join(__dirname,'../collector.html')))
  fs.writeFileSync(path.join(tmp,'inline.html'),'<!-- HAPPYPLAY --><script>HappyLive({script:{}})</script>')
  build('inline.html',dest)
  assert.ok(read(dest).includes('window.HappyLive='))
})

test('collector strategy is ordered and limited to declared actions and events',()=>{
  const check=s=>pilot.check(s,['collect','deliver','follow'],['full','empty','help'])
  assert.equal(pilot.decide(check(strategy),{cargo:3,available:5}),'deliver')
  assert.equal(pilot.decide(strategy,{cargo:0,available:0}),'follow')
  assert.equal(pilot.decide(strategy,{cargo:2,available:2}),'collect')
  assert.throws(()=>check({...strategy,interval:-1}))
  assert.throws(()=>check({...strategy,on:['bogus']}))
  assert.throws(()=>check({...strategy,rules:[{do:'eval'}]}))
  assert.throws(()=>check({...strategy,rules:[{when:{cargo:0},do:'collect'}]}))
})

test('oversized chat can be edited, lost acknowledgements are reconciled and disconnects are visible',
  {timeout:8000},async t=>{
  const room=await bridge('live')
  const window={HappyPilot:pilot}
  let loseResponse=false,size=64000,submissions=0
  const send=async(path,opts)=>{
    const agent=path==='sync'&&JSON.parse(opts.body).turn==='agent'
    if(agent)submissions++
    const result=await fetch(new URL(path,room.url),opts)
    if(agent&&loseResponse){await result.text();throw Error('lost response')}
    return result
  }
  vm.runInNewContext(fs.readFileSync(require.resolve('../sdk/live.js'),'utf8'),{
    window,location:new URL(room.url),setInterval,clearInterval,setTimeout,clearTimeout,
    structuredClone,AbortController,AbortSignal,fetch:send})
  const live=window.HappyLive({sense:()=>({}),commands:{stay(){}},
    script:{interval:0,on:[],rules:[{do:'stay'}]},save:()=>({data:'x'.repeat(size)})})
  t.after(()=>{live.stop();room.close()})
  const last=()=>live.inspect().messages.at(-1)
  async function settled(){
    for(let i=0;i<100&&last().status==='pending';i++)await delay(15)
    return last().status
  }
  await live.ready
  live.chat('a'.repeat(500))
  assert.equal(last().status,'pending')
  assert.equal(await settled(),'failed')
  assert.ok(live.connected())
  size=0
  loseResponse=true
  live.chat('retry')
  assert.equal(await settled(),undefined)
  assert.equal(submissions,1)
  const {frame}=await (await send('sync',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({resume:true})})).json()
  assert.deepEqual(frame.state.messages.map(m=>m.text),['retry'])
  assert.equal(frame.revision,1)
  live.chat('waiting for prior reply')
  room.close()
  assert.equal(await settled(),'failed')
  assert.ok(!live.connected())
})

test('live review rejects bad rules, preserves newer edits and queues chat', {timeout:8000},async t=>{
  const room=await bridge('live')
  const window={HappyPilot:pilot}
  const context={window,location:new URL(room.url),setInterval,clearInterval,setTimeout,clearTimeout,
    structuredClone,AbortController,AbortSignal,fetch:(path,opts)=>fetch(new URL(path,room.url),opts)}
  vm.runInNewContext(fs.readFileSync(require.resolve('../sdk/live.js'),'utf8'),context)
  const request=(path,body)=>fetch(room.origin+'/'+path,{method:'POST',body:JSON.stringify(body),
    headers:{'Content-Type':'application/json',Authorization:'Bearer '+room.control}})
  const observe=async()=> (await (await request('observe',{wait:true,waitMs:2000})).json()).frame
  let count=0
  const live=window.HappyLive({
    tickMs:30,sense:()=>({count}),events:['help'],commands:{walk:()=>count++,stay:()=>{}},
    script:{interval:0,on:['help'],rules:[{do:'walk'}]},save:()=>({private:1})
  })
  t.after(()=>{live.stop();room.close()})
  await live.ready
  live.emit('help','test')
  const {revision,state}=await observe()
  assert.equal(state.triggers[0].kind,'help')
  assert.equal(state.world,undefined)
  await delay(100)
  assert.ok(count>state.facts.count)
  const old=live.script()
  const bad={...old,rules:[{do:'unknown'}]}
  assert.throws(()=>live.replace(bad))
  assert.equal((await request('action',{revision,move:'update',pilot:bad})).status,400)
  assert.deepEqual(live.script(),old)
  live.replace({...old,rules:[{do:'stay'}]})
  live.chat('<script>test</script>')
  assert.equal((await request('action',{revision,move:'update',pilot:old,say:'stale'})).status,200)
  const next=await observe()
  assert.equal(next.state.script.rules[0].do,'stay')
  assert.deepEqual(next.state.triggers.map(x=>x.kind),['edited','chat'])
  assert.equal(next.state.messages.at(-1).text,'<script>test</script>')
  assert.equal((await request('action',{revision:next.revision,move:'keep',say:'好'})).status,200)
  for(let i=0;i<50&&live.inspect().messages.at(-1).text!=='好';i++)await delay(20)
  assert.equal(live.inspect().messages.at(-1).text,'好')
})
