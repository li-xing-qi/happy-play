import {createInterface} from 'node:readline'
import {randomUUID} from 'node:crypto'
import {createRuntime} from '../dsh/index.mjs'

const {tool,dispose}=createRuntime()
const info={name:'happy-play',version:'0.8.0'}
const legacy=['2025-11-25','2025-06-18','2025-03-26','2024-11-05']
const modern='2026-07-28'
const capabilities={tools:{listChanged:false}}
const active=new Map()
const input=createInterface({input:process.stdin,crlfDelay:Infinity})
const schema=structuredClone(tool.parameters)
schema.properties.open.description='用户要求打开游戏时传 true，默认仅返回网址。'
schema.properties.room.description='status、turn、stop 必须传本局 start 返回的 room。'
const definition={name:tool.name,description:tool.description+' 调用 status、turn、stop 必须传 room。',inputSchema:schema}
const write=(id,body)=>process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,...body})+'\n')
const failure=(id,code,message,data)=>write(id,{error:{code,message,data}})
const text=(text,isError=false)=>({content:[{type:'text',text}],isError})

async function call(args,signal){
  if(!args||typeof args!=='object'||Array.isArray(args))throw Error('Expected arguments')
  for(const [k,v] of Object.entries(args)){
    if(!Object.hasOwn(schema.properties,k))throw Error('Unknown argument')
    const {type}=schema.properties[k]
    if(type==='integer'?!Number.isSafeInteger(v):typeof v!==type)throw Error('Invalid '+k)
  }
  const {op,room}=args
  if(['turn','status','stop','scratch'].includes(op)&&!room)throw Error('请传本局 room')
  // A desktop client may multiplex chats on one stdio process.
  // Mint a fresh capability for each start, never accept a caller-selected id.
  const id=op==='start'?randomUUID():room
  let result=await tool.execute({...args,open:args.open===true},{agent:{id},roomId:id,signal})
  if(op==='guide')result+='\n桌面版附加要求：start 只在用户希望打开游戏时传 open=true。status、turn、stop 均需 room。'
  return text(result)
}
async function dispatch(line){
  let req
  try{req=JSON.parse(line)}catch{return failure(null,-32700,'Parse error')}
  if(req?.jsonrpc!=='2.0'||typeof req.method!=='string')return failure(null,-32600,'Invalid request')
  const {id,method,params}=req
  if(id===undefined){
    if(method==='notifications/cancelled')active.get(params?.requestId)?.abort()
    return
  }
  if(!(typeof id==='string'||Number.isSafeInteger(id))||active.has(id))
    return failure(null,-32600,'Invalid request id')
  const version=params?._meta?.['io.modelcontextprotocol/protocolVersion']
  if(version&&version!==modern&&!legacy.includes(version))
    return failure(id,-32022,'Unsupported protocol version',{requested:version,supported:[modern,...legacy]})
  const reply=result=>write(id,{result})
  switch(method){
    case 'initialize':return reply({protocolVersion:legacy.includes(params?.protocolVersion)?params.protocolVersion:legacy[0],
      capabilities,serverInfo:info})
    case 'server/discover':return reply({supportedVersions:[modern,...legacy],capabilities,
      _meta:{'io.modelcontextprotocol/serverInfo':info}})
    case 'ping':return reply({})
    case 'tools/list':return reply({tools:[definition]})
    case 'tools/call':{
      if(params?.name!==tool.name)return failure(id,-32602,'Unknown tool')
      const ctrl=new AbortController()
      active.set(id,ctrl)
      try{
        const result=await call(params.arguments,ctrl.signal)
        if(!ctrl.signal.aborted)reply(result)
      }catch(err){
        if(!ctrl.signal.aborted)reply(text(err.message,true))
      }finally{active.delete(id)}
      return
    }
    default:return failure(id,-32601,'Method not found')
  }
}
input.on('line',line=>dispatch(line).catch(()=>failure(null,-32603,'Internal error')))
function shutdown(){
  for(const ctrl of active.values())ctrl.abort()
  dispose()
}
input.once('close',shutdown)
for(const sig of ['SIGINT','SIGTERM'])process.once(sig,()=>{input.close();process.stdin.pause()})
