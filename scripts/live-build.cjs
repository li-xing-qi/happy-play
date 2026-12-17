const fs=require('node:fs')
const path=require('node:path')
const pilot=require('../sdk/pilot.cjs')
module.exports=function liveBuild(source,script){
  const live=/\bHappyLive\s*\(/.test(source)
  if(!live){
    if(script!==undefined)throw Error('Strategy needs a HappyLive page')
    return ''
  }
  if(script===undefined&&source.includes('<!-- HAPPYPLAY:pilot -->'))
    throw Error('Missing pilot. Provide the companion strategy JSON with this page.')
  const code=['pilot.cjs','live.js'].map(f=>fs.readFileSync(path.resolve(__dirname,'../sdk',f),'utf8')).join('\n')
  const defaults=script===undefined?'':'\nwindow.HappyPilotDefaults='+JSON.stringify(pilot.check(script)).replaceAll('<','\\u003c')+';'
  return '\n'+code+defaults
}
