// Build a temporary graph beside the originals. Never rewrite a source
// unit. Only the generated units owned by this invocation are removed.
import assert from 'node:assert/strict'
import {execFileSync} from 'node:child_process'
import {readFileSync,writeFileSync,lstatSync,unlinkSync,realpathSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'

const [compiler,out,variant,...extra]=process.argv.slice(2)
assert(compiler&&out&&['64','128','256','trials','scale'].includes(variant)&&!extra.length,
  'node bench/workgroup.mjs TRAME NEW.exe 64|128|256|trials|scale')
const app=realpathSync(fileURLToPath(new URL('../',import.meta.url)))
const entry=join(compiler,'tools','tramec-device.mjs')
const unit=name=>join(app,name+'.trame')
const load=name=>readFileSync(unit(name),'utf8').replaceAll('\r','')
const owned=[]
function install(name,contents){
  const file=unit(name)
  writeFileSync(file,contents,{flag:'wx'})
  owned.push([file,contents])
}
let plan=load('main')
function change(before,after){
  assert.equal(plan.split(before).length,2,before)
  plan=plan.replace(before,after)
}
const tests=variant==='trials',scale=variant==='scale'
const [original,count]=plan.match(/^kernels :(\d+) .+$/m)
if(!scale)change(original,original.replace(':'+count+' ',':'+(Number(count)+(tests?2:1))+' ')+' trials')
if(tests)change(' checks sieve ',' trialChecks trialWater sieve ')
let body
if(scale){
  // The number of bits above the material byte limits a packed origin
  // to 2^24 particle positions. Keep the larger masks beyond the entire
  // persistent structure cache. No changes to the movement or tick code.
  const tiles=262144,pages=tiles/256,positions=tiles*64
  const base=17825792,rank=base+2*tiles,page=rank+tiles
  const groups=tiles/32,bits=groups+tiles/1024,book=bits+groups
  const order=book+tiles/1024
  assert.equal(positions,2**24)
  change(' sieve limits packets ',' sieve trials packets ')
  body=load('limits').replace('name limits','name trials')
  for(const [name,value] of Object.entries({TileLimit:tiles,FlowMask:base,FlowRank:rank,
      FlowPage:page,OrderGroups:groups,InletBits:bits,InletPages:book,OrderBase:order})){
    const field=new RegExp('^'+name+' [0-9]+$','gm')
    assert.equal(body.match(field)?.length,1)
    body=body.replace(field,name+' '+value)
  }
  for(const [name,old,value] of [
    ['work',base,page+pages],['plans',6553600,positions+tiles*16],['payload',5242880,positions],
    ['occupants',81920,tiles],['requests',327680,tiles*4],['streams',9216,order+1024]
  ])change('words '+name+' '+old,'words '+name+' '+value)
  for(const name of ['candidates','jobs','auditBatch'])
    change(name+' 81920 1 1',name+' '+tiles+' 1 1')
  for(const name of ['requeue','serviceAudit','batchPages'])
    change(name+' 320 1 1',name+' '+pages+' 1 1')
  change('capturePool 1 1 1 0 131072 ','capturePool 1 1 1 0 393216 ')
  // The original triangular supply holds 131,584 tiles. Above 131,072
  // use a wider fixture. Each side needs width² setup lanes, 2 × width
  // feed lanes and 8 × (width + 16) + 8 × (width + 8) drain lanes.
  change('feedMap 1024 1 1; sourceRow 8 1 1; drainRows 67 1 1; stocktake 1024 1 1',
         'feedMap 1600 1 1; sourceRow 10 1 1; drainRows 83 1 1; stocktake 1600 1 1')
}else if(tests){
  body=load('bench/trials')
  const setup=Array.from(body.matchAll(/^  fn (startTrial|setup\w+|readyTrial) v ::$/gm),m=>m[1])
  assert.equal(setup[0],'startTrial')
  assert.equal(setup.at(-1),'readyTrial')
  const judges=['judgeTrial','judgeWater']
  const runs=names=>names.map(name=>'  run '+name+' 1 1 1').join('\n')
  change('indirect ::',[
    '  prepareTrial 1 1 1 0 128 :0 :2 state ctl',
    ...setup.map(name=>'  '+name+' 1 1 1 0 16777216 :1 input '+(name==='setupBasin'
      ?':7 ctl state cells queue view status claims':':6 ctl state cells queue view status')),
    '  seedBanks 64 1 1 0 2240 :2 input ctl :2 cells stamps',
    '  auditSurge 64 1 1 0 64 :8 ctl plans payload cells work stamps masks ranks :1 status',
    // Four cells per word plus one row step, for 448 rows per lane.
    '  gaugeBasin 192 1 1 15 2240 :3 ctl cells stamps :1 status',
    '  powerInputs 1 1 1 0 1 :1 ctl :1 trial',
    '  queuedWork 1 1 1 0 1 :1 ctl :1 status',
    '  enableLoads 1 1 1 0 1 :1 ctl :1 state',
    '  judgeShaft 1 1 1 0 128 :3 ctl cells plans :1 status',
    '  meltMask 1 1 1 0 1 :4 ctl requests occupants plans :1 status',
    '  checkEdges 256 1 1 0 1 :2 cells ctl :1 status',
    ...judges.map(name=>'  '+name+' 1 1 1 0 16777216 :4 input ctl stamps streams :4 state cells queue status'),
    'indirect ::'].join('\n'))
  change('  run exercise 1 1 1','  run exercise 1 1 1\n  run powerInputs 1 1 1')
  change('  run testWorld 1 1 1','  run testWorld 1 1 1\n'+runs(setup)+'\n  run seedBanks 3 1 1')
  change('      via commitFlow jobs','      via commitFlow jobs\n      via auditSurge jobs')
  change('      via repeatFlow turn','      via repeatFlow turn\n      via judgeShaft turn')
  change('    via identify candidates','    via identify candidates\n    via meltMask turn')
  // Only these isolated islands need the live terrain guard. Select
  // collapse after the clock has already disabled unrelated town work.
  change('    run loadInputs 1 1 1','    via enableLoads turn\n    run loadInputs 1 1 1')
  // The legacy scheduler tests intentionally enqueue empty pages. Observe
  // the actual prefix and budget decision on that bank before pruning it.
  // Tally and planWork only prepare scratch. The normal graph recomputes
  // both after sifting and reports only physical service in word 43.
  change('    via siftDemand maskWords',[
    '    via tally pages','    run planWork 1 1 1','    via queuedWork turn',
    '    via siftDemand maskWords'].join('\n'))
  change('  run layoutFrame 1 1 1','  run checkEdges 64 1 1\n'+runs(judges)+'\n  run gaugeBasin 1 1 1\n  run layoutFrame 1 1 1')
}else{
  for(const entry of ['offerFlow','resolveFlow','commitFlow'])
    change('  '+entry+' 64 1 1','  '+entry+' '+variant+' 1 1')
  // Audit gameplay mutations over a frame, including ticks that already
  // cleared a service bank. Only the shape checks keep this extra copy.
  change('words masks 65536','words priorMaterials 16777216; words masks 65536')
  change('  run layoutFrame 1 1 1','  run auditActivity 65536 1 1\n  run layoutFrame 1 1 1')
  body=`!c2 (
name trials
const ()
decls :
  fn prepareTrial v ::
    put ctl DLanes ${variant}; ret
  fn auditActivity v ::
    let i gid 0; let packed cells.i
    if ne priorMaterials.i packed ::
      if and ne view.16 0 eq view.15 ctl.DGeneration ::
        let t >>> i 4; let slot >>> t 5
        let live or queue.slot get queue ++ BankSize slot
        if eq and or live get masks ++ FrameTiles slot << 1 and t 31 0 ::
          atomOr status 1 1048576
      put priorMaterials i packed
    ret
)
`
  change('indirect ::','  prepareTrial 1 1 1 0 1 :0 :1 ctl\n'+
    '  auditActivity 256 1 1 0 1 :5 cells queue masks view ctl :2 priorMaterials status\nindirect ::')
}
if(!scale)change('  run newPlayer 1 1 1','  run newPlayer 1 1 1\n  run prepareTrial 1 1 1')
try{
  if(tests){
    // The full scenario graph retains every check. Omit their
    // unused helpers here to stay within Trame's 1,024 functions.
    const checks=load('checks')
    const before=checks.indexOf('  fn padChecks ')
    assert(before>0&&checks.includes("entry 'verify'"))
    let suite=checks.slice(0,before)+"entry 'terrainChecks'\nname trialChecks\n)\n"
    for(const [a,b] of [['inventoryWater','at'],['poles','alloyReaction'],['reactions','matureTrees'],['grove','edgePlanting'],
        ['margins','cameraChecks'],['controls','edgeScatter'],['conservation','single']]){
      const from=suite.indexOf('  fn '+a+' '),to=suite.indexOf('  fn '+b+' ')
      assert(from>0&&to>from)
      suite=suite.slice(0,from)+suite.slice(to)
    }
    install('trialChecks',suite.replace('active:1 bank:1 findTouch:2','bank:1'))
    const all=load('waterChecks')
    let water=all
    for(const [a,b] of [['rainGarden','saturatedFloor'],['lavaContact','massAloft'],['closedWater','riverGrove'],['forestFlood','tidalPier']]){
      const from=water.indexOf('  fn '+a+' '),to=water.indexOf('  fn '+b+' ')
      assert(from>0&&to>from)
      water=water.slice(0,from)+water.slice(to)
    }
    install('trialWater',water.replace('name waterChecks','name trialWater'))
  }
  install('trials',body)
  install('trialPlan',plan)
  execFileSync(process.execPath,[entry,app,resolve(out),'trialPlan'],{windowsHide:true,stdio:'inherit'})
}finally{
  for(const [file,contents] of owned.reverse()){
    const s=lstatSync(file)
    assert(s.isFile()&&s.nlink===1&&realpathSync(file)===file)
    assert.equal(readFileSync(file,'utf8'),contents)
    unlinkSync(file)
  }
}
