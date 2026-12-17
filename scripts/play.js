const fs=require('node:fs')
const path=require('node:path')
const {spawn}=require('node:child_process')
const [cmd,...args]=process.argv.slice(2)
const dir=path.resolve('.happy-play'), file=path.join(dir,'session.json')
async function main(){
  if(cmd==='--version')return console.log('HappyPlay 0.7.0')
  if(cmd==='start'){
    const input=args.find(a=>!a.startsWith('--')) || path.resolve(__dirname,'../game.html')
    const html=fs.readFileSync(input,'utf8')
    fs.mkdirSync(dir,{recursive:true,mode:0o700})
    if(fs.lstatSync(dir).isSymbolicLink())throw Error('Refusing linked session directory')
    if(!fs.existsSync(path.join(dir,'.gitignore')))fs.writeFileSync(path.join(dir,'.gitignore'),'*\n',{flag:'wx'})
    if(fs.existsSync(file)){
      const {pid}=JSON.parse(fs.readFileSync(file))
      try{process.kill(pid,0)}catch(e){
        if(e.code!=='ESRCH') throw e
        fs.unlinkSync(file)
      }
      if(fs.existsSync(file)) throw Error('Session active. Use stop first.')
    }
    if(args.includes('--memory')&&args.includes('--resume'))throw Error('Choose --memory or --resume')
    const opts=args.includes('--memory')?{}:{file:path.join(dir,'frames.ndjson'),resume:args.includes('--resume')}
    const room=await require('./bridge')(html,()=>fs.rmSync(file,{force:true}),undefined,undefined,opts)
    try{
      fs.writeFileSync(file,JSON.stringify({...room,pid:process.pid}),{flag:'wx',mode:0o600})
    }catch(e){console.error(e.message);process.exit(1)}
    for(const sig of ['SIGINT','SIGTERM']) process.on(sig,room.close)
    console.log(room.url)
    if(args.includes('--open')){
      const win=process.platform==='win32'
      const child=spawn(win?'rundll32.exe':process.platform==='darwin'?'open':'xdg-open',
        win?['url.dll,FileProtocolHandler',room.url]:[room.url],{stdio:'ignore',windowsHide:true})
      child.on('error',()=>console.error('Open the printed URL manually.'))
      child.unref()
    }
    return
  }
  if(!['turn','observe','action','stats','scratch','stop'].includes(cmd))
    throw Error('start [game.html] [--resume|--memory] [--open] | turn [--once|--budget MS] [--scratch TEXT] [--pilot FILE] [REV MOVE [SAY]] | observe [--wait] | action REV MOVE [SAY] | scratch TEXT | stats | stop')
  const {origin,control}=JSON.parse(fs.readFileSync(file))
  if(!/^http:\/\/127\.0\.0\.1:\d+$/.test(origin))throw Error('Invalid origin')
  let once=false,budget=240000,notes,after,pilot,waiting=cmd==='turn'
  if(['turn','observe','action'].includes(cmd)){
    while(args[0]?.startsWith('--')){
      const option=args.shift()
      if(option==='--once')once=true
      else if(option==='--wait'&&cmd==='observe')waiting=true
      else if(option==='--budget')budget=Number(args.shift())
      else if(option==='--after')after=Number(args.shift())
      else if(option==='--scratch'&&args.length)notes=args.shift()
      else if(option==='--pilot'&&args.length)pilot=JSON.parse(fs.readFileSync(args.shift(),'utf8').replace(/^\uFEFF/,''))
      else throw Error('Invalid option: '+option)
    }
  }
  if(!Number.isSafeInteger(budget)||budget<1||budget>300000)throw Error('Budget must be 1..300000 ms')
  if(pilot!==undefined&&(!['action','turn'].includes(cmd)||args[1]!=='update'))throw Error('Use --pilot FILE REV update [SAY]')
  if(notes!==undefined&&!(cmd==='action'||cmd==='turn'&&args.length))throw Error('Use scratch TEXT to save notes without a move')
  if(after!==undefined&&(!waiting||args.length||!Number.isSafeInteger(after)||after<0))throw Error('Expected turn --after REV')
  const body=cmd==='scratch'?{scratch:args[0]}:{wait:waiting,after}
  async function request(route,payload){
    const res=await fetch(origin+'/'+route,{method:'POST',redirect:'error',
      headers:{authorization:'Bearer '+control,'content-type':'application/json'},
      body:JSON.stringify(payload),signal:AbortSignal.timeout(25000)})
    const view=await res.json()
    if(!res.ok){process.exitCode=1;console.log(JSON.stringify(view));return}
    return view
  }
  // Submit exactly once before waiting. Never replay the move on renewal.
  if(cmd==='action'||(cmd==='turn'&&args.length)){
    if(args.length<2||!/^\d+$/.test(args[0]))throw Error('Expected REV MOVE [SAY]')
    const ack=await request('action',{revision:Number(args[0]),move:args[1],say:args.slice(2).join(' '),scratch:notes,pilot})
    if(!ack)return
    if(cmd==='action')return console.log(JSON.stringify(ack))
  }
  // Renew short bridge polls locally so a quiet player need not prompt the agent.
  const deadline=Date.now()+(once?0:budget)
  do {
    if(waiting&&!once)body.waitMs=Math.max(1,Math.min(19000,deadline-Date.now()))
    const view=await request(waiting?'observe':cmd,body)
    if(!view)return
    if(view.paused)view.next='已等待 5 分钟，暂停等候，保留房间。玩家操作后可以继续。'
    if(view.rejected)view.next='页面拒绝了上个动作。检查动作和发言，使用当前 revision 修正后再提交。'
    if(waiting && !view.paused && !view.closing && (view.frame?.turn!=='over'||view.awaitingRematch) &&
        (view.frame?.turn!=='agent'||view.queued)){
      if(Date.now()<deadline)continue
      view.waiting=true
      view.next=view.awaitingRematch?'继续用 turn --after '+after+' 等待重赛。':'本局仍在进行。立即执行 turn 等待，不要要求玩家发消息或重复提交动作。'
    }
    console.log(JSON.stringify(view))
    return
  }while(true)
}
main().catch(e=>{console.error(e.code==='ENOENT'?'Missing game or session. Run build then start.':e.message);process.exitCode=1})
