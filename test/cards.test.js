const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const vm=require('node:vm')

function loadGame(){
  const html=fs.readFileSync(path.join(__dirname,'../examples/star-duel.html'),'utf8')
  const start=html.indexOf('<script>',html.indexOf('<!-- HAPPYPLAY -->'))+8
  const code=html.slice(start,html.lastIndexOf('</script>'))
  let config=null
  const sandbox={
    window:{},
    document:{getElementById:()=>({addEventListener(){},innerHTML:'',textContent:''})},
    HappyKit:{escape:s=>String(s),over:state=>({turn:'over',actions:[],state})},
    HappyPlay:c=>{config=c;return {play(){},reset(){},offline(){}}},
    console,Math,JSON
  }
  vm.runInNewContext(code,sandbox,{filename:'star-duel.html'})
  assert.ok(config,'HappyPlay config captured')
  return config
}
const next=(cfg,frame,move,revision)=>Object.assign(cfg.apply(structuredClone(frame),move||''),{revision})

test('star-duel draft deals ten unique cards to each side, then battles to a legal result',()=>{
  const cfg=loadGame()
  let frame={...cfg.initial(),revision:0}
  const initialObs=cfg.observe(structuredClone(frame))
  assert.equal(initialObs.phase,'draft')
  assert.equal(initialObs.pool.length,4)
  assert.deepEqual(Array.from(initialObs.pool.map(c=>c.id)).sort(),Array.from(frame.actions).sort())
  let steps=0
  while(frame.turn!=='over'&&steps<200){
    const move=cfg.bot(structuredClone(frame))
    assert.ok(frame.actions.includes(move),'bot move is legal: '+move)
    frame=next(cfg,frame,move,steps)
    steps++
    if(frame.state.phase==='draft'){
      assert.ok(frame.state.yourHand.length<=10&&frame.state.foeHand.length<=10)
    }
  }
  assert.equal(frame.turn,'over')
  assert.ok(steps<200,'battle terminates')
  const st=frame.state
  assert.equal(st.yourHand.length+st.foeHand.length<20,true,'some cards were played')
  assert.equal(st.over.winner==='human'||st.over.winner==='agent'||st.over.winner==='draw',true)
  assert.ok(st.hp.human>=0&&st.hp.agent>=0)
})

test('star-duel draft batches: three picks per batch, last card goes to the opponent',()=>{
  const cfg=loadGame()
  let frame={...cfg.initial(),revision:0}
  const pickOrder=[]
  for(let batch=0;batch<5;batch++){
    assert.equal(frame.state.phase,'draft')
    assert.equal(frame.state.batch,batch)
    assert.equal(frame.state.remaining.length,4)
    for(const who of ['human','agent','human']){
      assert.equal(frame.turn,who)
      const move=frame.actions[0]
      pickOrder.push([who,move])
      frame=next(cfg,frame,move,pickOrder.length)
    }
  }
  assert.equal(frame.state.phase,'battle')
  assert.equal(frame.turn,'human')
  assert.equal(frame.state.yourHand.length,10)
  assert.equal(frame.state.foeHand.length,10)
  const all=[...frame.state.yourHand,...frame.state.foeHand].sort()
  assert.equal(new Set(all).size,20)
  assert.deepEqual(Array.from(frame.actions).sort(),Array.from(frame.state.yourHand).sort())
  const obs=cfg.observe(structuredClone(frame))
  assert.equal(obs.phase,'battle')
  assert.equal(obs.yourHand.length,10)
  assert.equal(obs.oppHandCount,10)
})

test('star-duel battle rules: armor, pierce, extra action, burn and empty-hand scoring',()=>{
  const cfg=loadGame()
  const battle=patch=>{
    const st={
      phase:'battle',batch:5,stage:'battle',remaining:[],
      yourHand:['c01'],foeHand:['c01'],hp:{human:30,agent:30},armor:{human:0,agent:0},
      burn:{human:0,agent:0},last:{human:null,agent:null},log:[],over:null,...patch
    }
    return {turn:'human',actions:st.yourHand.slice(),state:st,revision:0}
  }
  // 破甲锥无视护甲
  let f=battle({yourHand:['c14'],foeHand:['c01'],armor:{human:0,agent:10}})
  let r=cfg.apply(f,'c14','')
  assert.equal(r.state.hp.agent,27)
  assert.equal(r.state.armor.agent,10)
  // 重击先扣护甲；雷霆战斧对无甲目标额外 +3
  f=battle({yourHand:['c07'],foeHand:['c01'],armor:{human:0,agent:3}})
  r=cfg.apply(f,'c07','')
  assert.equal(r.state.armor.agent,0)
  assert.equal(r.state.hp.agent,28)
  f=battle({yourHand:['c19'],foeHand:['c01'],armor:{human:0,agent:0}})
  r=cfg.apply(f,'c19','')
  assert.equal(r.state.hp.agent,22)
  // 疾风斩给额外行动，且仍由玩家出牌
  f=battle({yourHand:['c13','c01'],foeHand:['c01']})
  r=cfg.apply(f,'c13','')
  assert.equal(r.turn,'human')
  assert.deepEqual(Array.from(r.actions),['c01'])
  assert.equal(r.state.hp.agent,28)
  // 灼烧在目标行动开始时结算并无视护甲
  f=battle({yourHand:['c05'],foeHand:['c01'],armor:{human:0,agent:2}})
  r=cfg.apply(f,'c05','')
  assert.equal(r.turn,'agent')
  assert.equal(r.state.hp.agent,27) // 3 点伤害被 2 点护甲挡下 2 点，随后行动前灼烧 2 点
  assert.equal(r.state.burn.agent,1) // 灼烧结算一次后层数减 1
  // 手牌打空后比生命结算
  f=battle({yourHand:['c07'],foeHand:[],hp:{human:10,agent:16}})
  r=cfg.apply(f,'c07','')
  assert.equal(r.turn,'over')
  assert.equal(r.state.over.winner,'agent')
  f=battle({yourHand:[],foeHand:['c01'],hp:{human:15,agent:10}})
  f.turn='agent'
  f.actions=['c01']
  r=cfg.apply(f,'c01','')
  assert.equal(r.turn,'over')
  assert.equal(r.state.over.winner,'human')
})
