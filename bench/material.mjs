// Observe application-owned gameplay state from the bounded diagnostic ABI.
// No rendering resource is mapped. The executable itself owns the tests.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {resolve} from 'node:path'

const [mode,...paths]=process.argv.slice(2)
assert(['validate','compare','time','profile','full'].includes(mode) && paths.length>0,
       'node bench/material.mjs validate|compare|time|profile|full PLAYER.exe [VARIANT.exe ...]')
const players=paths.map(p=>resolve(p))
for(const file of players)console.log(file,createHash('sha256').update(readFileSync(file)).digest('hex'))
const observing=mode==='validate'||mode==='compare'
const parse=s=>s.split(' ').map(Number)
function run(player,steps,scene,budget=81920,variant=0,graphics=true,seed=6221105){
  const scenario=scene+100*(variant+(observing?2:0))
  const id=budget==null?scenario:scenario*1000000+budget
  const args=['--workload','--seed',String(seed),'--case',String(id),'--probe',String(steps)]
  if(!graphics)args.push('--compute-only')
  if(observing)args.push('--validation','--samples')
  if(mode==='time'||mode==='full')args.push('--frame-times')
  console.log(new Date().toISOString(),player,...args)
  const r=spawnSync(player,args,{encoding:'utf8',windowsHide:true,timeout:240000,maxBuffer:16*1024*1024})
  if(r.error)throw r.error
  process.stdout.write(r.stdout);process.stderr.write(r.stderr)
  assert.equal(r.status,0)
  assert(r.stdout.includes('submitted='+steps+' retries='))
  const last=parse(r.stdout.match(/^device report ([-\d ]+)\r?$/m)?.[1]??'')
  assert.equal(last.length,64)
  const rows=Array.from(r.stdout.matchAll(/^retired (\d+) ([-\d ]+)\r?$/gm),([,i,s],k)=>{
    assert.equal(Number(i),k)
    return parse(s)
  })
  if(observing){
    assert.equal(rows.length,steps)
    assert.deepEqual(rows.at(-1),last)
  }
  if(budget===81921){
    assert.equal(last[1],1)
    assert.deepEqual(last.slice(33,35),[81921,81920])
    for(const i of [3,4,6,12,13,18])assert.equal(last[i],0)
    return rows
  }
  const cap=budget??1048576
  let service=0n,accepted=0n
  for(const [i,row] of (observing?rows:[last]).entries()){
    const step=observing?i+1:steps
    assert.deepEqual(row.slice(0,3),[0,0,1])
    assert.equal(row[18],step)
    assert.equal(row[4],Math.min(row[3],cap))
    assert.equal(row[5],row[3]-row[4])
    assert.equal(row[12],row[9]+row[10])
    assert(row[7]>=row[12]&&row[8]<=row[7]-row[9]&&row[11]<=row[12])
    assert.deepEqual(row.slice(27,29),[1920,1080])
    if(scene===37){
      assert.equal(row[3],1048576)
      assert.equal(row[29],step*cap)
      assert.equal(row[19],(step*cap)%1048576)
      assert.equal(row[6],0)
    }else if(observing){
      service+=BigInt(row[4])
      accepted+=BigInt(row[12])
      assert.equal(BigInt(row[6]>>>0)+(BigInt(row[31])<<32n),service)
      assert.equal(BigInt(row[13]>>>0)+(BigInt(row[32])<<32n),accepted)
      const inventory={
        33:[786432,0,9216],34:[393216,393216,9216],35:[0,0,0],
        36:[768,0,0],38:[9,2,10],39:[4177936,4177936,94984],
      }
      assert.deepEqual(row.slice(20,24),[...inventory[scene],0])
      if(step===1 && [33,34].includes(scene))assert.equal(row[3],98304)
      if(scene===38 && step===1){
        assert.equal(row[30],1)
        assert.equal(row[11],1)
        assert.equal(row[12],9)
      }
    }
  }
  const tiles=(last[6]>>>0)+last[31]*4294967296
  const moves=(last[13]>>>0)+last[32]*4294967296
  if(scene===35)assert.deepEqual([tiles,moves],[0,0])
  if([33,34,39].includes(scene)&&steps<=48&&cap<=81920)assert.equal(tiles,steps*cap)
  if([33,34,36,39].includes(scene))assert(moves>0)
  if([33,34].includes(scene)&&steps===50&&budget===81920){
    assert(moves>=(scene===33?30787940:30940742))
  }
  const host=Number(r.stdout.match(/^host run through drain us=(\d+)/m)?.[1])
  const ticks=Number(r.stdout.match(/^GPU frame total n=\d+ us=(\d+)/m)?.[1])
  assert(host>0)
  if(!observing)assert(ticks>0)
  console.log('trial',scene,budget,variant,graphics?'render':'compute','steps',steps,
              'tiles',tiles,'accepted',moves,'positions',64*tiles,'host_us',host,
              'gpu_us',ticks,'host_Mpositions_s',(64*tiles/host).toFixed(3),
              'host_Mtransfers_s',(moves/host).toFixed(3))
  return rows
}
if(mode==='validate'){
  for(const exe of players){
    for(const [scene,n,budget] of [[35,3],[36,48],[38,1],[37,14],[37,14,81919],[39,24],[34,6,1],[33,2,81921]])
      run(exe,n,scene,budget)
    for(const scene of [33,34]){
      const normal=run(exe,48,scene)
      for(const variant of [0,1,4])assert.deepEqual(run(exe,48,scene,81920,variant,variant!==0),normal)
      run(exe,50,scene)
    }
    const odd=run(exe,13,34,8191,0,true,-1943811057)
    assert.deepEqual(run(exe,13,34,8191,4,false,-1943811057),odd)
  }
}else if(mode==='compare'){
  assert(players.length>=2)
  for(const [n,scene,cap] of [[1,38,81920],[17,33,81919],[48,34,81920],[8,36,8192]]){
    const original=run(players[0],n,scene,cap)
    for(const exe of players.slice(1))assert.deepEqual(run(exe,n,scene,cap),original)
  }
}else if(mode==='full'){
  for(const exe of players)run(exe,48,39,null)
}else if(mode==='time'){
  for(const [steps,scene,cap] of [[48,33,8192],[48,34,8192],[50,33,81920],[50,34,81920],[192,36,81920],[120,39,81920]])
    for(const exe of players)run(exe,steps,scene,cap)
}else{
  for(const exe of players){
    for(const variant of [0,4])run(exe,128,34,81920,variant)
    run(exe,128,34,81920,0,false)
    for(const variant of [0,1])run(exe,128,36,81920,variant)
  }
}
console.log('Material',mode,'completed')
