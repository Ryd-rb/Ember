// Run from the isolated, source-bound reference builds. Keep sampling
// separate from wall-clock measurements. Never read a graphics attachment.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {timeline,stats} from './pace.mjs'
import {run,craftedTypes} from './world.mjs'

const [kind,...paths]=process.argv.slice(2)
const series=kind==='sustained'
// Each part is one complete workload in one round, with the original
// warmup and alternating order. Only all six parts can give a verdict.
const paired=series||kind==='present'
let part=0,logs
if(paired&&paths.at(-2)==='--part'){
  assert(/^[1-6]$/.test(paths.at(-1)),'--part expects 1 through 6')
  part=Number(paths.pop())
  paths.pop()
}else if(paired&&paths.includes('--join')){
  logs=paths.splice(paths.indexOf('--join')+1)
  paths.pop()
  assert.equal(logs.length,6,'--join expects six logs in order')
}
assert(series?paths.length===4:['seed','behavior','tasks','present'].includes(kind)?paths.length===2:
  ['observe','time','race'].includes(kind)&&paths.length===3,
       'probe.mjs seed|behavior|tasks REFERENCE DEVICE, present ORIGINAL DEVICE, observe|time|race ORIGINAL_OR_DEVICE SERVICE TRANSFERS, or sustained DEVICE SERVICE TRANSFERS TUNED_SERVICE')
const [original,service,transfers,tuned]=paths.map(x=>resolve(x))
const digest=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
const sources=paths.map(digest)
for(const [i,file] of paths.entries())console.log(file,sources[i])
const seed=6221105
const trials=part?[Math.ceil(part/2)]:[1,2,3]
const modes=series?[33,34]:[2,3]
const order=(items,trial)=>trial===2?items.slice().reverse():items
const rounds=[1,2,3].flatMap(trial=>order(modes,trial).map(mode=>({trial,mode})))
const selected=part?[rounds[part-1].mode]:modes
const records=[]
const label=series?'sustained':'presented'
function record(row){
  records.push(row)
  console.log(label,JSON.stringify(row))
}
const scriptHashes=()=>['probe','world','pace'].map(name=>digest(new URL(name+'.mjs',import.meta.url)))
const scripts=scriptHashes()
function receipt(index,rows){
  return createHash('sha256').update(JSON.stringify([kind,sources,scripts,index,rows])).digest('hex')
}
function joinParts(){
  for(const [i,file] of logs.entries()){
    const lines=readFileSync(file,'utf8').split(/\r?\n/)
    const rows=lines.filter(s=>s.startsWith(label+' ')).map(s=>JSON.parse(s.slice(label.length+1)))
    assert.equal(rows.length,series?3:2)
    const end=lines.filter(s=>s.startsWith('partial '))
    assert.deepEqual(end,['partial '+(i+1)+' '+receipt(i+1,rows)],'incomplete or mismatched part '+(i+1))
    rows.forEach(record)
  }
}
function compare(){
  const players=series?['portable','tuned','render']:[false,true]
  const schedule=rounds.flatMap(({trial,mode})=>order(players,trial).map(player=>[trial,mode,player]))
  assert.deepEqual(records.map(r=>[r.trial,r.mode,series?r.name:r.device]),schedule)
  const outcomes=new Map()
  for(const [i,r] of records.entries()){
    assert(r.warmLowerMs>=10000&&r.lowerMs>=60000)
    assert(r.finish>r.start&&(!i||r.start>=records[i-1].finish))
    if(series){
      assert(r.moved>=30_000_000&&r.ticks>0&&r.completionMs.n>0)
      assert.equal(r.minimumMs.n,r.completionMs.n)
      assert(Math.abs(r.lowerMs-r.minimumMs.sum)<0.001)
    }else{
      assert(r.frames>0&&r.frames===720*r.windows.length)
      assert.equal(r.initMs.n,r.windows.length)
    }
    const key=r.mode+' '+(series?r.name:r.device)
    const result=series?[r.ticks,r.moved]:r.target
    if(outcomes.has(key))assert.deepEqual(result,outcomes.get(key),'workload changed between trials')
    outcomes.set(key,result)
  }
  if(series){
    for(const mode of modes){
      const results=records.filter(r=>r.mode===mode)
      const rendering=results.filter(r=>r.name==='render')
      const headless=results.filter(r=>r.name!=='render')
      assert.equal(rendering.length,3)
      assert.equal(headless.length,6)
      const at60=Math.max(...rendering.map(r=>Math.max(r.completionMs.p95,r.ticks*1000/60)))
      const floor=Math.min(...headless.map(r=>Math.max(r.minimumMs.median,r.ticks*1000/60)))
      console.log('comparison',JSON.stringify({mode,at60,floor}))
      assert(at60<floor,'faster physical completion at equal clock not established')
    }
  }
}
function readTimes(output,label,n){
  const row=output.split(/\r?\n/).find(line=>line.startsWith(label+' n='))
  assert(row,'missing '+label)
  const values=row.slice(label.length).match(/^ n=(\d+) median=([\d.]+)ms p95=([\d.]+)ms p99=([\d.]+)ms max=([\d.]+)ms$/)
  assert(values,label)
  const [count,median,p95,p99,worst]=values.slice(1).map(Number)
  assert.equal(count,n)
  assert(0<=median&&median<=p95&&p95<=p99&&p99<=worst)
  return {median,p95,p99,worst}
}
function profile(exe,mode,n,sample=false,planet=seed) {
  const args=['--profile',String(n),'--seed',String(planet),'--case',String(mode)]
  if(sample)args.push('--samples')
  if(!series)console.log(new Date().toISOString(),exe,...args)
  const t=performance.now()
  const r=spawnSync(exe,args,{encoding:'utf8',windowsHide:true,timeout:240000})
  if(r.error)throw r.error
  const ms=performance.now()-t
  if(!series&&!['race','behavior','tasks'].includes(kind))process.stdout.write(r.stdout)
  process.stderr.write(r.stderr)
  if(!series)console.log('exit',r.status,'process_ms',ms.toFixed(3))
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
  return {values,sum,ms,...readTimes(r.stdout,'CPU workload',n)}
}
function measureTask(task){
  const run=limit=>{
    const times=[]
    let elapsed=0
    do{
      const r=task()
      assert(r.minWork>0&&r.minWork<=r.ms)
      times.push(r)
      elapsed+=r.minWork
    }while(elapsed<limit)
    return {times,elapsed}
  }
  const start=new Date().toISOString()
  const warm=run(10000)
  const {times,elapsed}=run(60000)
  return {start,warm,times,elapsed}
}
// Compare the two players over the same sequence of submitted workloads.
// The timers start after input polling and end at the return from present.
// Neither build can observe display scanout. Both run without sample output.
function presented(exe,mode,device,expected){
  const n=720
  const args=['--probe',String(n),'--workload','--seed',String(seed),'--case',String(mode)]
  if(device)args.push('--frame-times')
  const start=performance.now()
  const p=spawnSync(exe,args,{encoding:'utf8',windowsHide:true,timeout:240000})
  if(p.error)throw p.error
  const ms=performance.now()-start
  assert.equal(p.status,0,p.stderr.slice(-1200))
  const output=p.stdout+'\n'+p.stderr
  assert.doesNotMatch(output,/VUID-|device compute fault mask|timing samples dropped|[Vv]alidation [Ee]rror/)
  assert.match(output,/^Vulkan device: AMD Radeon\(TM\) 890M Graphics /m)
  const init=output.match(/1920x1080 seed=6221105 initialization=([\d.]+)(s|ms|µs) /)
  assert(init)
  const initMs=Number(init[1])*({s:1000,ms:1,µs:0.001}[init[2]])
  if(device){
    assert.match(output,/^submitted=720 retries=0\r?$/m)
    const row=output.match(/^device report ([-\d ]+)\r?$/m)[1].split(' ').map(Number)
    assert.equal(row.length,192)
    assert.deepEqual([0,1,4,8,21,22,42,61,158].map(i=>row[i]),[0,0,seed,n,1920,1080,0,expected,0])
    readTimes(output,'GPU graphics',n)
  }else{
    assert.match(output,/^presented=720 /m)
    assert(output.includes('workload case='+mode+' sum='+expected+' retries=0'))
  }
  const host=readTimes(output,device?'host submit through present':'update through present',n)
  const gpu=readTimes(output,device?'GPU frame execution':'GPU commands',n)
  return {ms,minWork:n/2*(host.median-0.001),initMs,host,gpu}
}
const old=[1737604,3602873,492819,730560,2047]
if(logs){
  joinParts()
}else if(kind==='seed'){
  const device=resolve(paths[1])
  for(const planet of [6221105,1337,20261222,-123456789,0,-1,2147483647,-2147483648]){
    const {values}=profile(original,81,16,true,planet)
    const [r]=run(device,1,81,['--validation'],planet)
    const actual=[19,20,116,117,118,119,161,162,123,124,122,4,5,6,7,24].map(i=>r[i])
    assert.deepEqual(actual,values,'seed expansion '+planet)
    console.log('Seed state matched',planet)
  }
}else if(kind==='behavior'){
  const table=readFileSync(new URL('../README.trame',import.meta.url),'utf8').split(/\bverify\s*:/).at(-1)
  const expects=[...table.matchAll(/:4 (neg )?(\d+) (\d+) (\d+) (\d+)/g)]
  assert.equal(expects.length,11)
  for(const [,sign,s,m,count,expected] of expects){
    const planet=Number(s)*(sign?-1:1),mode=Number(m),n=Number(count)
    const cpu=profile(original,mode,n,true,planet)
    assert.equal(cpu.sum,Number(expected),'CPU reference changed')
    for(const cap of [8192,81920]){
      const id=(mode||100)*1_000_000+cap
      const rows=run(service,n,id,['--frame-times'],planet)
      const last=rows.at(-1),first=rows.findIndex((r,i)=>r[60]!==cpu.values[i])
      const peak=j=>Math.max(...rows.map(r=>r[j]))
      const sum=j=>rows.reduce((s,r)=>s+r[j],0)
      assert.equal(sum(191),sum(190)+sum(45)+sum(43))
      assert.equal(last[61],rows.reduce((s,r)=>s+r[60],0))
      console.log('trajectory',JSON.stringify({planet,mode,cap,n,cpu:cpu.sum,gpu:last[61],
        firstDifferentStep:first<0?null:first+1,peakUnserved:peak(45),peakReactionsHeld:peak(50),
        scheduled:sum(191),inactive:sum(190),deferred:sum(45),serviced:sum(43),maxAge:peak(149),
        ordered:Array.from({length:16},(_,i)=>sum(100+i)),admitted:sum(116),independent:sum(117),
        maxIntakeAge:last[187],overflow:sum(54),births:last[62],deaths:last[63],houses:last[65],
        rain:last[67],evaporated:last[68],raids:last[70],craftedTypes:craftedTypes(last[92]),deals:last[80]}))
    }
  }
  // Channel 17 accumulates incidents lasting three consecutive walker
  // turns. Check all 135 journal cycles over one day on each planet.
  for(const planet of [seed,20261222,-123456789]){
    const n=8640
    const a=profile(original,31,n,true,planet).values
    const rows=run(service,n,31,['--frame-times'],planet)
    const b=rows.map(r=>r[60])
    for(const [i,r] of rows.entries()){
      assert.equal(r[4],planet)
      assert.equal(r[8],i+1)
      assert.equal(r[42],0)
      assert.equal(r[158],0)
    }
    for(let i=0;i<n;i+=64){
      for(const values of [a,b]){
        assert.equal(values[i],i+1)
        const result=values[i+17]
        assert.equal(result&65535,0,'unsupported walker at step '+(i+18))
        assert((result>>>16)<3,'unsupported group or sustained gap')
      }
      const step=i+64
      if(step===n||planet===seed&&[64,960,1920,3840].includes(step)){
        console.log('journal',JSON.stringify({planet,step,cpu:a.slice(i,step),gpu:b.slice(i,step)}))
      }
    }
  }
}else if(kind==='present'){
  const targets=new Map()
  for(const mode of selected){
    const rows=run(service,720,mode,['--frame-times'])
    targets.set(mode,rows.at(-1)[61])
  }
  for(const trial of trials){
    for(const mode of order(selected,trial)){
      for(const device of order([false,true],trial)){
        const player=device?service:original
        const target=device?targets.get(mode):old[mode]
        const {start,warm,times,elapsed}=measureTask(()=>presented(player,mode,device,target))
        record({trial,mode,device,start,finish:new Date().toISOString(),
          target,warmLowerMs:warm.elapsed,lowerMs:elapsed,frames:times.length*720,
          initMs:stats(times.map(r=>r.initMs)),windows:times.map(({host,gpu})=>({host,gpu}))})
      }
    }
  }
}else if(kind==='tasks'){
  const failures=[]
  for(const [mode,threshold] of [[85,1240],[86,16],[87,1240],[88,1240],[89,896],[91,12]]){
    try{
      const n=720
      const cpu=profile(original,mode,n,true)
      const rows=run(service,n,mode,['--validation','--frame-times'])
      const gpu=rows.map(r=>mode===91?r[151]-1:r[151])
      const summarize=values=>{
        const amount=values.map(x=>mode===91?x:x>>>7)
        assert(amount.slice(0,16).every(x=>x===0))
        const first=target=>{
          const i=amount.findIndex(x=>x>=target)
          return i<0?null:i+1-16
        }
        return {first:first(1),target:first(threshold),final:amount.at(-1),peak:Math.max(...amount),
          peakHeight:mode===91?null:Math.max(...values.map(x=>x&127))}
      }
      const a=summarize(cpu.values),b=summarize(gpu)
      const last=rows.at(-1)
      console.log('task',JSON.stringify({mode,threshold,cpu:a,gpu:b,discharges:last[128],
        peakWetPages:Math.max(...rows.map(r=>r[122])),quenched:last[85],steamPeak:Math.max(...rows.map(r=>r[17])),
        lastObservedActivity:1+rows.findLastIndex(r=>r[57]+r[58]+r[46]+r[48]+r[49]>0)}))
      assert(a.first&&b.first)
      assert(a.target&&b.target,'missing physical completion')
      assert.equal(b.peakHeight,a.peakHeight,'material peak height changed')
      if(mode===91)assert.deepEqual(gpu,cpu.values,'structural progress changed')
      const args=['--probe',String(n),'--seed',String(seed),'--case',String(mode+100),
        '--workload','--samples','--frame-times']
      const p=spawnSync(service,args,{encoding:'utf8',windowsHide:true,maxBuffer:64*1024*1024,timeout:1800000})
      if(p.error)throw p.error
      assert.equal(p.status,0,p.stderr.slice(-1200))
      const {rows:timed,timing}=timeline(p.stderr+'\n'+p.stdout,mode+100,seed)
      assert.equal(timed.length,n)
      assert(timing.every(t=>t.rendered===1))
      assert.deepEqual(timed.map(r=>mode===91?r[151]-1:r[151]),gpu,'audit changed physical progress')
      const sinceRelease=ticks=>ticks===null?null:timing.slice(16,16+ticks)
        .reduce((sum,t)=>sum+t.host_fence_observed_interval_us,0)
      console.log('completion',JSON.stringify({mode,threshold,
        first_us:sinceRelease(b.first),target_us:sinceRelease(b.target),
        elapsed_us:sinceRelease(n-16),cpu_median_step_ms:cpu.median}))
    }catch(error){failures.push([mode,error.message]);console.error(mode,error.message)}
  }
  assert.deepEqual(failures,[])
}else if(kind==='observe'){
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
}else if(kind==='time'){
  for(const id of [0,1,2,3])assert.equal(profile(original,id,720).sum,old[id])
  for(const mode of [33,34]){
    for(const budget of [4096,8192,16384,40960,81920]){
      const {sum}=profile(service,mode*1000000+budget,48)
      console.log('service',mode,budget,sum,'positions',64*sum)
    }
  }
}else{
  // Locate the CPU finish line with the counter build, then time exactly
  // those ticks without per-transfer instrumentation. GPU time starts at
  // the first frame submit, after pipeline setup and fixture construction.
  const device=original
  const budgets=[81920,40960,16384,8192,4096]
  const targets=[3_000_000,30_000_000]
  function gpu(id,n,render){
    const args=['--probe',String(n),'--seed',String(seed),'--case',String(id),
      '--workload','--samples','--frame-times']
    if(!render)args.push('--compute-only')
    const r=spawnSync(device,args,{encoding:'utf8',windowsHide:true,maxBuffer:64*1024*1024,timeout:1800000})
    if(r.error)throw r.error
    assert.equal(r.status,0,r.stderr.slice(-1200))
    const {rows,timing}=timeline(r.stderr+'\n'+r.stdout,id,seed)
    assert.equal(rows.length,n)
    let accepted=0,tiles=0,elapsed=0,next=0,ordered=0
    const results=[]
    for(const [i,row] of rows.entries()){
      assert.equal(row[8],i+1)
      assert.equal(row[42],0)
      assert.equal(timing[i].rendered,Number(render))
      elapsed+=i?timing[i].host_fence_observed_interval_us:timing[i].host_submit_to_fence_observed_us
      accepted+=row[57]+row[58]
      tiles+=row[43]
      ordered+=row[49]
      // Count pressure exchanges. Exclude all absorptions, including
      // any in ordered reactions. Omit other ordered movements entirely.
      const moved=accepted+row[128]-row[83]
      if(moved>=targets[next]){
        results.push({target:targets[next++],ticks:i+1,moved,ordered,tiles,ms:elapsed/1000})
      }
    }
    assert.equal(next,targets.length,'GPU did not finish '+id)
    return results
  }
  // Repeat the frozen transfer task long enough to heat the machine.
  // For the CPU only count a conservative lower bound on measured work.
  // This excludes process launch without relying on a host timer estimate.
  if(series){
    const suites=[]
    for(const mode of selected){
      const id=mode*1_000_000+81920
      const {values}=profile(transfers,id,64,true)
      let moved=0
      const ticks=values.findIndex(v=>(moved+=v)>=targets[1])+1
      assert(ticks>0)
      for(const cpu of [service,tuned]){
        const sample=profile(cpu,id,ticks,true)
        assert(sample.values.every(v=>v===81920))
      }
      const finish=gpu(id,64,true)[1]
      assert.equal(finish.tiles,81920*finish.ticks)
      for(const [name,binary] of [['portable',service],['tuned',tuned],['render',device]]){
        const render=name==='render'
        const task=()=>{
          if(render){
            const r=gpu(id,finish.ticks,true)[1]
            for(const k of ['moved','ticks','tiles','ordered'])assert.equal(r[k],finish[k])
            return {ms:r.ms,minWork:r.ms}
          }
          const r=profile(binary,id,ticks)
          assert.equal(r.sum,ticks*81920)
          return {ms:r.ms,minWork:Math.floor(ticks/2)*(r.median-0.001),
            median:r.median,p95:r.p95,p99:r.p99,worst:r.worst}
        }
        suites.push({mode,name,task,ticks:render?finish.ticks:ticks,moved:render?finish.moved:moved})
      }
    }
    for(const trial of trials){
      for(const {mode,name,task,ticks,moved} of order(suites,trial)){
        const {start,warm,times,elapsed}=measureTask(task)
        record({trial,start,finish:new Date().toISOString(),mode,name,ticks,moved,
          warmLowerMs:warm.elapsed,lowerMs:elapsed,completionMs:stats(times.map(r=>r.ms)),
          minimumMs:stats(times.map(r=>r.minWork)),
          stepMedianMs:name==='render'?null:stats(times.map(r=>r.median)),
          slowestStepMs:name==='render'?null:Object.fromEntries(['p95','p99','worst']
            .map(key=>[key,Math.max(...times.map(r=>r[key]))]))})
      }
    }
  }else for(const mode of [33,34])for(const cap of budgets){
    const id=mode*1_000_000+cap
    const n=Math.ceil(30_000_000/(cap*6))
    const {values}=profile(transfers,id,n,true)
    let total=0
    const counts=values.map(x=>total+=x)
    const cpu=()=>targets.map(target=>{
      const ticks=1+counts.findIndex(v=>v>=target)
      assert(ticks>0,'CPU did not finish '+id)
      const {sum:tiles,ms,median,p95,p99,worst}=profile(service,id,ticks)
      assert(tiles>0&&tiles<=ticks*cap)
      // Truncated median times at least half the sample count gives
      // a conservative lower bound independent of process startup.
      return {target,ticks,moved:counts[ticks-1],tiles,ms,median,p95,p99,worst,floorMs:Math.floor(ticks/2)*(median-0.001)}
    })
    for(let trial=1;trial<=3;trial++){
      const tests=[cpu,()=>gpu(id,n,false),()=>gpu(id,n,true)]
      const results={}
      for(const task of (trial===2?[2,1,0]:[0,1,2])){
        const name=['cpu','compute','render'][task]
        results[name]=tests[task]()
      }
      console.log('race',JSON.stringify({mode,cap,trial,...results}))
    }
  }
}
assert.deepEqual(paths.map(digest),sources,'executable changed during the comparison')
assert.deepEqual(scriptHashes(),scripts,'benchmark changed during the comparison')
if(part){
  assert.equal(records.length,series?3:2)
  console.log('partial',part,receipt(part,records))
}else if(paired)compare()
