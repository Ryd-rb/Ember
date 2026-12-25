// Analyze retired simulation records and delayed timestamp queries.
// A passing --gate covers one timed run. Cross-run, hardware, correctness,
// behavioral and physical completion checks remain independent requirements.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {parse,check,timedScenes,craftedTypes} from './world.mjs'
import {createHash} from 'node:crypto'
import {spawnSync} from 'node:child_process'

const realMode=mode=>mode>=1_000_000?Math.floor(mode/1_000_000):mode
const tileLimit=mode=>mode>=1_000_000?mode%1_000_000:81920
const total=a=>a.reduce((x,y)=>x+y,0)
const q=(a,p)=>a[Math.ceil(a.length*p/100)-1]
export function stats(values){
  assert(values.length>0&&values.every(Number.isFinite))
  const a=values.slice().sort((x,y)=>x-y)
  return {n:a.length,min:a[0],median:q(a,50),p95:q(a,95),p99:q(a,99),worst:a.at(-1),sum:total(a)}
}
export function timeline(log,mode,seed){
  const summary=log.match(/^frame_time_summary retained=(\d+) dropped=0 limit=(\d+)\r?$/m)
  assert(summary,'frame timing samples missing or dropped')
  const count=Number(summary[1])
  const rows=parse(log,count)
  check(rows,mode,seed)
  const timing=Array.from(log.matchAll(/^frame_time (.+)$/gm),([,tail])=>
    Object.fromEntries(tail.trim().split(' ').map(item=>{
      const [k,v]=item.split('=')
      assert(/^\d+$/.test(v)&&Number.isSafeInteger(Number(v)))
      return [k,Number(v)]
    })))
  assert.equal(timing.length,count)
  for(const [i,t] of timing.entries()){
    assert.equal(t.index,i)
    assert.equal(t.gpu_available,1)
    if(i>0)for(const k of ['gpu_end','host_submit','host_fence_observed']){
      assert.equal(t[k+'_interval_valid'],1)
    }
    if(t.rendered&&i>0)assert.equal(t.host_present_return_interval_valid,1)
  }
  return {rows,timing,count}
}
export function measure(log,mode,seed=6221105,gate=false){
  const {rows,timing,count}=timeline(log,mode,seed)
  const id=realMode(mode)
  const scene=id>=200?id-200:id
  const fed=scene>=72&&scene<=77
  let begin=1,end=count,warm=0
  if(gate){
    assert(timedScenes.includes(id),'expected a real-time test')
    assert.doesNotMatch(log,/--(?:validation|compute-only|workload|kernel-totals|fast-compile)\b/)
    assert.match(log,/^Vulkan device: AMD Radeon\(TM\) 890M Graphics /m)
    assert.match(log,/^submitted=\d+ retries=0\r?$/m)
    for(const [i,t] of timing.entries()){
      assert.equal(t.rendered,1)
      assert.equal(rows[i][4],seed)
      assert.deepEqual(rows[i].slice(21,23),[1920,1080])
      assert.equal(rows[i][150],id)
      assert.equal(rows[i][156],60)
      // Reconstruct the unpaused device clock from the elapsed input.
      // Include startup. A clamp before measurement still has to balance.
      const dt=rows[i][157]
      assert(dt>=0)
      const pending=(i?rows[i-1][26]:0)+Math.min(dt,50000)*60
      assert.equal(rows[i][53],Math.floor(pending/1_000_000),'ticks at frame '+i)
      assert.equal(rows[i][26],pending%1_000_000,'carry at frame '+i)
      assert.equal(rows[i][158]-(i?rows[i-1][158]:0),Math.max(0,dt-50000),'clamp at frame '+i)
    }
    while(begin<count&&warm<10_000_000)warm+=timing[begin++].host_fence_observed_interval_us
    assert(warm>=10_000_000,'insufficient warmup')
    let us=0
    end=begin
    while(end<count&&us<60_000_000)us+=timing[end++].host_fence_observed_interval_us
    assert(us>=60_000_000,'insufficient measurement duration')
  }
  const frames=timing.slice(begin,end),r=rows.slice(begin,end)
  const old=rows[begin-1],last=r.at(-1)
  const durations={}
  const rendered=frames.every(t=>t.rendered===1)
  const scopes=['gpu_frame','gpu_queue','gpu_submission','gpu_end_interval','host_record',
    'host_fence_wait','host_submit','host_attempt','host_submit_interval','host_submit_to_fence_observed',
    'host_fence_observed_interval']
  if(rendered)scopes.push('gpu_graphics','host_acquire','host_present','host_present_return_interval')
  for(const scope of scopes)durations[scope]=stats(frames.map(t=>t[scope+'_us']))
  const ticks=total(r.map(v=>v[53]))
  const service=total(r.map(v=>v[43]))
  const cells=service*64
  const good=r.filter(v=>v[53]>0)
  const timingDrift=ticks-(last[8]-old[8])
  const seconds=durations.host_fence_observed_interval.sum/1e6
  const result={mode,seed,count,begin,end,rendered,warm_us:warm,seconds,ticks,
    timingDrift,completed_tps:ticks/seconds,device_tps:ticks*1e6/durations.gpu_end_interval.sum,
    drawn_fps:rendered?r.length/seconds:0,serviced_tiles:service,positions:cells,
    positions_per_second:cells/seconds,positions_per_tick:ticks?cells/ticks:0,
    ticks_in_frames_below_scale:total(good.filter(v=>v[43]<tileLimit(mode)*v[53]).map(v=>v[53])),
    peak_backlog:Math.max(0,...good.map(v=>v[45])),pressure_max:Math.max(0,...good.map(v=>v[46])),
    ordered_carry:total(r.map(v=>v[50])),clamped_us:last[158]-old[158],dropped_units:last[42]-old[42],
    attempts:total(r.map(v=>v[55]+v[56])),accepted:total(r.map(v=>v[57]+v[58])),
    swaps:total(r.map(v=>v[59])),p95_headroom_us:16670-durations.gpu_frame.p95,
    pressure_discharges:last[128]-old[128],pressure_requests:last[129]-old[129],pressure_replays:last[130]-old[130],
    pressure_overflow:total(r.map(v=>v[54])),max_intake_age:last[187],max_service_age:Math.max(...r.map(v=>v[149])),
    last_backlog:last[45],last_pressure:last[46],last_ordered:last[50],
    no_step:r.filter(v=>v[53]===0).length,catchup:r.filter(v=>v[53]>1).length,
    worst_substeps:Math.max(...r.map(v=>v[53])),
    packet_us:stats(r.map(v=>v[157])),
    peak_ordered_carry:Math.max(...r.map(v=>v[50])),
    peak_intake_depth:last[188],
    occupied:total(r.map(v=>v[189])),reaction_tiles:total(r.map(v=>v[49])),
    dropped_timing_samples:0,frame_times_us:durations}
  if(gate&&(result.clamped_us||result.dropped_units)){
    // Retain the first failed packet and the immediately preceding
    // host attempt. Elapsed time is sampled before device submission.
    const i=begin+r.findIndex((v,j)=>v[158]!==rows[begin+j-1][158]||v[42]!==rows[begin+j-1][42])
    const t=timing[i-1]
    result.first_time_loss={packet:i,elapsed_us:rows[i][157],ticks:rows[i][53],
      previous_gpu_us:t.gpu_frame_us,host_attempt_us:t.host_attempt_us,
      fence_us:t.host_fence_wait_us,acquire_us:t.host_acquire_us,record_us:t.host_record_us,
      submit_us:t.host_submit_us,present_us:t.host_present_us,
      other_host_us:t.host_attempt_us-t.host_fence_wait_us-t.host_acquire_us-
        t.host_record_us-t.host_submit_us-t.host_present_us}
  }
  if(!fed){
    const scheduled=total(r.map(v=>v[191])),inactive=total(r.map(v=>v[190]))
    result.activity={scheduled,inactive,deferred:scheduled-inactive-service}
  }
  if(scene===92){
    result.settlement={initial:last[151],residents:last[152],traveling:last[153],inventory:last[154],
      cargo:last[155],births:last[62]-old[62],deaths:last[63]-old[63],huts:last[65],
      departures:last[79]-old[79],deals:last[80]-old[80],returns:last[81]-old[81],
      crafted_types:craftedTypes(last[92]),new_craft_types:craftedTypes(last[92]&~old[92]),
      trees_felled:last[77]-old[77],excavations:last[78]-old[78]}
  }
  if((scene>=85&&scene<=89)||scene===91){
    const first=r.findIndex(row=>scene===91?row[151]>1:row[151]>=128)
    const ready=r.findLastIndex(row=>row[8]<=660)
    const threshold=scene===91?12:scene===86?16:scene===89?896:1240
    const amount=row=>scene===91?row[151]-1:row[151]>>>7
    const reached=r.findIndex(row=>amount(row)>=threshold)
    // Retirement intervals include the displayed frame containing the
    // release. Basin readings update every 15 ticks, support every frame.
    const elapsed=i=>i<0||ready<0?null:total(frames.slice(ready+1,i+1).map(t=>t.host_fence_observed_interval_us))
    result.event={after_release:first<0?null:r[first][8]-660,final:amount(last),
      peak:Math.max(...r.map(amount)),threshold,first_us:elapsed(first),
      threshold_ticks:reached<0?null:r[reached][8]-660,
      threshold_us:elapsed(reached),sample_period_ticks:scene===91?1:15}
  }
  if(fed){
    const change=k=>last[k]-old[k]
    result.supply={grainsIn:change(133),waterIn:change(134),grainsOut:change(135),waterOut:change(136),
      occupied:total(r.map(v=>v[189])),sandMoves:total(r.map(v=>v[190])),
      waterMoves:total(r.map(v=>v[191])),maxWait:Math.max(...r.map(v=>v[149]))}
  }
  return result
}

export function requirePacing(run){
  assert(run.rendered&&run.seconds>=60&&run.warm_us>=10_000_000)
  assert.equal(run.dropped_units,0,'simulation time discarded')
  assert.equal(run.clamped_us,0,'elapsed packet exceeded 50 ms')
  assert.equal(run.pressure_overflow,0,'inlet queue filled during steady work')
  assert(run.peak_intake_depth<16384,'inlet capacity reached')
  assert(Math.abs(run.completed_tps-60)<=0.6,'observed tick rate')
  assert(Math.abs(run.device_tps-60)<=0.6,'GPU tick rate')
  const gpu=run.frame_times_us.gpu_frame
  assert(gpu.p95<=16670&&gpu.p99<=25000,'frame pacing')
  assert.equal(run.timingDrift,0,'clock and completed work disagree')
  if(run.event){
    const e=run.event
    assert(e.after_release>0&&e.first_us>0,'release did not start inside the measured interval')
    assert(e.threshold_ticks>=e.after_release&&e.threshold_us>=e.first_us,'release missed target')
    assert(e.peak>=e.threshold)
  }
  if(run.supply){
    const id=realMode(run.mode),limit=tileLimit(run.mode)
    assert([272,273].includes(id)&&limit>=81920,'expected a sustained scale workload')
    assert.equal(run.ticks_in_frames_below_scale,0)
    assert.equal(run.positions_per_tick,64*limit)
    const s=run.supply
    assert(s.occupied>0&&s.grainsIn>0&&s.grainsOut>0&&s.sandMoves>0)
    if(id===273)assert(s.waterIn>0&&s.waterOut>0&&s.waterMoves>0)
    assert.equal(run.ordered_carry,0)
    assert(s.maxWait<=Math.ceil(1048576/limit)-1,'service took longer than a full rotation at this budget')
  }
}
// One tick per rendered frame in an isolated chamber. The first
// frame includes setup. Keep it separate from the surge maximum.
export function waterCost(rows,timing){
  assert.equal(rows.length,timing.length)
  for(const [i,t] of timing.entries()){
    assert.equal(t.rendered,1)
    assert.equal(t.index,i)
    assert.equal(t.gpu_available,1)
    assert.equal(rows[i][8],i+1)
    assert.equal(rows[i][53],1)
  }
  const last=rows.findLastIndex(r=>r[43]||r[45]||r[46]||r[57]||r[58]||r[179])+1
  const rest=last+24<=rows.length
  const n=rest?last:rows.length
  const fill=rows.findIndex(r=>r[168]>=1844)+1
  const firstSurge=fill||Math.min(120,n)
  const us=timing.map(t=>t.gpu_frame_us)
  const peak=k=>k<2?null:Math.max(...us.slice(1,k))
  return {ticks:rows.length,fill90:fill||null,lastActive:rest?last:null,
    firstFrameUs:us[0],throughLastUs:rest?total(us.slice(0,n)):null,
    fullRunUs:total(us),worstActiveUs:peak(n),worstSurgeUs:peak(firstSurge),
    serviced:total(rows.map(r=>r[43])),moves:total(rows.map(r=>r[57]+r[58]))}
}

function water(file){
  for(const [id,n] of [[500,360],[501,360],[503,360],[504,420],[506,360],[507,960]]){
    const args=['--probe',String(n),'--workload','--seed','6221105','--case',String(id),
      '--frame-times','--samples']
    const p=spawnSync(resolve(file),args,{encoding:'utf8',windowsHide:true,maxBuffer:16*1024*1024,timeout:240000})
    if(p.error)throw p.error
    assert.equal(p.status,0,p.stderr.slice(-1200))
    const {rows,timing,count}=timeline(p.stderr+'\n'+p.stdout,id,6221105)
    assert.equal(count,n)
    console.log('water',JSON.stringify({id,...waterCost(rows,timing)}))
  }
}

// Time the player as installed and keep a compact result for each run.
// Parsing and verification happen after exit, outside the measured window.
function series(file,selection){
  const exe=resolve(file)
  const digest=()=>createHash('sha256').update(readFileSync(exe)).digest('hex')
  const sha=digest()
  // Each partial run still warms up and measures a whole minute.
  // Read only a complete prefix, including the frame count chosen by
  // the previous round. Never turn a short run into part of a minute.
  const at=selection.findIndex(s=>s==='--next'||s==='--join')
  const [action,...logs]=at<0?[]:selection.splice(at)
  const modes=selection.length?selection.map(Number):timedScenes
  for(const mode of modes){
    assert(Number.isSafeInteger(mode))
    if(mode>=1_000_000){
      assert([272,273].includes(realMode(mode)))
      assert(tileLimit(mode)>=81920&&tileLimit(mode)<=262144)
    }else assert(timedScenes.includes(mode))
  }
  assert.equal(modes.length,new Set(modes).size)
  const seed=6221105,counts=new Map(),length=modes.length*3
  const join=action==='--join'
  assert(join?logs.length===length:logs.length<length,'wrong number of completed runs')
  // Keep at least 20 percent in reserve for frame-rate variation.
  const adapt=r=>counts.set(r.mode,Math.min(16384,Math.ceil(r.end*1.2)))
  const scripts=()=>['pace','world'].map(name=>
    createHash('sha256').update(readFileSync(new URL(name+'.mjs',import.meta.url))).digest('hex'))
  const hashes=action?scripts():[]
  let prior=JSON.stringify([sha,hashes,seed,modes]),last='',i=0
  const stamp=row=>createHash('sha256').update(prior).update(JSON.stringify(row)).digest('hex')
  const failure=row=>{
    try{requirePacing(row);return null}catch(e){return e.message}
  }
  console.log({exe,sha,seed,modes})
  for(const trial of [1,2,3]){
    for(const mode of trial===2?modes.slice().reverse():modes){
      const count=counts.get(mode)??([201,203,272,273,292,300].includes(realMode(mode))?7200:12288)
      if(i<logs.length){
        const lines=readFileSync(logs[i++],'utf8').split(/\r?\n/)
        const entries=lines.filter(line=>line.startsWith('paced '))
        assert.equal(entries.length,1,'expected one timed run')
        const r=JSON.parse(entries[0].slice(6))
        prior=stamp(r)
        assert.deepEqual(lines.filter(line=>line.startsWith('partial ')),['partial '+i+' '+prior])
        assert.deepEqual([r.sha,r.trial,r.mode,r.seed,r.count],[sha,trial,mode,seed,count])
        assert(r.start>=last&&r.finish>r.start,'out of order')
        last=r.finish
        assert.equal(r.failure,failure(r))
        adapt(r)
        if(join){
          console.log('paced',JSON.stringify(r))
          if(r.failure!==null)process.exitCode=1
        }
        continue
      }
      const args=['--probe',String(count),'--case',String(mode),'--seed',String(seed),'--frame-times','--samples']
      assert.equal(digest(),sha)
      const start=new Date().toISOString()
      assert(start>=last,'out of order')
      console.log(start,'trial',trial,...args)
      const p=spawnSync(exe,args,{encoding:'utf8',windowsHide:true,maxBuffer:64*1024*1024,timeout:1800000})
      const finish=new Date().toISOString()
      if(p.error)throw p.error
      assert.equal(p.status,0,p.stderr.slice(-1200))
      assert.equal(digest(),sha)
      let report
      try{
        report=measure(p.stderr+'\n'+p.stdout,mode,seed,true)
      }catch(e){
        if(!/insufficient (measurement duration|warmup)/.test(e.message))throw e
        counts.set(mode,16384)
        console.error('incomplete',JSON.stringify({trial,start,finish,sha,mode,count,failure:e.message}))
        process.exitCode=1
        if(action)return
        continue
      }
      assert.equal(report.count,count)
      adapt(report)
      const row={trial,start,finish,sha,failure:failure(report),...report}
      if(row.failure!==null)process.exitCode=1
      console.log('paced',JSON.stringify(row))
      if(action){
        assert.deepEqual(scripts(),hashes,'benchmark changed during the run')
        console.log('partial',i+1,stamp(row))
        return
      }
    }
  }
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const [file,id,seed='6221105',flag,...rest]=process.argv.slice(2)
  if(file==='--water'){
    assert(id&&process.argv.length===4,'node bench/pace.mjs --water TRIALS.exe')
    water(id)
  }else if(file==='--series'){
    assert(id,'node bench/pace.mjs --series PLAYER.exe [MODE ...]')
    series(id,process.argv.slice(4))
  }else{
    assert(file&&id&&(!flag||flag==='--gate')&&!rest.length,'node bench/pace.mjs LOG MODE [SEED [--gate]]')
    const run=measure(readFileSync(file,'utf8'),Number(id),Number(seed),Boolean(flag))
    console.log(JSON.stringify(run,null,2))
    if(flag)requirePacing(run)
  }
}
