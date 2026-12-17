// Optional end-to-end check. Launch an isolated, disposable Chromium profile.
const {spawn,execFileSync,execFile}=require('node:child_process')
const fs=require('node:fs')
const path=require('node:path')
const assert=require('node:assert/strict')
const {pathToFileURL}=require('node:url')
const work=fs.mkdtempSync(path.resolve('.happy-test-'))
const cli=path.resolve(__dirname,'play.js')
const realtime=process.argv.includes('--live')
const game=path.resolve(__dirname,realtime?'../collector.html':'../game.html')
const node=(...args)=>execFileSync(process.execPath,[cli,...args],{cwd:work,encoding:'utf8'})
const turn=async(...args)=>JSON.parse((await require('node:util').promisify(execFile)(
  process.execPath,[cli,'turn',...args],{cwd:work,encoding:'utf8'})).stdout)
const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms))
const desktop=process.argv.includes('--chatgpt')
const native=desktop||process.argv.includes('--native')
const server=native?null:spawn(process.execPath,[cli,'start',game],{cwd:work,stdio:['ignore','pipe','inherit']})
let tool,dispose,room
async function invoke(op,other={}){
  const result=await tool.execute({op,room,...other},{agent:{id:'smoke'}})
  return op==='stop'?result:JSON.parse(result)
}
async function start(){
  if(!native)return new Promise(resolve=>server.stdout.once('data',buf=>resolve(buf.toString().trim())))
  if(desktop){
    const client=require('./mcp-client')(process.env.HAPPYPLAY_PLUGIN||path.resolve(__dirname,'../dist/HappyPlay-ChatGPT'))
    dispose=client.close
    await client.initialize()
    tool={execute:args=>client.invoke(args)}
  }else{
    const plugin=await import('../dist/HappyPlay-DSH/dsh/index.mjs')
    plugin.apply({effect:f=>{dispose=f()},tools:{register:t=>{tool=t}}})
  }
  const html=fs.readFileSync(path.resolve(__dirname,realtime?'../examples/collector.html':'../examples/orbit.html'),'utf8')
  const pilot=realtime?fs.readFileSync(path.resolve(__dirname,'../examples/collector.pilot.json'),'utf8'):undefined
  const result=await invoke('start',{html,pilot,open:false})
  room=result.room
  const file=await fetch(result.download)
  assert.match(file.headers.get('content-disposition'),/attachment/)
  assert.equal((await file.text()).replaceAll('\r\n','\n'),fs.readFileSync(game,'utf8').replaceAll('\r\n','\n'))
  return result.url
}
const url=start()
const chrome=spawn(process.argv[2]||'chrome',[
  '--headless=new','--disable-background-networking','--no-first-run','--no-default-browser-check',
  '--remote-debugging-pipe','--user-data-dir='+path.join(work,'profile'),'about:blank'
],{stdio:['ignore','ignore','ignore','pipe','pipe']})
let id=0,buffer='',sessionId
const pending=new Map()
chrome.stdio[4].setEncoding('utf8').on('data',chunk=>{
  const parts=(buffer+chunk).split('\0')
  buffer=parts.pop()
  for(const part of parts){
    const obj=JSON.parse(part)
    pending.get(obj.id)?.(obj)
    pending.delete(obj.id)
  }
})
function call(method,params={}){
  return new Promise((resolve,reject)=>{
    pending.set(++id,obj=>obj.error?reject(Error(obj.error.message)):resolve(obj.result))
    chrome.stdio[3].write(JSON.stringify({id,method,params,sessionId})+'\0')
  })
}
async function js(expression){
  const res=await call('Runtime.evaluate',{expression,returnByValue:true})
  if(res.exceptionDetails)throw Error(res.exceptionDetails.text)
  return res.result.value
}
async function until(expr){
  for(let i=0;i<100;i++){
    if(await js(expr))return
    await delay(60)
  }
  throw Error(expr+' failed: '+await js('document.body?.innerText'))
}
const click="document.querySelector('.col').click()"
const ready="document.querySelector('.col:enabled')!=null"
async function check(){
  const {targetId}=await call('Target.createTarget',{url:'about:blank'})
  ;({sessionId}=await call('Target.attachToTarget',{targetId,flatten:true}))
  if(realtime)await call('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false})
  await call('Page.navigate',{url:await url})
  if(realtime)return checkLive()
  await until(ready)
  let waiting=native?invoke('turn'):turn()
  await delay(500)
  for(let i=1;i<=5;i+=2){
    await js(click)
    await until("document.querySelector('#status')?.innerText.includes('等待')")
    const {frame}=await waiting
    assert.equal(frame.revision,i)
    if(i===1){
      await call('Page.reload')
      await delay(400)
      await until("document.querySelector('#status')?.innerText.includes('等待')")
    }
    if(native)waiting=invoke('turn',{revision:i,move:'2',say:'测试回复'})
    else waiting=turn(String(i),'2','测试回复')
    await until(ready)
    assert.equal(await js('document.querySelector("#say").innerText'),'测试回复')
  }
  await js(click)
  await until("document.querySelectorAll('.win').length===4")
  assert.equal((await waiting).frame.turn,'over')
  if(!native)console.log(node('stats'))
  console.log('Agent turns, reload, chat, victory passed')
  await delay(10500)
  await js("document.querySelector('#control').click()")
  await until(ready)
  const again=native?await invoke('status'):JSON.parse(node('observe'))
  assert.equal(again.frame.revision,8)
  assert.equal(again.frame.turn,'human')
  console.log('Same-room rematch passed')
  await call('Emulation.setDeviceMetricsOverride',{width:375,height:812,deviceScaleFactor:1,mobile:true})
  await call('Page.navigate',{url:pathToFileURL(game).href})
  await until(ready)
  await js(click)
  await until(ready)
  assert.equal(await js('document.querySelectorAll(".col i.b").length'),1)
  assert.ok(await js('document.documentElement.scrollWidth<=innerWidth'))
  await js("document.querySelector('#control').click()")
  assert.equal(await js('document.querySelectorAll(".col i.b").length'),0)
  console.log('Mobile layout, offline opponent and reset passed')
  const words=path.resolve(__dirname,'../word-duel.html')
  await call('Page.navigate',{url:pathToFileURL(words).href})
  await until("!!document.querySelector('[data-act=start]:enabled')")
  await js("document.querySelector('[data-act=rand]').click();document.querySelector('[data-act=start]').click()")
  await until("!!document.querySelector('[data-act=q]:enabled')")
  await js("draft='是动物吗？';document.querySelector('[data-act=q]').click()")
  await until("!!document.querySelector('[data-ans=Y]')")
  assert.ok(await js("document.querySelector('.ask').textContent.length>4"))
  await js("document.querySelector('[data-ans=Y]').click();draft=lastFrame.state.myWord;document.querySelector('[data-act=g]').click()")
  await until("!!document.querySelector('[data-act=end]:enabled')")
  await js("document.querySelector('[data-act=end]').click();document.querySelector('[data-act=again]').click()")
  await until("!!document.querySelector('[data-act=start]:enabled')")
  assert.equal(await js('lastFrame.state.score.human'),1)
  assert.ok(await js('document.documentElement.scrollWidth<=innerWidth'))
  console.log('Word duel offline reply, score and rematch passed')
  if(native)await invoke('stop')
  else node('stop')
}
async function checkLive(){
  const input=text=>js("(()=>{const r=document.querySelector('#panel').shadowRoot;r.querySelector('input').value="+JSON.stringify(text)+";r.querySelector('form').requestSubmit()})()")
  const inspect=()=>js('live.inspect()')
  const command=async (revision,move,say,pilot)=>{
    if(native)return invoke('turn',{revision,move,say,pilot:pilot&&JSON.stringify(pilot),budget:9000})
    const file=path.join(work,'rules.json')
    if(pilot)fs.writeFileSync(file,JSON.stringify(pilot))
    return turn('--budget','9000',...(pilot?['--pilot',file]:[]),String(revision),move,say)
  }
  await until("document.querySelector('#panel')?.shadowRoot?.querySelector('#status')?.textContent==='已连接本机'")
  await input('你好')
  const first=(native?await invoke('turn',{budget:3000}):await turn('--budget','3000')).frame
  assert.equal(first.state.triggers[0].kind,'chat')
  const before=(await inspect()).facts.buddy
  await delay(650)
  assert.notDeepEqual((await inspect()).facts.buddy,before)
  await input('原地等我')
  const second=(await command(first.revision,'keep','你好')).frame
  assert.equal(second.state.version,1)
  assert.ok(second.state.triggers.some(t=>t.text==='原地等我'))
  const script={interval:3,on:['help'],rules:[{do:'stay'}]}
  const event=command(second.revision,'update','好',script)
  await until("live.inspect().facts.task==='原地等待'")
  const still=(await inspect()).facts.buddy
  const third=(await event).frame
  assert.ok(third.state.triggers.some(t=>t.kind==='timer'))
  assert.deepEqual((await inspect()).facts.buddy,still)
  const reply=command(third.revision,'keep','')
  await until("document.querySelector('#panel').shadowRoot.querySelector('#status').textContent==='已连接本机'")
  await js("document.getElementById('pause').click();destination(45,55);document.getElementById('call').click()")
  const fourth=(await reply).frame
  assert.equal(fourth.state.triggers[0].kind,'help')
  assert.equal(fourth.state.version,2)
  assert.equal(fourth.state.facts.paused,true)
  await js('window.beforeReload=true')
  await call('Page.reload')
  await until("!window.beforeReload&&document.querySelector('#panel')?.shadowRoot?.querySelector('#status')?.textContent==='等候 AI 判断'")
  assert.ok((await inspect()).facts.paused)
  assert.deepEqual(await js('goal'),{x:45,y:55})
  assert.equal(await js("document.getElementById('pause').textContent"),'继续移动')
  console.log('Live pause and target restored after reload')
  if(process.env.HAPPYPLAY_SCREENSHOT){
    const shot=await call('Page.captureScreenshot',{format:'png'})
    fs.writeFileSync(process.env.HAPPYPLAY_SCREENSHOT,Buffer.from(shot.data,'base64'))
  }
  if(native)await invoke('stop')
  else node('stop')
  await call('Emulation.setDeviceMetricsOverride',{width:375,height:812,deviceScaleFactor:1,mobile:true})
  await call('Page.navigate',{url:pathToFileURL(game).href})
  await until("location.protocol==='file:'&&document.querySelector('#panel')?.shadowRoot?.querySelector('#status')?.textContent==='本地脚本'")
  await input('跟着我')
  await until("live.inspect().facts.task==='跟随玩家'")
  assert.ok(await js('document.documentElement.scrollWidth<=innerWidth'))
  console.log('Live movement during review, queued chat, keep, update, 3s timer, event, mobile and offline passed')
}
const timeout=setTimeout(()=>{console.error('Timeout');chrome.kill();server?.kill();process.exit(1)},45000)
check().catch(e=>{console.error(e);process.exitCode=1}).finally(async()=>{
  clearTimeout(timeout)
  dispose?.()
  if(server?.exitCode===null)server.kill()
  if(chrome.exitCode===null){sessionId=undefined;call('Browser.close').catch(()=>{})}
  for(let i=0;i<40&&chrome.exitCode===null;i++)await delay(100)
  if(chrome.exitCode===null)chrome.kill()
  if(path.dirname(work)===process.cwd() && path.basename(work).startsWith('.happy-test-'))
    fs.rmSync(work,{recursive:true,force:true,maxRetries:5})
})
