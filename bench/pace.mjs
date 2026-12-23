// Analyze retired simulation records and delayed timestamp queries.
// A passing --gate covers one timed run. Cross-run, hardware, correctness,
// behavioral and physical completion checks remain independent requirements.
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import {parse,check} from './world.mjs'

const total=a=>a.reduce((x,y)=>x+y,0)
const q=(a,p)=>a[Math.ceil(a.length*p/100)-1]
function stats(values){
  assert(values.length>0&&values.every(Number.isFinite))
  const a=values.slice().sort((x,y)=>x-y)
  return {n:a.length,min:a[0],median:q(a,50),p95:q(a,95),p99:q(a,99),worst:a.at(-1),sum:total(a)}
}
export function measure(log,mode,seed=6221105,gate=false){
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
  const id=mode>=1_000_000?Math.floor(mode/1_000_000):mode
  const scene=id>=200?id-200:id
  const fed=scene>=72&&scene<=77
  let begin=1,end=count,warm=0
  if(gate){
    assert(id>=200&&id<300,'expected a real-time test')
    assert.doesNotMatch(log,/--(?:validation|compute-only|workload|kernel-totals|fast-compile)\b/)
    assert.match(log,/^Vulkan device: AMD Radeon\(TM\) 890M Graphics /m)
    assert.match(log,/^submitted=\d+ retries=0\r?$/m)
    for(const [i,t] of timing.entries()){
      assert.equal(t.rendered,1)
      assert.equal(rows[i][4],seed)
      assert.deepEqual(rows[i].slice(21,23),[1920,1080])
      assert.equal(rows[i][150],id)
      assert.equal(rows[i][156],60)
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
  const seconds=durations.host_fence_observed_interval.sum/1e6
  const result={mode,seed,count,begin,end,rendered,warm_us:warm,seconds,ticks,
    completed_tps:ticks/seconds,device_tps:ticks*1e6/durations.gpu_end_interval.sum,
    drawn_fps:rendered?r.length/seconds:0,serviced_tiles:service,positions:cells,
    positions_per_second:cells/seconds,positions_per_tick:ticks?cells/ticks:0,
    ticks_in_frames_below_scale:total(good.filter(v=>v[43]<81920*v[53]).map(v=>v[53])),
    peak_backlog:Math.max(0,...good.map(v=>v[45])),pressure_max:Math.max(0,...good.map(v=>v[46])),
    ordered_carry:total(r.map(v=>v[50])),clamped_us:last[158]-old[158],dropped_units:last[42]-old[42],
    attempts:total(r.map(v=>v[55]+v[56])),accepted:total(r.map(v=>v[57]+v[58])),
    swaps:total(r.map(v=>v[59])),p95_headroom_us:16670-durations.gpu_frame.p95,
    frame_times_us:durations}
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
  assert.equal(run.dropped_units,0)
  assert.equal(run.clamped_us,0)
  assert(Math.abs(run.completed_tps-60)<=0.6,'observed tick rate')
  assert(Math.abs(run.device_tps-60)<=0.6,'GPU tick rate')
  const gpu=run.frame_times_us.gpu_frame
  assert(gpu.p95<=16670&&gpu.p99<=25000,'frame pacing')
  if(run.supply){
    assert([272,273].includes(run.mode),'expected sustained input with normal budget')
    assert.equal(run.ticks_in_frames_below_scale,0)
    assert.equal(run.positions_per_tick,5242880)
    const s=run.supply
    assert(s.occupied>0&&s.grainsIn>0&&s.grainsOut>0&&s.sandMoves>0)
    if(run.mode===273)assert(s.waterIn>0&&s.waterOut>0&&s.waterMoves>0)
    assert.equal(run.ordered_carry,0)
    assert(s.maxWait<=12,'service took longer than a full rotation at this budget')
  }
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const [file,id,seed='6221105',flag,...rest]=process.argv.slice(2)
  assert(file&&id&&(!flag||flag==='--gate')&&!rest.length,'node bench/pace.mjs LOG MODE [SEED [--gate]]')
  const run=measure(readFileSync(file,'utf8'),Number(id),Number(seed),Boolean(flag))
  console.log(JSON.stringify(run,null,2))
  if(flag)requirePacing(run)
}
