// Helpers use JSON-safe state and never execute user text as markup.
window.HappyKit=Object.freeze({
  normalize(value){
    return String(value??'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}]/gu,'')
  },
  escape(value){
    return String(value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
  },
  shuffle(items,random=Math.random){
    const copy=[...items]
    for(let i=copy.length-1;i>0;--i){
      const j=Math.floor(random()*(i+1))
      ;[copy[i],copy[j]]=[copy[j],copy[i]]
    }
    return copy
  },
  draw(items,used=[],random=Math.random){
    if(!items.length)throw Error('Empty deck')
    let pool=items.filter(x=>!used.includes(x))
    if(!pool.length)pool=items.filter(x=>x!==used.at(-1))
    return pool.length?pool[Math.floor(random()*pool.length)]:items[0]
  },
  award(state,winner){
    if(!['agent','human'].includes(winner))throw Error('Invalid winner')
    const score={human:0,agent:0,...state.score}
    score[winner]++
    return {...state,score,streak:{who:winner,count:state.streak?.who===winner?state.streak.count+1:1}}
  },
  round(state){return {turn:'round',actions:['next','end'],state}},
  over(state){return {turn:'over',actions:[],state}},
  button(label,onClick,disabled=false){
    const button=document.createElement('button')
    button.type='button'
    button.textContent=label
    button.disabled=disabled
    button.addEventListener('click',onClick)
    return button
  }
})

// The HTML owns the rules. Only publish immutable JSON snapshots.
window.HappyPlay = function({initial, render, apply, bot, status, saveKey, observe, rematch}) {
  // 联机判定按 URL 路径形状而不是主机名：公网隧道下面也能进联机模式，file:// 双击仍是离线
  let live=(location.protocol==='http:'||location.protocol==='https:') && /^\/[0-9a-f]{48}\/$/.test(location.pathname)
  let frame, busy=true, generation=0
  // 沙箱里可能没有 setTimeout（测试直接跑在 vm 上下文里），退回用 AbortSignal.timeout 计时
  const sleep=ms=>new Promise(resolve=>{
    if(typeof setTimeout==='function')return setTimeout(resolve,ms)
    const tick=AbortSignal.timeout(ms)
    if(tick&&tick.addEventListener)tick.addEventListener('abort',resolve,{once:true})
    else resolve()
  })
  async function post(route, body) {
    const res=await fetch(route,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(body),signal:AbortSignal.timeout(25000)})
    const data=await res.json().catch(()=>null)
    if(!res.ok){
      if(data&&data.closing)throw Error('连接已关闭')
      throw Error('同步失败 '+res.status)
    }
    return data
  }
  function draw(){
    render(structuredClone(frame),busy,live)
  }
  function next(move,say){
    if (!frame.actions.includes(move)) throw Error('无效动作')
    if(typeof say!=='string'||[...say].length>500)throw Error('消息不能超过 500 个字符')
    const result=apply(structuredClone(frame),move,say)
    return {...result,revision:frame.revision+1}
  }
  function failed(e){
    busy=true
    draw()
    status(e.message+' · 正在重新同步')
    if(!live)return
    // 出错先自己跟服务器对一次账，能救回来就不让用户刷新（公网隧道容易断）
    post('sync',{resume:true}).then(r=>{
      const s=r&&r.frame
      if(!s)return status(e.message+' · 请刷新')
      delete s.agentState
      run(s,true)
    }).catch(()=>status(e.message+' · 请刷新'))
  }
  async function run(current,resumed=false,reset=false,receipt) {
    const id=++generation
    frame=current
    busy=true
    draw()
    try{
      if(live && !resumed){
        const snapshot=observe?{...frame,agentState:observe(structuredClone(frame))}:frame
        await post('sync',reset?{...snapshot,reset:true}:{...snapshot,receipt})
      }
      if(id!==generation)return
      if(!live && saveKey)try{localStorage.setItem(saveKey,JSON.stringify(frame))}catch{}
      busy=!['human','round'].includes(frame.turn)
      draw()
      if(frame.turn==='over'){status('本局结束');return}
      if(frame.turn==='round'){status('本轮结束，选择下一轮或结束本局');return}
      if(!busy){status('轮到你了');return}
      status(live?'等待 Agent 行动…':'离线对手正在思考…')
      if(!live){
        await new Promise(r=>setTimeout(r,540))
        if(id===generation){
          const decision=bot(structuredClone(frame))
          const {move,say=''}=typeof decision==='string'?{move:decision}:decision
          return run(next(move,say))
        }
        return
      }
      // 短轮询代替 20 秒长轮询：隧道扛不住挂着的连接，每 1.4 秒问一次局面和待执行动作
      while(id===generation){
        await sleep(1400)
        if(id!==generation)return
        let r=null
        try{ r=await post('sync',{resume:true,poll:true}) }
        catch(e){ if(String(e.message).includes('连接已关闭'))throw e; r=null }
        if(id!==generation)return
        if(r&&r.action&&r.action.revision===frame.revision){
          const receipt=r.receipt
          let result
          try{result=next(r.action.move,r.action.say)}
          catch(e){
            // Only rule failures reject a move. An uncertain sync must not undo it.
            if(!receipt)throw e
            await post('sync',{revision:frame.revision,reject:true,receipt})
            if(id===generation)status('动作无效，等待 Agent 修正…')
            continue
          }
          return run(result,false,false,receipt)
        }
        if(r&&r.frame&&r.frame.revision!==frame.revision){
          const s=r.frame
          delete s.agentState
          return run(s,true)
        }
      }
    }catch(e){if(id===generation)failed(e)}
  }
  async function start(){
    let saved
    if(live){
      try{
        saved=(await post('sync',{resume:true})).frame
        if(saved)delete saved.agentState
      }
      catch(e){frame={...initial(),revision:0};failed(e);return}
    }else if(saveKey){
      try{saved=JSON.parse(localStorage.getItem(saveKey))}catch{}
    }
    run(saved||{...initial(),revision:0},!!saved)
  }
  start()
  return {
    play(move,text=''){
      if(!busy&&['human','round'].includes(frame.turn)&&frame.actions.includes(move))
        run(next(move,String(text)))
    },
    reset(){
      if(!frame||live&&frame.turn!=='over')return
      const fresh=rematch?rematch(structuredClone(frame)):initial()
      return run({...fresh,revision:live?frame.revision+1:0},false,live)
    },
    offline(){
      if(live&&frame){
        post('leave',{}).catch(()=>{})
        live=false
        run(frame.turn==='over'?{...initial(),revision:0}:frame)
      }
    }
  }
}
