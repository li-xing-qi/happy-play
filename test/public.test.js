const test=require('node:test')
const assert=require('node:assert/strict')
const bridge=require('../scripts/bridge')
const http=require('node:http')
const fs=require('node:fs')
const os=require('node:os')
const path=require('node:path')
const net=require('node:net')

function restore(t,saved){
  t.after(()=>{
    for(const [key,value] of Object.entries(saved)){
      if(value===undefined)delete process.env[key]
      else process.env[key]=value
    }
  })
}
function call(port,method,urlPath,{host,origin,headers={},body}={}){
  return new Promise((resolve,reject)=>{
    const h={...headers}
    if(host)h.Host=host
    if(origin)h.Origin=origin
    let data=null
    if(body!==undefined){data=JSON.stringify(body);h['Content-Type']='application/json';h['Content-Length']=Buffer.byteLength(data)}
    const req=http.request({hostname:'127.0.0.1',port,path:urlPath,method,headers:h},res=>{
      let buf='';res.setEncoding('utf8');res.on('data',c=>buf+=c);res.on('end',()=>resolve({status:res.statusCode,headers:res.headers,body:buf}))
    })
    req.on('error',reject);req.end(data)
  })
}
function freePort(){
  return new Promise((resolve,reject)=>{
    const s=net.createServer()
    s.once('error',reject)
    s.listen(0,'127.0.0.1',()=>{const {port}=s.address();s.close(()=>resolve(port))})
  })
}

test('public host exposes only the room page on the fixed room and keeps control endpoints private',async t=>{
  const saved={HP_ROOM:process.env.HP_ROOM,HP_PUBLIC_HOST:process.env.HP_PUBLIC_HOST,HP_PORT:process.env.HP_PORT,PORT:process.env.PORT}
  restore(t,saved)
  const roomId='b'.repeat(48)
  process.env.HP_ROOM=roomId
  process.env.HP_PUBLIC_HOST='demo.example'
  process.env.HP_PORT='0'
  delete process.env.PORT
  const room=await bridge('page')
  t.after(room.close)
  const port=Number(new URL(room.origin).port)
  assert.equal(room.url,'http://127.0.0.1:'+port+'/'+roomId+'/')
  assert.equal(room.origin.includes(roomId),false)

  let r=await call(port,'GET','/',{host:'demo.example'})
  assert.equal(r.status,302)
  assert.equal(r.headers.location,'/'+roomId+'/')
  r=await call(port,'GET','/',{host:'evil.example'})
  assert.equal(r.status,403)
  r=await call(port,'GET','/'+roomId+'/',{host:'demo.example'})
  assert.equal(r.status,200)
  assert.equal(r.body,'page')

  const page=async(route,body,extra={})=>{
    const res=await call(port,'POST','/'+roomId+'/'+route,{host:'demo.example',origin:'https://demo.example',body,...extra})
    return {...res,json:res.body?JSON.parse(res.body):null}
  }
  r=await page('sync',{turn:'human',state:{},revision:0,actions:['a']})
  assert.equal(r.status,200)
  assert.equal(r.json.ok,true)
  r=await page('sync',{resume:true},{origin:'https://evil.example'})
  assert.equal(r.status,403)
  r=await page('sync',{turn:'agent',state:{},revision:1,actions:['a']})
  assert.equal(r.json.ok,true)

  // 控制通道仍然只能在带 Bearer 的本机请求上使用
  r=await page('observe',{})
  assert.equal(r.status,404)
  r=await page('stats',{})
  assert.equal(r.status,404)
  r=await call(port,'POST','/observe',{host:'127.0.0.1:'+port,headers:{Authorization:'Bearer '+room.control},body:{}})
  assert.equal(r.status,200)
  assert.equal(JSON.parse(r.body).frame.revision,1)
  r=await call(port,'POST','/action',{host:'127.0.0.1:'+port,headers:{Authorization:'Bearer '+room.control},body:{revision:1,move:'a',say:'你好'}})
  assert.equal(r.status,200)

  // 页面短轮询通过 resume + poll 取回待执行动作与回执
  r=await page('sync',{resume:true,poll:true})
  assert.equal(r.status,200)
  assert.equal(r.json.frame.revision,1)
  assert.equal(r.json.action.move,'a')
  assert.equal(r.json.action.say,'你好')
  assert.ok(r.json.receipt)
})

test('HP_PORT binds the requested loopback port and HP_ROOM resumes from the journal',async t=>{
  const saved={HP_ROOM:process.env.HP_ROOM,HP_PUBLIC_HOST:process.env.HP_PUBLIC_HOST,HP_PORT:process.env.HP_PORT,PORT:process.env.PORT}
  restore(t,saved)
  delete process.env.HP_PUBLIC_HOST
  delete process.env.PORT
  const roomId='c'.repeat(48)
  process.env.HP_ROOM=roomId
  const file=path.join(os.tmpdir(),'hp-public-'+process.pid+'-'+Date.now()+'.ndjson')
  t.after(()=>{for(const f of [file,file+'.lock'])try{fs.rmSync(f,{recursive:true,force:true})}catch{}})
  const port1=await freePort()
  process.env.HP_PORT=String(port1)
  const first=await bridge('page',()=>{},undefined,undefined,{file})
  assert.equal(first.url,'http://127.0.0.1:'+port1+'/'+roomId+'/')
  assert.equal((await fetch(first.url+'sync',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({turn:'human',state:{},revision:0,actions:['a']})})).status,200)
  first.close()

  const port2=await freePort()
  process.env.HP_PORT=String(port2)
  const second=await bridge('page',()=>{},undefined,undefined,{file,resume:true})
  t.after(second.close)
  assert.equal(second.url,'http://127.0.0.1:'+port2+'/'+roomId+'/')
  const resumed=await (await fetch(second.url+'sync',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({resume:true})})).json()
  assert.equal(resumed.frame.revision,0)
  assert.equal(resumed.frame.turn,'human')
})
