const fs = require('node:fs')
const path = require('node:path')
const root = path.resolve(__dirname, '..')
const input = process.argv[2] || path.join(root,'examples/orbit.html')
const output = process.argv[3] || path.join(root,'game.html')
const marker = '<!-- HAPPYPLAY -->'
const source = require('./art.cjs').embed(fs.readFileSync(input,'utf8'),path.join(path.dirname(input),'assets'))
if (source.split(marker).length !== 2 || path.resolve(input) === path.resolve(output))
  throw Error('Use a separate output and exactly one '+marker)
let file=process.argv[4]
if(!file&&source.includes('<!-- HAPPYPLAY:pilot -->')){
  const {dir,name}=path.parse(input)
  file=path.join(dir,name+'.pilot.json')
  if(!fs.existsSync(file))throw Error('Missing strategy: '+file+' (pass a pilot JSON file as argument 3)')
}
if(file&&path.resolve(file)===path.resolve(output))throw Error('Choose a separate output')
const script=file?JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'')):undefined
const sdk = fs.readFileSync(path.join(root, 'sdk/game.js'),'utf8')+require('./live-build.cjs')(source,script)
fs.writeFileSync(output, source.replace(marker, () => '<script>\n'+sdk+'\n</script>'))
console.log(path.resolve(output))
