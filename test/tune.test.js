const test=require('node:test')
const assert=require('node:assert/strict')
const fs=require('node:fs')
const path=require('node:path')
const os=require('node:os')
const {execFileSync}=require('node:child_process')
const pilot=require('../sdk/pilot.cjs')

const base={interval:10,on:['help'],rules:[{do:'stay'}]}
const check=script=>pilot.check(script,['stay'],['help'])

test('pilot tune accepts bounded primitives and rejects unsafe shapes',()=>{
  const ok=check({...base,tune:{speed:1.25,brave:false,label:'fast'}})
  assert.deepEqual(ok.tune,{speed:1.25,brave:false,label:'fast'})
  assert.equal(pilot.decide(ok,{}),'stay')
  for(const bad of [[],null,{a:null},{a:{nested:1}},{a:NaN},{a:Infinity},{a:'x'.repeat(49)},{'1bad':1},{'bad name':1}]){
    assert.throws(()=>check({...base,tune:bad}),/Invalid tune|tune/)
  }
  const big={}
  for(let i=0;i<31;i++)big['k'+i]=i
  assert.throws(()=>check({...base,tune:big}),/tune/)
})

test('poop-brawl builds with its sibling strategy and embeds tune defaults',t=>{
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),'hp-tune-'))
  t.after(()=>fs.rmSync(tmp,{recursive:true,force:true}))
  const root=path.resolve(__dirname,'..')
  const out=path.join(tmp,'poop-brawl.html')
  execFileSync(process.execPath,[path.join(root,'scripts/build.js'),path.join(root,'examples/poop-brawl.html'),out],{cwd:root})
  const built=fs.readFileSync(out,'utf8').replaceAll('\r\n','\n')
  assert.match(built,/window\.HappyPilotDefaults=/)
  assert.match(built,/"tune":\{/)
  assert.equal(built,fs.readFileSync(path.join(root,'poop-brawl.html'),'utf8').replaceAll('\r\n','\n'))
  // 没有策略文件时必须拒绝构建带 HAPPYPLAY:pilot 的页面
  fs.copyFileSync(path.join(root,'examples/poop-brawl.html'),path.join(tmp,'bad.html'))
  assert.throws(()=>execFileSync(process.execPath,[path.join(root,'scripts/build.js'),path.join(tmp,'bad.html'),path.join(tmp,'bad-out.html')],{cwd:tmp,stdio:'pipe'}))
})
