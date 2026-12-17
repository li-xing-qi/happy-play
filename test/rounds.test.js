const test=require('node:test')
const assert=require('node:assert/strict')
const vm=require('node:vm')
const fs=require('node:fs')
const bridge=require('../scripts/bridge')

test('five minute idle budget pauses, resumes and restarts on the next player turn',async t=>{
  let time=0
  const room=await bridge('page',undefined,10,()=>time)
  t.after(room.close)
  async function post(path,body){
    const response=await fetch(new URL(path,room.url),{method:'POST',headers:{
      authorization:'Bearer '+room.control,'Content-Type':'application/json'},body:JSON.stringify(body)})
    assert.ok(response.ok)
    return response.json()
  }
  const sync=(revision,turn)=>post('sync',{revision,turn,actions:['next'],state:{}})
  await sync(0,'human')
  time=299999
  assert.ok(!(await post('/observe',{})).paused)
  time=300000
  assert.ok((await post('/observe',{wait:true})).paused)
  await sync(1,'agent')
  assert.ok(!(await post('/observe',{wait:true})).paused)
  await post('/action',{revision:1,move:'next'})
  await sync(2,'round')
  time+=299999
  assert.ok(!(await post('/observe',{})).paused)
  await sync(3,'human')
  time+=2
  assert.ok(!(await post('/observe',{})).paused)
})

test('word duel rejects punctuation and recovers from an empty agent question',{timeout:6000},async t=>{
  const room=await bridge('word')
  t.after(room.close)
  const source=fs.readFileSync(__dirname+'/../examples/word-duel.html','utf8')
  const env={location:new URL(room.url),structuredClone,AbortSignal,
    fetch:(url,options)=>fetch(new URL(url,room.url),options)}
  env.window=env
  vm.createContext(env)
  vm.runInContext(fs.readFileSync(__dirname+'/../sdk/game.js','utf8'),env)
  const rules=source.slice(source.indexOf('const WORDS='),source.indexOf('function logHTML'))
  const {initial,apply,observe}=vm.runInContext(rules+';({initial,apply,observe})',env)
  assert.throws(()=>apply(initial(),'start','……'))
  let done
  const confirmed=new Promise(resolve=>done=resolve)
  env.HappyPlay({initial:()=>apply(apply(initial(),'start','苹果'),'q','-|是动物吗？'),
    apply,observe,status(){},render(frame,busy){if(!busy)done(frame)}})
  async function control(route,body){
    const response=await fetch(room.origin+'/'+route,{method:'POST',body:JSON.stringify(body),
      headers:{'content-type':'application/json',authorization:'Bearer '+room.control}})
    assert.ok(response.ok)
    return response.json()
  }
  const read=()=>control('observe',{wait:true,waitMs:1500})
  const {revision}= (await read()).frame
  await control('action',{revision,move:'q'})
  const retry=await read()
  assert.equal(retry.frame.revision,revision)
  assert.ok(retry.rejected&&!retry.queued)
  await control('action',{revision,move:'q',say:'U|能吃吗？'})
  assert.equal((await confirmed).revision,revision+1)
  assert.equal((await confirmed).state.log.length,2)
})

test('SDK keeps a text session open for two rounds and sends only the chosen agent view',async t=>{
  const room=await bridge('page')
  t.after(room.close)
  const window={}
  vm.runInNewContext(fs.readFileSync(__dirname+'/../sdk/game.js','utf8'),{
    window,location:new URL(room.url),structuredClone,AbortSignal,
    fetch:(url,options)=>fetch(new URL(url,room.url),options)
  })
  async function control(route,body){
    const res=await fetch(room.origin+route,{method:'POST',headers:{authorization:'Bearer '+room.control,
      'Content-Type':'application/json'},body:JSON.stringify(body)})
    assert.ok(res.ok)
    return res.json()
  }
  const human=n=>({turn:'human',actions:['input'],state:{n,privateList:['hidden']}})
  let signal
  const ready=turn=>new Promise(resolve=>{signal=(f,busy)=>{
    if(f.turn===turn&&(!busy||turn==='over'))resolve(f)
  }})
  const first=ready('human')
  const game=window.HappyPlay({
    initial:()=>human(1),render:(...args)=>signal(...args),status:()=>{},
    observe:({state})=>({n:state.n,text:state.text}),
    apply({state},move,text){
      if(move==='input')return {turn:'agent',state:{...state,text},actions:['answer']}
      if(move==='answer')return {turn:'round',state:{...state,answer:text},actions:['next','end']}
      if(move==='next')return human(state.n+1)
      return {turn:'over',state,actions:[]}
    }
  })
  await first
  for(let n=1;n<=2;n++){
    const round=ready('round')
    game.play('input','提示'+n)
    const {frame}=await control('/observe',{wait:true})
    assert.deepEqual(frame.state,{n,text:'提示'+n})
    await control('/action',{move:'answer',say:'回答'+n,revision:frame.revision})
    assert.equal((await round).state.answer,'回答'+n)
    assert.equal((await control('/observe',{})).frame.turn,'round')
    if(n===1){
      const next=ready('human')
      game.play('next')
      assert.equal((await next).state.n,2)
    }
  }
  const end=control('/observe',{wait:true})
  game.play('end')
  assert.equal((await end).frame.turn,'over')
})
