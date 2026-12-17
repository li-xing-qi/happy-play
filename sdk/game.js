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
  let live=location.hostname==='127.0.0.1' && /^\/[0-9a-f]{48}\/$/.test(location.pathname)
  let frame, busy=true, generation=0
  async function post(route, body) {
    const res=await fetch(route,{method:'POST',headers:{'Content-Type':'application/json'},
      body:JSON.stringify(body),signal:AbortSignal.timeout(25000)})
    if(!res.ok) throw Error('同步失败 '+res.status)
    return res.json()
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
    status(e.message+' · 请刷新或切换到离线模式')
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
      while(id===generation){
        const {action,closing,receipt}=await post('watch',{revision:frame.revision})
        if(id!==generation)return
        if(closing)throw Error('连接已关闭')
        if(!action||action.revision!==frame.revision)continue
        let result
        try{result=next(action.move,action.say)}
        catch(e){
          // Only rule failures reject a move. An uncertain sync must not undo it.
          if(!receipt)throw e
          await post('sync',{revision:frame.revision,reject:true,receipt})
          if(id===generation)status('动作无效，等待 Agent 修正…')
          continue
        }
        return run(result,false,false,receipt)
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
