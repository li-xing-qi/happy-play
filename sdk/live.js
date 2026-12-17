// Real-time companion. Physics and input stay in the game, independent of review latency.
;(() => {
const {check,decide}=window.HappyPilot
const copy=structuredClone
const short=(s,n)=>[...String(s)].slice(0,n).join('')

function panel(root,api){
  const box=root.attachShadow({mode:'open'})
  box.innerHTML=`<style>
  :host{display:block;min-width:0}
  *{box-sizing:border-box}button,select,input,textarea{font:inherit;color:inherit;border-radius:9px;border:1px solid #becdc6;background:#fffdf6;padding:8px 10px;min-width:0}
  button,select{cursor:pointer}button:hover{filter:brightness(.92)}button:focus-visible,input:focus-visible,textarea:focus-visible,select:focus-visible{outline:3px solid #64b8ab}
  section{background:#fcfbf3;color:#173c42;border:1px solid #cedad0;border-radius:18px;font:14px/1.5 system-ui,sans-serif;padding:16px;box-shadow:0 6px 18px #19393b08}
  h3{margin:0;font-size:18px}header,form,.bar{display:flex;align-items:center;justify-content:space-between;gap:6px}
  header small{color:#146856;font-weight:600}input{flex:1;width:0}.ok{background:#176457;color:white;border-color:#176457}
  .chat{height:174px;overflow:auto;padding:8px;background:#eff1e9;border-radius:12px;display:flex;flex-direction:column;gap:9px;margin:12px 0}
  .bubble{border-radius:12px 12px 12px 2px;background:#fff;max-width:93%;align-self:start;padding:7px 12px;overflow-wrap:anywhere;white-space:pre-wrap}
  .me{background:#d0eadf;align-self:end;border-radius:12px 12px 2px 12px}
  b{display:block;font-size:11px;color:#57766e}
  .bar{flex-wrap:wrap;margin:10px 0}summary{cursor:pointer;font-weight:650;padding:9px 0;border-top:1px solid #d7ddd5}
  textarea{width:100%;height:220px;font:12px/1.5 monospace}pre{font:12px/1.65 monospace;white-space:pre-wrap;overflow-wrap:anywhere;max-height:145px;overflow:auto;margin:0}
  .note{font-size:12px;color:#785322;margin:6px 0;overflow-wrap:anywhere}
  </style>
  <section><header><h3>队友频道</h3><small id="status" role="status">连接中</small></header>
  <div class="chat" role="log"></div>
  <form><input required maxlength="500" aria-label="对队友说" placeholder="给队友发消息…"><button class="ok">发送</button></form>
  <div class="bar"><label>检查策略 <select aria-label="检查间隔"><option value="0">仅事件</option><option value="3">3 秒</option><option value="10">10 秒</option><option value="30">30 秒</option></select></label>
  <button id="review">现在检查</button></div>
  <div class="note" role="alert"></div>
  <details open><summary>运行日志</summary><pre></pre></details>
  <details><summary id="title">角色脚本</summary><textarea spellcheck="false" aria-label="角色脚本"></textarea>
  <div class="bar"><button class="ok" id="apply">应用脚本</button><button id="reload">读取当前</button><button id="export">导出</button></div>
  </details></section>`
  const $=s=>box.querySelector(s)
  let dirty=false
  function attempt(fn){
    try{$('.note').textContent='';fn()}catch(e){$('.note').textContent=e.message}
  }
  $('form').onsubmit=e=>{
    e.preventDefault()
    attempt(()=>{api.chat($('input').value);$('input').value=''})
  }
  $('select').onchange=e=>attempt(()=>api.replace({...api.script(),interval:Number(e.target.value)}))
  $('#review').onclick=()=>api.review()
  $('textarea').oninput=()=>dirty=true
  const reload=()=>{dirty=false;$('textarea').value=JSON.stringify(api.script(),null,2)}
  $('#reload').onclick=reload
  $('#apply').onclick=()=>attempt(()=>{api.replace(JSON.parse($('textarea').value));reload()})
  $('#export').onclick=()=>{
    const link=document.createElement('a')
    link.href=URL.createObjectURL(new Blob([JSON.stringify(api.script(),null,2)],{type:'application/json'}))
    link.download='companion.pilot.json'
    link.click()
    setTimeout(()=>URL.revokeObjectURL(link.href),1000)
  }
  return {
    status:s=>$('#status').textContent=s,
    error:s=>$('.note').textContent=s,
    logs:items=>{
      const log=$('pre')
      log.textContent=items.slice(-8).map(e=>e.time+'  '+e.text).join('\n')
      log.scrollTop=log.scrollHeight
    },
    messages:items=>{
      const list=$('.chat')
      list.replaceChildren()
      for(const item of items){
        const row=document.createElement('div'),who=document.createElement('b')
        row.className=item.who==='你'?'bubble me':'bubble'
        who.textContent=item.who+' · '+item.time+(item.status==='pending'?' · 发送中':'')
        row.append(who,document.createTextNode(item.text))
        if(item.status==='failed'){
          const edit=document.createElement('button')
          edit.type='button'
          edit.textContent='未确认 · 重新编辑'
          edit.onclick=()=>attempt(()=>{
            if($('input').value)throw Error('请先保存输入框中的内容')
            $('input').value=item.text
            $('input').focus()
          })
          row.append(edit)
        }
        list.append(row)
      }
      list.scrollTop=list.scrollHeight
    },
    version:(version,seconds)=>{
      const select=$('select')
      if(!Array.from(select.options).some(o=>o.value===String(seconds)))select.add(new Option(seconds+' 秒',seconds))
      select.value=String(seconds)
      $('#title').textContent='角色脚本 · v'+version
      if(!dirty)reload()
    }
  }
}

window.HappyLive=function(config){
  const {sense,commands,events=[],tickMs=200,panel:mount,describe='',restore,save,offlineChat}=config
  if(!Number.isInteger(tickMs)||tickMs<30||tickMs>10000)throw Error('tickMs must be 30..10000')
  const names=Object.keys(commands)
  const validate=s=>copy(check(s,names,events))
  let script=validate(window.HappyPilotDefaults??config.script)
  let online=location.hostname==='127.0.0.1'&&/^\/[0-9a-f]{48}\/$/.test(location.pathname)
  let version=1,revision=-1,ready=false,closed=false,working=false,last='',lastReview=0
  let messages=[],logs=[],queue=[],timer,actor,active=Date.now(),wake,prior,ui
  // Link a local message to its trigger by identity, including repeated text.
  const drafts=new Map()
  const controller=new AbortController()
  const time=()=>new Date().toTimeString().slice(0,8)
  const status=()=>ui?.status(closed?'已停止':!online?'本地脚本':working?'等候 AI 判断':'已连接本机')
  function log(text){
    logs.push({time:time(),text:short(text,150)})
    logs=logs.slice(-32)
    ui?.logs(logs)
  }
  function message(who,text,trigger){
    const item={time:time(),who,text}
    if(trigger){
      item.status='pending'
      drafts.set(trigger,item)
    }
    messages.push(item)
    messages=messages.slice(-20)
    ui?.messages(messages)
    config.onMessage?.(copy(item))
  }
  function settle(items,failed=false){
    for(const trigger of items){
      const item=drafts.get(trigger)
      if(!item)continue
      drafts.delete(trigger)
      if(failed)item.status='failed'
      else delete item.status
    }
    ui?.messages(messages)
  }
  function replace(value){
    const next=validate(value)
    script=next
    if(ready&&!actor&&!closed)actor=setInterval(step,tickMs)
    version++
    lastReview=Date.now()
    ui?.version(version,script.interval)
    log('已应用脚本 v'+version)
    config.onScript?.(copy(script),version)
  }
  function urgent(kind,text=''){
    if(!online||closed)return
    if(kind!=='chat'&&queue.some(e=>e.kind===kind))return
    if(queue.length>=12){
      const i=queue.findIndex(e=>e.kind!=='chat')
      if(i===-1){if(kind==='chat')throw Error('消息队列已满，请等候回复');return}
      queue.splice(i,1)
    }
    const trigger={kind,time:time(),text:short(text,500)}
    queue.push(trigger)
    if(ready&&!working){
      clearTimeout(wake)
      wake=setTimeout(pump,kind==='chat'||kind==='manual'?0:Math.max(0,500-(Date.now()-lastReview)))
    }
    return trigger
  }
  function emit(name,detail=''){
    if(!events.includes(name))throw Error('Unknown event: '+name)
    log(name+' · '+detail)
    if(Date.now()-active<300000&&script.on.includes(name))urgent(name,detail)
  }
  function chat(value){
    if(!ready||closed)throw Error('请等待频道就绪')
    const text=String(value).trim()
    if(!text||[...text].length>500)throw Error('消息应为 1 到 500 字')
    active=Date.now()
    message('你',text,urgent('chat',text))
    if(!online){
      const result=offlineChat?.(text,copy(script))||{}
      if(result.script)replace(result.script)
      message('本地脚本',result.say||'当前只运行角色脚本，联机后可与 AI 交流。')
    }
  }
  async function post(route,body){
    const res=await fetch(route,{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify(body),signal:AbortSignal.any([controller.signal,AbortSignal.timeout(25000)])})
    const result=await res.json()
    if(!res.ok)throw Object.assign(Error(result.error||'通信异常'),{status:res.status})
    return result
  }
  function snapshot(triggers,history=messages){
    return {mode:'happy-live',version,script,commands:names,events,describe,triggers,
      facts:sense(),logs:logs.slice(-12),messages:history.slice(-6)}
  }
  async function sync(turn,items=[]){
    // A human acknowledgement must not leak the next, still queued batch.
    const sending=new Set(items.map(item=>drafts.get(item)))
    const history=messages.filter(m=>!m.status||sending.has(m)).map(({who,time,text})=>({who,time,text}))
    const state=snapshot(items,history)
    const data=copy({revision:revision+1,turn,actions:turn==='agent'?['keep','update']:[],
      state:{...state,world:save?.()},agentState:state})
    // Drop redundant history first. Never truncate a trigger or the saved world.
    const {logs,messages:recent}=data.agentState
    while(JSON.stringify(data).length>65000){
      if(logs.length)logs.shift()
      else if(recent.length)recent.shift()
      else throw Object.assign(Error('快照过大，请缩短消息、sense 或 save'),{status:413})
    }
    try{await post('sync',data)}
    catch(e){
      if(closed||e.status)throw e
      // A lost response may still mean the frame was committed. Never replay it blindly.
      const {frame}=await post('sync',{resume:true})
      if(frame?.revision!==data.revision||frame.turn!==turn||
        JSON.stringify(frame.state)!==JSON.stringify(data.state))throw e
    }
    revision=data.revision
  }
  function fallback(e){
    if(closed)return
    online=false
    settle(drafts.keys(),true)
    queue=[]
    status()
    log('连接中断，本地动作继续')
    ui?.error(e.message+' · 检查房间后刷新页面')
  }
  async function pump(resuming=false){
    if(working||!online||closed||!ready||(!resuming&&!queue.length))return
    working=true
    status()
    const expected=version
    try{
      lastReview=Date.now()
      if(!resuming){
        const batch=queue
        queue=[]
        try{await sync('agent',batch)}
        catch(e){
          if(e.status!==413)throw e
          settle(batch,true)
          log(e.message)
          ui?.error(e.message)
          return
        }
        settle(batch)
      }
      while(!closed){
        const {action,closing}=await post('watch',{revision})
        if(closing)throw Error('房间已关闭')
        if(!action)continue
        let applied=false
        if(action.move==='update'){
          if(expected===version){replace(action.pilot);applied=true}
          else log('已保留玩家较新的脚本')
        }else log('AI 保持脚本 v'+version)
        if(action.say&&(action.move!=='update'||applied))message('AI',action.say)
        lastReview=Date.now()
        await sync('human')
        break
      }
    }catch(e){fallback(e)}
    finally{
      working=false
      status()
      if(queue.length&&online&&!closed)wake=setTimeout(pump,100)
    }
  }
  function step(){
    if(closed||!ready)return
    try{
      const facts=sense()
      const action=decide(script,facts)
      if(action!==last){log('执行 '+action);last=action}
      commands[action](facts,tickMs/1000)
    }catch(e){
      clearInterval(actor)
      actor=null
      ui?.error('脚本已暂停：'+e.message)
      log('动作异常 '+e.message)
    }
  }
  function activity(){active=Date.now()}
  function stop(){
    if(closed)return
    if(online)fetch('leave',{method:'POST',headers:{'content-type':'application/json'},body:'{}'}).catch(()=>{})
    closed=true
    online=false
    clearTimeout(wake);clearInterval(timer);clearInterval(actor)
    controller.abort()
    status()
  }
  const api={emit,chat,log,activity,stop,script:()=>copy(script),replace:s=>{activity();replace(s);urgent('edited')},
    review:()=>{activity();if(online)urgent('manual');else log('本地模式 · 已检查 '+last)},
    inspect:()=>copy(snapshot(queue)),connected:()=>online}
  if(mount)ui=panel(mount,api)
  async function start(){
    await Promise.resolve()
    try{
      if(online){
        prior=(await post('sync',{resume:true})).frame
        if(prior){
          if(prior.state.mode!=='happy-live')throw Error('房间类型不符')
          revision=prior.revision
          const s=prior.state
          script=validate(s.script);version=s.version;logs=s.logs;messages=s.messages
          if(s.world!==undefined)restore?.(s.world)
        }else await sync('human')
      }
    }catch(e){fallback(e)}
    if(closed)return
    ready=true
    status()
    ui?.version(version,script.interval)
    ui?.messages(messages)
    log('角色脚本已启动')
    lastReview=Date.now()
    actor=setInterval(step,tickMs)
    timer=setInterval(()=>{
      if(online&&!working&&script.interval&&Date.now()-active<300000&&Date.now()-lastReview>=script.interval*1000)
        urgent('timer')
    },100)
    if(prior?.turn==='agent')pump(true)
    else if(queue.length)pump()
  }
  api.ready=start()
  return api
}
})()
