// Run from the isolated, source-bound reference builds. Keep sampling
// separate from wall-clock measurements. Never read a graphics attachment.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'

const [kind,...paths]=process.argv.slice(2)
assert(['observe','time'].includes(kind) && paths.length===3,
       'node bench/probe.mjs observe|time ORIGINAL.exe SERVICE.exe TRANSFERS.exe')
const [original,service,transfers]=paths.map(x=>resolve(x))
for(const file of [original,service,transfers])console.log(file,createHash('sha256').update(readFileSync(file)).digest('hex'))
const seed=6221105
function profile(exe,mode,n,sample=false) {
  const args=['--profile',String(n),'--seed',String(seed),'--case',String(mode)]
  if(sample)args.push('--samples')
  const t=performance.now()
  console.log(new Date().toISOString(),exe,...args)
  const r=spawnSync(exe,args,{encoding:'utf8',windowsHide:true,timeout:240000})
  if(r.error)throw r.error
  process.stdout.write(r.stdout);process.stderr.write(r.stderr)
  console.log('exit',r.status,'process_ms',(performance.now()-t).toFixed(3))
  assert.equal(r.status,0)
  const sum=Number(r.stdout.match(/^sum=(-?\d+)/m)?.[1])
  assert(Number.isSafeInteger(sum))
  const values=[]
  if(sample){
    for(const row of r.stdout.matchAll(/^steps (\d+) ([-\d ]+)/gm)){
      assert.equal(Number(row[1]),values.length)
      values.push(...row[2].split(' ').map(Number))
    }
    assert.equal(values.length,n)
    assert.equal(values.reduce((a,b)=>a+b,0),sum)
  }
  return {values,sum}
}
const old=[1737604,3602873,492819,730560,2047]
if(kind==='observe'){
  for(const [id,sum] of old.entries()){
    const n=id===4?960:720
    assert.equal(profile(original,id,n,true).sum,sum)
    if(id<4)assert.equal(profile(service,id*1000000+8192,n,true).sum,sum)
  }
  const water=profile(original,32,9,true).values
  assert.equal(water[0],water.slice(1,8).reduce((a,b)=>a+b,0))
  assert.equal(water[5],water[8])
  for(const mode of [33,34])for(const cap of [4096,8192,16384,40960,81920]){
    const id=mode*1000000+cap
    const n=48
    const demand=profile(service,id,n,true)
    const moves=profile(transfers,id,n,true)
    assert(demand.values.every(v=>v>=0 && v<=cap))
    assert.equal(demand.values[0],cap)
    assert(moves.values.every(v=>v>0))
    console.log('observation',mode,cap,'tiles',demand.sum,'transfers',moves.sum)
  }
}else{
  for(const id of [0,1,2,3])assert.equal(profile(original,id,720).sum,old[id])
  for(const mode of [33,34]){
    for(const budget of [4096,8192,16384,40960,81920]){
      const {sum}=profile(service,mode*1000000+budget,48)
      console.log('service',mode,budget,sum,'positions',64*sum)
    }
  }
}
