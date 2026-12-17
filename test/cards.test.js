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

test('star-duel draft deals fourteen unique cards to each side, then battles to a legal result',()=>{
  const cfg=loadGame()
  let frame={...cfg.initial(),revision:0}
  const initialObs=cfg.observe(structuredClone(frame))
  assert.equal(initialObs.phase,'draft')
  assert.equal(initialObs.pool.length,4)
  assert.deepEqual(Array.from(initialObs.pool.map(c=>c.id)).sort(),Array.from(frame.actions).sort())
  let steps=0
  while(frame.turn!=='over'&&steps<300){
    const move=cfg.bot(structuredClone(frame))
    assert.ok(frame.actions.includes(move),'bot move is legal: '+move)
    frame=next(cfg,frame,move,steps)
    steps++
    if(frame.state.phase==='draft'){
      assert.ok(frame.state.yourHand.length<=14&&frame.state.foeHand.length<=14)
    }
  }
  assert.equal(frame.turn,'over')
  assert.ok(steps<300,'battle terminates')
  const st=frame.state
  assert.equal(st.yourHand.length+st.foeHand.length<28,true,'some cards were played')
  assert.equal(st.over.winner==='human'||st.over.winner==='agent'||st.over.winner==='draw',true)
  assert.ok(st.hp.human>=0&&st.hp.agent>=0)
})

test('star-duel draft batches: three picks per batch, last card goes to the opponent',()=>{
  const cfg=loadGame()
  let frame={...cfg.initial(),revision:0}
  const pickOrder=[]
  for(let batch=0;batch<7;batch++){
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
  assert.equal(frame.state.yourHand.length,14)
  assert.equal(frame.state.foeHand.length,14)
  const all=[...frame.state.yourHand,...frame.state.foeHand].sort()
  assert.equal(new Set(all).size,28)
  assert.deepEqual(Array.from(frame.actions).sort(),Array.from(frame.state.yourHand).sort())
  const obs=cfg.observe(structuredClone(frame))
  assert.equal(obs.phase,'battle')
  assert.equal(obs.yourHand.length,14)
  assert.equal(obs.oppHandCount,14)
})

test('star-duel battle rules: armor, pierce, extra action, burn and empty-hand scoring',()=>{
  const cfg=loadGame()
  const battle=patch=>{
    const st={
      phase:'battle',batch:5,stage:'battle',remaining:[],
      yourHand:['c01'],foeHand:['c01'],hp:{human:30,agent:30},armor:{human:0,agent:0},
      burn:{human:0,agent:0},vuln:{human:0,agent:0},turnPlays:{human:0,agent:0},
      last:{human:null,agent:null},log:[],over:null,...patch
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

test('star-duel synergy keywords: bash, kindle, detonate, vuln, combo, low-hp and execute',()=>{
  const cfg=loadGame()
  const battle=patch=>{
    const st={
      phase:'battle',batch:7,stage:'battle',remaining:[],
      yourHand:['c01'],foeHand:['c01'],hp:{human:30,agent:30},armor:{human:0,agent:0},
      burn:{human:0,agent:0},vuln:{human:0,agent:0},turnPlays:{human:0,agent:0},
      last:{human:null,agent:null},log:[],over:null,...patch
    }
    return {turn:'human',actions:st.yourHand.slice(),state:st,revision:0}
  }
  // 盾击：按自身护甲造成伤害
  let r=cfg.apply(battle({yourHand:['c21'],foeHand:['c01'],armor:{human:6,agent:0}}),'c21','')
  assert.equal(r.state.hp.agent,24)
  assert.equal(r.state.armor.human,6)
  // 火引：对手已有灼烧时改为点燃 3 层（叠加）；回合切换后立即结算一次灼烧
  r=cfg.apply(battle({yourHand:['c22'],foeHand:['c01']}),'c22','')
  assert.equal(r.state.hp.agent,29) // 点燃 1 层，对手回合开始时结算 1 点
  assert.equal(r.state.burn.agent,0)
  r=cfg.apply(battle({yourHand:['c22'],foeHand:['c01'],burn:{human:0,agent:2}}),'c22','')
  assert.equal(r.state.hp.agent,25) // 2 + 3 = 5 层，结算 5 点
  assert.equal(r.state.burn.agent,4)
  // 引爆符：2 点无视护甲 + 每层灼烧 2 点，然后清空灼烧
  r=cfg.apply(battle({yourHand:['c23'],foeHand:['c01'],burn:{human:0,agent:3},armor:{human:0,agent:10}}),'c23','')
  assert.equal(r.state.hp.agent,22) // 2 + 3*2
  assert.equal(r.state.armor.agent,10)
  assert.equal(r.state.burn.agent,0)
  // 破势符施加 2 层易伤；星轨弩对有易伤目标 +4 且易伤触发 +2、消耗 1 层
  r=cfg.apply(battle({yourHand:['c24'],foeHand:['c01']}),'c24','')
  assert.equal(r.state.hp.agent,29)
  assert.equal(r.state.vuln.agent,2)
  r=cfg.apply(battle({yourHand:['c28'],foeHand:['c01'],vuln:{human:0,agent:2}}),'c28','')
  assert.equal(r.state.hp.agent,22) // 2 + 4 + 2
  assert.equal(r.state.vuln.agent,1)
  // 连携：本回合未出牌时无加成；疾风斩额外行动后再出连环匕触发连携
  r=cfg.apply(battle({yourHand:['c25'],foeHand:['c01'],turnPlays:{human:0,agent:0}}),'c25','')
  assert.equal(r.state.hp.agent,28)
  r=cfg.apply(battle({yourHand:['c25'],foeHand:['c01'],turnPlays:{human:1,agent:0}}),'c25','')
  assert.equal(r.state.hp.agent,25)
  let f=battle({yourHand:['c13','c25'],foeHand:['c01']})
  r=cfg.apply(f,'c13','')
  assert.equal(r.turn,'human')
  assert.equal(r.state.turnPlays.human,1)
  r=cfg.apply(r,'c25','')
  assert.equal(r.state.hp.agent,23) // 疾风斩 2 + 连环匕 2+3
  // 背水与斩杀
  r=cfg.apply(battle({yourHand:['c26'],foeHand:['c01'],hp:{human:12,agent:30}}),'c26','')
  assert.equal(r.state.hp.agent,22)
  r=cfg.apply(battle({yourHand:['c26'],foeHand:['c01'],hp:{human:13,agent:30}}),'c26','')
  assert.equal(r.state.hp.agent,26)
  r=cfg.apply(battle({yourHand:['c27'],foeHand:['c01'],hp:{human:30,agent:10}}),'c27','')
  assert.equal(r.state.hp.agent,2)
  r=cfg.apply(battle({yourHand:['c27'],foeHand:['c01'],hp:{human:30,agent:11}}),'c27','')
  assert.equal(r.state.hp.agent,7)
  // 易伤只消耗一层且在新回合重置本回合出牌数
  r=cfg.apply(battle({yourHand:['c25'],foeHand:['c02'],turnPlays:{human:1,agent:3}}),'c25','')
  assert.equal(r.turn,'agent')
  assert.equal(r.state.turnPlays.agent,0)
})
