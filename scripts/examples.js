const fs=require('node:fs')
const path=require('node:path')
const {execFileSync}=require('node:child_process')
const root=path.resolve(__dirname,'..')
const text=file=>fs.readFileSync(path.join(root,file),'utf8').replaceAll('\r\n','\n')
const check=process.argv.includes('--check')
const version=require('../package.json').version
for(const file of ['plugin.json','dsh/manifest.json','chatgpt/server.mjs','dsh/index.mjs','scripts/play.js','SKILL.md','skills/happy-play/SKILL.md']){
  const actual=file.endsWith('.json')?JSON.parse(text(file)).version:
    text(file).match(/(?:version:\s*["']|HappyPlay )(\d+\.\d+\.\d+)/)?.[1]
  if(actual!==version)throw Error('Expected version '+version+' in '+file)
}
const tmp=fs.mkdtempSync(path.join(root,'.happy-test-'))
try{
  const examples=[['orbit','game'],['word-duel','word-duel'],['collector','collector'],['poop-brawl','poop-brawl'],['star-duel','star-duel']]
  for(const [name,out] of examples){
    const dest=out+'.html'
    const args=['scripts/build.js','examples/'+name+'.html',path.join(tmp,dest)]
    if(name==='collector')args.push('examples/collector.pilot.json')
    execFileSync(process.execPath,args,{cwd:root})
    const content=fs.readFileSync(args[2],'utf8').replaceAll('\r\n','\n')
    if(!check)fs.writeFileSync(path.join(root,dest),content)
    else if(text(dest)!==content)throw Error(dest+' is stale. Run npm run build and commit the output.')
  }
  console.log('HappyPlay '+version+' • '+examples.length+' examples '+(check?'verified':'built'))
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
