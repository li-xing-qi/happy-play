const test=require('node:test')
const assert=require('node:assert/strict')
const path=require('node:path')
const {pathToFileURL}=require('node:url')

async function load(t){
  const entry=process.env.HAPPYPLAY_ENTRY||path.resolve(__dirname,'../dsh/index.mjs')
  const {apply}=await import(pathToFileURL(entry))
  let tool,dispose
  apply({effect:fn=>{dispose=fn()},tools:{register:t=>{tool=t}}})
  t.after(dispose)
  assert.equal(tool.name,'happyplay')
  return (args,id='a',signal)=>tool.execute(args,{agent:{id},signal})
}
const html='<body><img src="{{asset:medal.png}}"><!-- HAPPYPLAY --><script>/* HappyPlay() */</script></body>'
test('stop before observe connects closes only that wait',async t=>{
  const call=await load(t)
  const {room}=JSON.parse(await call({op:'start',html,open:false}))
  const original=globalThis.fetch
  let release,entered
  const barrier=new Promise(resolve=>release=resolve)
  const polling=new Promise(resolve=>entered=resolve)
  t.mock.method(globalThis,'fetch',async(url,opts)=>{
    if(url.endsWith('/observe')){entered();await barrier}
    return original(url,opts)
  })
  const wait=call({op:'turn',room})
  await polling
  await call({op:'stop',room})
  release()
  assert.ok(JSON.parse(await wait).closing)
  const other=JSON.parse(await call({op:'start',html,open:false}))
  t.mock.method(globalThis,'fetch',async()=>{throw Error('unrelated transport failure')})
  await assert.rejects(call({op:'turn',room:other.room}),/unrelated transport failure/)
})

test('native tool loads, self-checks, isolates sessions, waits and finishes',async t=>{
  const call=await load(t)
  assert.match(await call({op:'check'}),/正常/)
  assert.match(await call({op:'guide'}),/HappyPlay/)
  await assert.rejects(call({op:'start',html:'bad',open:false}))
  const {url,room}=JSON.parse(await call({op:'start',html,open:false}))
  const src=await (await fetch(url)).text()
  assert.match(src,/window.HappyPlay/)
  assert.match(src,/data:image\/png;base64,iVBOR/)
  assert.ok(!src.includes('{{asset:'))
  assert.ok(JSON.parse(await call({op:'status'},'b')).closed)
  await assert.rejects(call({op:'start',html,open:false}))
  await assert.rejects(call({op:'stop',room:'wrong'}))
  const sync=async(revision,turn)=>{
    const res=await fetch(url+'sync',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({revision,turn,state:{index:revision},actions:['go']})})
    assert.ok(res.ok)
  }
  await sync(0,'human')
  const controller=new AbortController()
  const cancel=call({op:'turn',room},'a',controller.signal)
  controller.abort()
  await assert.rejects(cancel)
  let wait=call({op:'turn',room})
  for(let i=1;i<=5;i+=2){
    await sync(i,'agent')
    assert.equal(JSON.parse(await wait).frame.revision,i)
    await assert.rejects(call({op:'turn',room,revision:i-1,move:'go'}))
    wait=call({op:'turn',room,revision:i,move:'go',say:'收到'})
    const reply=await fetch(url+'watch',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({revision:i})})
    assert.equal((await reply.json()).action.say,'收到')
    await sync(i+1,i===5?'over':'human')
  }
  assert.equal(JSON.parse(await wait).frame.turn,'over')
  await call({op:'stop',room})
  assert.ok(JSON.parse(await call({op:'status'})).closed)
})
