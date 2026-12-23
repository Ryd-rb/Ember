// Device checks consume only retired simulation words and non-image timings.
// Stored logs are also accepted so a failed assertion never discards the run.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

export function parse(log,n){
  assert.doesNotMatch(log,/VUID-|[Vv]alidation (?:[Ee]rror|[Ww]arning)|device compute fault mask|timing samples dropped|exit=[1-9]/)
  const runs=Array.from(log.matchAll(/^submitted=(\d+) retries=(\d+)\r?$/gm))
  assert.equal(runs.length,1)
  assert.equal(Number(runs[0][1]),n)
  const rows=[]
  for(const [,index,data] of log.matchAll(/^retired (\d+) ([-\d ]+)\r?$/gm)){
    assert.equal(Number(index),rows.length)
    const v=data.split(' ').map(Number)
    assert.equal(v.length,192)
    assert(v.every(i=>i===(i|0)))
    assert.equal(v[1],0,'device contract error at '+index)
    assert.equal(v[0],0,'unexpected stop at '+index)
    assert.equal(v[2],2)
    assert.equal(v[41],v[53],'incomplete due steps at '+index)
    assert(v[41]>=0&&v[41]<=5&&v[26]>=0&&v[26]<=1_000_000)
    assert(v[43]>=0&&v[43]<=v[131]*v[53])
    assert(v[57]>=v[58]&&v[55]>=v[57]&&v[56]>=v[58]&&v[59]<=v[57]+v[58])
    if(v[53]===1)assert.equal(v[43]+v[45],v[44])
    rows.push(v)
  }
  assert.equal(rows.length,n)
  assert.deepEqual(log.match(/^device report ([-\d ]+)\r?$/m)[1].split(' ').map(Number),rows.at(-1))
  return rows
}

export function check(rows,mode,seed=6221105) {
  const end=rows.at(-1)
  if(mode>=1_000_000){
    const limit=mode%1_000_000
    for(const r of rows)assert.equal(r[131],limit)
    mode=Math.floor(mode/1_000_000)
  }
  if([32,64,65].includes(mode)){
    const strata=rows[0].slice(181,187)
    assert.equal(strata.slice(2).reduce((a,b)=>a+b),1048576)
    assert(strata.slice(2).every(count=>count>0))
    const water=rows[0][10]
    assert(water>0)
    if(seed===6221105&&mode===32){
      assert.deepEqual(rows[0].slice(10,19),[624028,588045,24724,200,8994,2065,0,0,2065])
    }
    for(const [i,r] of rows.entries()){
      assert.deepEqual(r.slice(181,187),strata,'backing changed at tick '+r[8])
      assert.equal(r[4],seed)
      assert.equal(r[8],i+Number(mode!==32))
      assert.equal(r[10],water,'conservation at tick '+r[8])
      assert.equal(r.slice(11,18).reduce((a,b)=>a+b),water)
      assert.equal(r[11],r[102])
      assert.equal(r[14],r[109]+r[113])
      assert.equal(r[17],r[110])
      assert.equal(r[15],r[18])
      assert.equal(r[42],0)
      assert(r[122]<=r[123]&&r[123]<=131072)
      if(r[156]){
        assert.equal(r[163],r[122])
        assert.equal(r[165]+r[167],0)
        assert.equal(r[163]+r[166],r[123])
      }
    }
    if(mode===65&&seed===6221105&&rows.length>=96){
      assert(end[128]>0&&end[129]>end[128]&&end[130]>0)
      if(end[156])assert(end[152]>0&&end[153]>0&&end[155]>0)
    }
  }
  if(mode===66||mode===68){
    assert.equal(rows.length,30)
    assert.deepEqual(rows.slice(0,7).map(r=>r[8]),mode===66?[0,0,0,5,6,7,7]:[0,0,0,3,3,3,3])
    assert.deepEqual(rows.slice(0,7).map(r=>r[30]),[0,1,1,0,0,0,0])
    assert.deepEqual(rows.slice(4,7).map(r=>r[31]),[0,1,0])
    assert.equal(rows[3][26],mode===66?1_000_000:0)
    assert.deepEqual(rows[7].slice(37,41),[1,0,0,1])
    assert.equal(rows[8][36],524288)
    assert.equal(rows[9][36],458752)
    assert.equal(rows[10][30],1)
    assert.equal(rows[12][133],2)
    assert.equal(rows[13][134],1)
    assert.equal(rows[14][3],2)
    assert.notEqual(rows[14][4],rows[0][4])
    assert.equal(rows[14][8],0)
    assert.deepEqual(rows.slice(14,17).map(r=>r[37]),[1,2,2])
    assert.deepEqual(rows[17].slice(28,31),[0,1,1])
    assert.deepEqual(rows[18].slice(28,31),[1,0,1])
    assert.deepEqual(rows[19].slice(28,31),[1,0,0])
    assert.equal(rows[20][29],1)
    assert.deepEqual(rows[21].slice(21,23),[1280,720])
    assert.equal(rows[22][8],mode===66?1:0)
    assert.equal(rows[23][38],1)
    assert.equal(rows[25][40],2)
    assert.equal(rows[25][141],600)
    assert.equal(end[36],65536)
    assert.equal(end[42],0)
  }
  if(mode===83||mode===84){
    const sand=mode===83?786432:393216
    for(const [i,r] of rows.entries()){
      assert.equal(r[8],i+1)
      if(i<48&&r[131]===81920){
        assert.equal(r[43],81920)
        assert(r[57]+r[58]>0)
      }
      assert.equal(r[101],sand)
      assert.equal(r[103],9216)
      assert.equal(r[10],786432-sand)
      assert.equal(r.slice(11,18).reduce((a,b)=>a+b),r[10])
      assert.equal(r[11],r[102])
      assert.equal(r[15],r[18])
      assert.equal(r[42],0)
      assert.equal(r[163],r[122])
      assert.equal(r[165]+r[167],0)
    }
  }
  const clocked=[202,272,273].includes(mode)
  if(clocked){
    for(const [i,r] of rows.entries()){
      assert.equal(r[150],mode)
      assert.equal(r[8],(i?rows[i-1][8]:0)+r[53])
    }
    mode-=200
  }
  if(mode>=72&&mode<=77){
    const mixed=Boolean(mode&1), audit=mode===74||mode===75
    for(const [i,r] of rows.entries()){
      const [inSand,inWater,outSand,outWater,rock,error,startSand,startWater,
        sand,water,rocks,ports,washed,placed,active,checked,age]=r.slice(133,150)
      assert.equal(r[4],seed)
      if(!clocked){
        assert.equal(r[8],i+1)
        assert.equal(r[42],0)
        assert.equal(r[158],0)
      }
      assert.equal(active,1)
      assert.equal(checked,Number(audit))
      assert.equal(error,0)
      assert.equal(rock,1792)
      assert.equal(startSand,mixed?263056:526224)
      assert.equal(startWater,mixed?263168:0)
      const ticks=mode>=76?Math.min(r[8],300):r[8]
      assert.equal(ports,2044*(Math.ceil(ticks/4)*(mixed?1:2)+(mixed?ticks:0)))
      assert.equal(placed,inSand+inWater)
      assert(placed<=ports&&washed<=outSand+outWater)
      assert(startSand+inSand>=outSand&&startWater+inWater>=outWater)
      assert(age>=0&&age<=Math.max(0,r[8]-1))
      assert(r[189]<=r[43]*64)
      assert(r[190]+r[191]<=r[57]+r[58])
      if(!mixed)assert.equal(inWater+outWater+r[191],0)
      if(i){
        for(const j of [133,134,135,136,144,145,146])assert(r[j]>=rows[i-1][j])
      }
      if(audit){
        assert.equal(rocks,rock)
        assert.equal(sand,startSand+inSand-outSand)
        assert.equal(water,startWater+inWater-outWater)
        assert.equal(r[10],rows[0][10]-rows[0][142]+water)
        if(seed===6221105)assert.equal(r[10],624028+water)
        assert.equal(r.slice(11,18).reduce((a,b)=>a+b),r[10])
        assert.equal(r[11],r[102])
        assert.equal(r[15],r[18])
        assert.equal(r[163],r[122])
        assert.equal(r[165]+r[167],0)
        assert.deepEqual(r.slice(181,187),rows[0].slice(181,187))
      }
    }
  }
  if(mode===71||mode===78||mode===79){
    if(mode===78||mode===79){
      let counts=[0,0]
      for(const [i,r] of rows.entries()){
        counts[(i+Math.floor(i/100))&1]++
        assert.deepEqual(r.slice(150,152),counts)
      }
    }
    assert.equal(end[8],rows.length)
    assert.equal(end[175]+end[176]+end[177]+end[178]+end[188],12*rows.length)
    if(rows.length>=100){
      for(const j of [175,176,178,179,180])assert(end[j]>0)
      if(mode===79)assert.equal(end[177],0)
      else assert(end[177]>0)
      assert(end[188]>=end[179]&&end[188]>=end[180])
    }
  }
  if(mode===70)assert.equal(end[187],1,'backing test did not run')
  if(mode===67){
    assert.deepEqual(rows.map(r=>r[8]),[0,2147450879,131070,131072])
    assert.equal(rows[2][27],0)
    assert.equal(end[27],2)
  }
  if(mode===69){
    assert.equal(rows[5][8],6)
    assert.equal(rows[17][8],9)
    assert.equal(rows[18][8],10)
    assert.equal(rows[19][8],13)
    assert.equal(rows[19][158],25000)
    for(const [i,r] of rows.entries()){
      assert.equal(r[156],i>=6&&i<18?15:60)
      assert.equal(r[42],0)
    }
  }
  return end
}

export function run(exe,n,id,flags=[],seed=6221105){
  const cmd=['--probe',String(n),'--workload','--seed',String(seed),'--case',String(id),'--samples',...flags]
  const r=spawnSync(resolve(exe),cmd,{encoding:'utf8',windowsHide:true,maxBuffer:64*1024*1024,timeout:1800000})
  if(r.error)throw r.error
  assert.equal(r.status,0,r.stderr.slice(-1200))
  const rows=parse(r.stderr+'\n'+r.stdout,n)
  check(rows,id,seed)
  console.log({exe,seed,id,n,flags,tick:rows.at(-1)[8],water:rows.at(-1)[10],activity:rows.at(-1)[61]})
  return rows
}

export function compare(a,b){
  assert.equal(a.length,b.length)
  for(const [i,r] of a.entries()){
    for(const [j,value] of r.entries()){
      assert.equal(b[i][j],value,'step '+i+', observation '+j)
    }
  }
}
if(process.argv[1]&&pathToFileURL(resolve(process.argv[1])).href===import.meta.url){
  const [file,mode,count,seed]=process.argv.slice(2)
  if(mode){
    const rows=parse(readFileSync(file,'utf8'),Number(count))
    check(rows,Number(mode),seed===undefined?6221105:Number(seed))
    console.log('Verified',file,rows.length,'records')
  }else{
    for(const [id,n] of [[66,30],[67,4],[68,30],[69,22],[70,1],[71,100],[78,200],[79,200],[83,64],[84,64]]){
      // reserveStart can run 88 times per frame. Use whole-frame timings
      // for long checks to keep every requested sample within capacity.
      run(file,n,id,n*88>16384?['--validation','--frame-times']:['--validation'])
    }
    const validated=run(file,112,65,['--validation'])
    const repeated=run(file,112,65,['--compute-only','--frame-times'])
    compare(validated,repeated)
    const physics=run(file,721,32,['--compute-only','--frame-times'])
    compare(physics,run(file,721,32,['--frame-times']))
  }
}
