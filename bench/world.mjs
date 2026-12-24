// Device checks consume only retired simulation words and non-image timings.
// Stored logs are also accepted so a failed assertion never discards the run.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

export const timedScenes=[202,236,272,273,285,286,287,288,289,291,201,292,300,235]

// industry.smith records the kinds ever made by this world, one bit
// per slot in villageLife. The mask is cumulative, independent of stock.
export function craftedTypes(mask){
  assert(Number.isInteger(mask)&&mask>=0&&mask<=15,'invalid crafting mask')
  return ['tools','bows','arrows','spears'].filter((_,i)=>mask&(1<<i))
}

export function parse(log,n,suite=null){
  const domains=[1048576,2084882,4194304,131072,400008,4096,32768,147456,100,40500,64,66000,225,32768]
  assert.doesNotMatch(log,/VUID-|[Vv]alidation (?:[Ee]rror|[Ww]arning)|device compute fault mask|timing samples dropped|exit=[1-9]/)
  const runs=Array.from(log.matchAll(/^submitted=(\d+) retries=(\d+)\r?$/gm))
  assert.equal(runs.length,1)
  assert.equal(Number(runs[0][1]),n)
  const rows=[]
  for(const [,index,data] of log.matchAll(/^retired (\d+) ([-\d ]+)\r?$/gm)){
    assert.equal(Number(index),rows.length)
    const v=data.split(' ').map(Number)
    assert.equal(v.length,suite?64:192)
    assert(v.every(i=>i===(i|0)))
    assert.equal(v[1],0,'device contract error at '+index)
    assert.equal(v[0],0,'unexpected stop at '+index)
    if(suite){
      assert.deepEqual(v.slice(27,29),[1920,1080])
      assert.equal(v[3],rows.length+1)
      if(suite==='finite'){
        assert.equal(v[2],8182819)
        assert.deepEqual(v.slice(4,18),domains)
      }else{
        assert.equal(suite,'fixtures')
        assert.equal(v[2],61)
        assert.deepEqual(v.slice(4,7),[0,0,0])
      }
      rows.push(v)
      continue
    }
    assert.equal(v[2],8)
    assert.equal(v[41],v[53],'incomplete due steps at '+index)
    assert(v[41]>=0&&v[41]<=5&&v[26]>=0&&v[26]<=1_000_000)
    assert(v[43]>=0&&v[43]<=v[131]*v[53])
    // A blocked source can now use a vacancy even if it never proposed
    // a first move. All rounds must draw from the original occupants.
    const occupied=v[189],moves=v[57]+v[58]
    assert([55,56,57,58,59,189].every(j=>v[j]>=0))
    assert(v[55]>=v[57]&&v[56]>=v[58]&&v[59]<=moves)
    assert(v[55]<=occupied&&occupied<=64*v[43])
    assert(v[56]<=3*(occupied-v[57]))
    assert(moves<=occupied,'more moves than original particles')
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
  if(mode===328){
    // G clears held contacts and the fractional accumulator. A press
    // consumes charge before advancing the zero, one or two due ticks.
    let charges=Array(9).fill(1200),lastCast=0,commands=0,clock=0,tick=0
    assert.equal(rows.length,74)
    for(const [i,r] of rows.entries()){
      const elapsed=i%3===2?16666:16667
      if(i===1)clock=0
      clock+=elapsed*60
      const due=Math.trunc(clock/1_000_000)
      clock%=1_000_000
      assert.equal(r[157],elapsed)
      assert.equal(r[26],clock,'power clock at '+i)
      assert.equal(r[53],due,'power steps at '+i)
      assert.equal(r[38],Number(i>=1))
      if(i>=2){
        const slot=(i-2)>>>3,phase=(i-2)&7
        assert.equal(r[37],slot)
        if([1,3,6].includes(phase)){
          commands++
          assert.equal(charges[slot]>=600,phase!==6)
          if(phase!==6){
            charges[slot]-=600
            lastCast=tick+1
          }
        }
      }
      tick+=due
      charges=charges.map(c=>Math.min(1200,c+due))
      assert.equal(r[8],tick,'power tick at '+i)
      assert.equal(r[40],commands,'one command per press at '+i)
      assert.equal(r[139],lastCast,'cast while depleted or did not cast at '+i)
      assert.deepEqual(r.slice(141,150),charges,'power costs at '+i)
      assert(r[9]>=20&&r[9]<=1024)
    }
    assert.equal(commands,27)
    assert.equal(tick,74)
  }
  if(mode===81){
    assert.equal(rows.length,1)
    assert.equal(end[4],seed)
    assert.equal(end[8],0)
    assert.equal(end[42],0)
    assert(end[10]>0&&end[5]>0&&end[6]>0&&end[7]>0)
    assert.equal(end[122],end[123])
    assert.equal(end[124],0)
    assert.equal(end[165]+end[167],0)
  }
  if([32,64,65,93,94].includes(mode)){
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
      if(mode===93||mode===94){
        assert.equal(r[54],0,'inlet overflow during edits')
        if(mode===94&&i%480>=240)assert.equal(r[10],rows[i-1][10],'water changed between storms at '+r[8])
      }else assert.equal(r[10],water,'conservation at tick '+r[8])
      assert.equal(r.slice(11,18).reduce((a,b)=>a+b),r[10],'reservoir census at '+r[8])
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
    if(mode===93&&rows.length>=192)assert(end[172]>4096&&end[174]>0)
    if(mode===94&&rows.length>=144)assert(end[128]>0&&end[130]>0)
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
  if(mode===80||mode===83||mode===84){
    const sand=mode===83?786432:393216
    for(const [i,r] of rows.entries()){
      assert.equal(r[8],i+1+(mode===80?33554426:0))
      if(mode===80){
        assert.equal(r[150],1)
        assert.equal(r[151],(r[8]&33554431)+1)
      }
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
  const clocked=timedScenes.includes(mode)
  if(clocked){
    for(const [i,r] of rows.entries()){
      assert.equal(r[150],mode)
      assert.equal(r[8],(i?rows[i-1][8]:0)+r[53])
    }
    mode-=200
  }
  if((clocked&&mode!==72&&mode!==73)||[100,1,2,3,4,31,39,92].includes(mode)){
    for(const r of rows){
      const eligible=r[191]-r[190]
      assert(r[190]>=0&&r[191]<=1048576*r[53])
      assert(eligible>=r[43])
      if(r[53]===1)assert.equal(eligible,r[44],'filtered demand does not reconcile')
      if(r[53]===0)assert.equal(r[191],0)
    }
  }
  const taskOnly=mode===191||mode>=185&&mode<=189
  if(taskOnly)mode-=100
  if(!clocked&&[100,1,2,3,4].includes(mode)){
    for(const [i,r] of rows.entries()){
      assert.equal(r[4],seed)
      assert.equal(r[8],i+1)
      assert.equal(r[42],0)
      assert.equal(r[158],0)
      assert.equal(r[43],r[23])
      const ordered=r.slice(100,116).reduce((a,b)=>a+b,0)
      assert(r[116]<=1024&&ordered>=r[116])
      assert(r[122]>=0&&r[122]<=r[116],'stationary ordered cells')
      assert.equal(r[123],0,'unused wet allocation counter during profiling')
      assert.equal(r[124],0,'unused wet free list during profiling')
      assert(r[117]>=0&&r[117]<=r[43])
      const searches=r[129]-(rows[i-1]?.[129]??0),replays=r[130]-(rows[i-1]?.[130]??0)
      assert(r[119]>=0&&r[119]<=r[118]&&r[118]<=searches+replays)
      assert(r[150]>=0&&r[151]>=0)
      assert.equal(r[150]+r[151],searches,'pressure batch accounting')
      assert.equal(r[102],r.slice(159,164).reduce((a,b)=>a+b,0),'ordered water')
      assert.equal(r[104],r.slice(164,168).reduce((a,b)=>a+b,0),'ordered melt')
      for(const field of [153,154])assert(r[field]>=(rows[i-1]?.[field]??0),'support count')
      assert(r[120]>=0&&r[120]<=replays&&r[121]>=r[120]&&r[121]<=1536*r[120])
      if(r[50])assert(r[116]>=960&&ordered>1024)
      else assert.deepEqual(r.slice(116,118),[ordered,0])
      if(mode===3){
        assert.equal(r[34],Math.trunc((i%240)*4194304/240))
        assert.equal(r[36],[65536,262144,1048576][Math.floor(i%720/240)])
      }
    }
    if(mode===4&&seed===6221105&&rows.length===960)assert.equal(end[61],2047)
  }
  if(mode===92){
    const people=rows[0][151]
    assert(people>=8*24&&people<=16*24&&people%24===0)
    for(const [i,r] of rows.entries()){
      assert.equal(r[151],people)
      assert(r[152]>=people+r[62]-r[63]&&r[152]<=people)
      assert(r[92]>=0&&r[92]<=15)
      if(i)assert.equal(rows[i-1][92]&r[92],rows[i-1][92],'crafting history lost')
      if(seed===6221105&&r[131]===81920&&r[8]<=720)
        assert.equal(r[92],r[8]<392?0:r[8]<559?1:9,'first tools and spears at tick '+r[8])
      assert(r[153]>=0&&r[153]<=r[152])
      assert(r[154]>=0&&r[155]>=0)
      if(!clocked){
        assert.equal(r[8],i+1)
        assert.equal(r[10],rows[0][10])
        assert.equal(r[10],r.slice(11,18).reduce((a,b)=>a+b,0))
        assert.equal(r[11],r[102])
        assert.equal(r[15],r[18])
        assert.equal(r[122],r[163])
        assert.equal(r[165]+r[167],0)
      }
    }
    if(end[8]>=720)assert(end[65]>0&&end[152]>0,'inactive settlements')
  }
  if(mode===35){
    for(const r of rows)assert.equal(r[43]+r[44]+r[45]+r[49]+r[57]+r[58],0)
  }
  if(mode===36){
    assert(end[152]>0)
    for(const [i,r] of rows.entries()){
      assert(r[152]<=8*Math.ceil(r[8]/8))
      if(i)assert(r[152]>=rows[i-1][152])
    }
  }
  if(mode===39){
    assert.equal(rows[0][44],1022**2)
    for(const [i,r] of rows.entries()){
      assert.equal(r[8],i+1)
      assert.equal(r[43],Math.min(r[131],r[44]))
      assert.equal(r[50],0)
      assert(r[149]<=Math.ceil(1048576/r[131])-1,'tile rotation bound at step '+r[8])
      assert(r[189]>=r[43]&&r[189]<=r[43]*64)
    }
    if(rows.length>=13&&end[131]===81920)assert(rows.some(r=>r[149]===12))
  }
  if(mode===90){
    let head=16370,pending=16384,searched=0
    for(const [i,r] of rows.entries()){
      if(i===74){
        assert.equal(pending,0)
        pending=24
      }
      assert.equal(r[151],pending)
      assert.equal(r[152],head)
      const n=Math.min(pending,Math.max(12,Math.min(512,pending-512)))
      pending-=n
      searched+=n
      head=(head+n)&16383
      assert.equal(r[46],pending)
      assert.deepEqual(r.slice(128,131),[0,searched,0])
      assert.equal(r[188],16384)
      assert.equal(r[187],Math.min(i,73))
    }
    if(rows.length>=76)assert.equal(pending,0)
  }
  if(mode===91){
    const release=clocked?660:16
    let landed=0
    for(const r of rows){
      const n=r[151]-1
      assert(n>=landed&&n<=12)
      if(r[8]<=release+39)assert.equal(n,0)
      if(!clocked&&!taskOnly)assert.equal(r[103],24576)
      landed=n
    }
    if(end[8]>=release+256){
      assert.equal(landed,12)
      assert.equal(end[48],0)
    }
  }
  if(mode>=85&&mode<=89){
    const total=mode===89?3584:mode===86?317:4960
    const release=clocked?660:16
    let wet=0,thermal=0
    for(const [i,r] of rows.entries()){
      assert.equal(r[154],1)
      const amount=r[151]>>>7, height=r[151]&127
      assert(amount<=total)
      assert.equal(amount===0,height===0)
      assert(r[152]<=r[8])
      if(r[152]<=release)assert.equal(amount,0)
      if(!clocked&&!taskOnly){
        assert.equal(r[152],i+1)
        assert.equal(r[8],i+1)
        assert.equal(r[10],mode===89?0:total)
        assert.equal(r[10],r.slice(11,18).reduce((a,b)=>a+b,0))
        assert.equal(r[15],r[18])
        assert.equal(r[101],mode===89?total:0)
        assert.equal(r[122],r[163])
        assert.equal(r[165]+r[167],0)
        if(mode===87)assert.equal(r[107]+r[164],247,'preserved leaves')
        if(mode===88)assert(r[104]<=360)
      }
      wet=Math.max(wet,r[153])
      thermal=Math.max(thermal,r[85])
    }
    if(end[8]>=release+256){
      assert(rows.some(r=>r[151]>>>7),'material reached the catch basin')
      if(mode===86)assert(end[128]>0,'connected flow')
      if(mode===87)assert(wet>0,'foliage was flooded')
      if(mode===88)assert(thermal>0,'lava was quenched')
    }
  }
  if(mode>=72&&mode<=77){
    const mixed=Boolean(mode&1), audit=mode>=74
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
  if((mode===76||mode===77)&&end[8]>300){
    const cutoff=rows[299]
    for(const r of rows.slice(300)){
      for(const field of [133,134,144,146])assert.equal(r[field],cutoff[field])
      assert(r[141]<=cutoff[141]&&r[142]<=cutoff[142])
    }
    if(end[8]>=1200){
      assert(end[135]>cutoff[135],'no sand reached the outlet after cutoff')
      if(mode===77)assert(end[136]>cutoff[136],'no water reached the outlet after cutoff')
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
    if(!clocked)assert.equal(end[8],rows.length)
    assert.equal(end[175]+end[176]+end[177]+end[178]+end[188],12*end[8])
    if(end[8]>=100){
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
  if(r.status!==0){
    const last=Array.from(r.stdout.matchAll(/^retired (\d+) ([-\d ]+)\r?$/gm)).at(-1)
    console.error('Device stopped',id,'last retired',last?.[1]??'none')
    if(last)console.error(last[2])
    throw Object.assign(new Error(r.stderr.slice(-1200)),{deviceStopped:true})
  }
  const rows=parse(r.stderr+'\n'+r.stdout,n)
  if(flags.includes('--lifecycle')){
    assert.match(r.stdout,/^lifecycle rejected missing features, insufficient limits and unavailable memory\r?$/m)
    for(const width of [1919,1920])assert(r.stdout.includes('Vulkan presentation rebuilt for '+width+'x1080'))
    const frames=Array.from(r.stdout.matchAll(/^frame_time index=(\d+) .*?rendered=(\d+) /gm))
    assert.equal(frames.length,n)
    assert.deepEqual(frames.filter(m=>m[2]==='0').map(m=>Number(m[1])),[1,4])
  }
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
  if(mode==='finite'||mode==='fixtures'){
    const rows=parse(readFileSync(file,'utf8'),3,mode)
    console.log('Verified',mode,rows.at(-1)[2],'cases')
  }else if(mode==='trials'){
    // Number of real steps between the original setup and assertion.
    const counts=[12,4,1,1,1,1,12,128,1,277,63,2,2,180,220,256,320,28,16,1]
    const scenes=counts.map((n,i)=>[301+i,n])
    scenes.push([323,291],[324,3],[325,384],[326,46],[327,1],[328,74],[329,1],[330,2],[331,2],[332,1],[333,1],[334,1],[335,1],[336,1],[337,1],[338,1],[339,1],[340,1],[341,1],[342,1],[343,1],[344,1],[345,1],[346,1],[347,1],[348,1],[349,1],[350,1],[351,1],[352,1],[353,1],[354,1],[355,1],
      [356,1],[357,2],[358,1],[359,1],[360,1],[361,1],[362,1],[363,1],[364,1],[365,1],[366,9],[367,1],[368,1],[369,1],[370,1],[371,1],
      [382,1],[383,1],[384,1],[385,2],[386,2],[387,1],[388,1],[389,1],[390,1],[391,1],[392,1],[393,1],[394,1],[395,1],[396,1],[397,1],[398,1],[399,1])
    const failures=[]
    for(const [id,n] of scenes){
      try{
        const rows=run(file,n,id,['--validation','--frame-times'])
        for(const [i,r] of rows.entries()){
          assert.equal(r[150],id)
          assert.equal(r[154],i+1)
          assert.equal(r[151],0,'case '+id+', step '+r[152]+', original check '+r[151])
          if(id!==328){
            const firstTick=id===312?65535:id===313?131070:id===324?100:1
            assert.equal(r[8],firstTick+(id===308?i>>>2:i),'trial tick '+(i+1))
            assert.equal(r[53],1)
            assert.equal(r[26],(i+1)%3*20)
          }
          assert.equal(r[42],0)
          assert.equal(r[10],r.slice(11,18).reduce((a,b)=>a+b,0))
          assert.equal(r[11],r[102])
          assert.equal(r[15],r[18])
          assert.equal(r[122],r[163])
          assert.equal(r[123],r[163]+r[166])
          assert.equal(r[165]+r[167],0)
          if((id>=382&&id<=384)||id===389){
            // Gas on the uphill side cannot be displaced, in either hemisphere.
            // Rule 8 keeps the source in the ordered pass.
            assert.deepEqual([r[49],r[57],r[58],r[108]],[1,0,0,1])
          }
          if(id===385||id===386||id===391){
            // A sealed stem stays submerged. Cooling and impulses still run.
            // Removing the floor wakes the grain and releases the saved stem.
            assert.deepEqual([r[49],r[102],r[122],r[123]],[1,1,1-i,1])
            assert.equal(r[128],0)
          }
          if(id===387||id===388)assert.deepEqual([r[49],r[108],r[57],r[58]],[1,1,0,0])
          if(id===390)assert.deepEqual([r[49],r[105],r[57],r[58]],[1,1,0,0])
          if(id===392||id===393){
            // A preceding grain opens a pocket within a tile or across its edge.
            assert.deepEqual([r[49],r[101],r[102],r[122],r[123]],[id===392?1:2,1,1,0,1])
          }
          if(id===364||id===365){
            // Wrapped feed ring. One vacancy under saturation. No lost wake.
            assert.equal(r[102],288)
            assert.deepEqual([r[46],r[54],r[129],r[188]],id===364?
              [0,0,12,12]:[15872,11,512,16384])
          }
          if(id===371){
            // Two scan pages with one already pending request per chamber.
            assert.deepEqual([r[46],r[54],r[102],r[129],r[188]],[276,0,6912,12,288])
          }
          if(id===369||id===370){
            assert.deepEqual([r[49],r[102]],[1,1])
          }
          if(id===366){
            assert.deepEqual([r[43],r[49],r[153],r[189]],[1,Number(!(i&7)),63-(i>>>3),0])
          }
          if(id===367||id===368){
            assert.deepEqual([r[49],r[57],r[189]],[0,Number(id===368),1])
          }
          if(id===362){
            // Final neighbor exposed, followed by an eight-cell heat ray.
            assert.equal(r[104],8)
            assert.equal(r[189],8)
            assert.equal(r[50],0)
          }
          if(id===363){
            // The side branch also aliases the backup slot for the outlet.
            assert.equal(r[102],102)
            assert.deepEqual(r.slice(128,130),[1,1])
            assert.deepEqual([r[190],r[153]],[1,1],'exact search after two collisions')
          }
          if(id===356||id===357){
            // Tick zero at x=4096, 128 isolated temperatures 16 cells apart.
            // Recompute the scheduled coolings and moves per position on device.
            assert.equal(r[104],128)
            assert.equal(r[189],128,'exposed melt must stay awake')
            assert.equal(r[50],0)
            assert.deepEqual([r[153],r[155]],id===356?[4,28]:[2*i,0])
            assert.deepEqual(r.slice(57,59),[r[155],0])
            if(id===356)assert.equal(r[49],4)
          }
          if(id===358){
            assert.equal(r[104],2)
            assert.deepEqual(r.slice(57,59),[1,0],'four-cell spill requires the hotter melt')
            assert.equal(r[49]+r[50],0)
          }
          if(id===359||id===361){
            assert.equal(r[49],1)
            assert.deepEqual([r[104],r[113],r[102]],[1,0,1],id===359?'radiation':'conduction')
          }
          if(id===360){
            assert.equal(r[49],1)
            assert.deepEqual([r[104],r[108]],[1,1],'displace the plume once')
          }
          if(id===352||id===353){
            assert.equal(r[108],768)
            assert.equal(r[110],768)
            assert.equal(r[50]+r[49],0,'uncomplicated gas entered the ordered queue')
            assert.equal(r[189],1536)
            // Independently enumerate the original roll at tick zero.
            assert.deepEqual([r[153],r[155]],[107,77],'single aging per original gas cell')
            if(id===352)assert(r[57]>0&&r[58]>0,'plumes must follow vacancies')
            else assert.equal(r[57]+r[58],0,'sealed box')
          }
          if(id===354||id===355){
            const trapped=Number(id===355)
            assert.equal(r[10],1)
            assert.equal(r[110],0)
            assert.deepEqual([r[13],r[102],r[122]],[1-trapped,trapped,trapped])
            assert.equal(r[123],1)
          }
          if(id===350||id===351){
            // A second inlet can refill the first one's empty source.
            // A displaced gas already moved once and must stay there.
            assert.equal(r[102],53)
            assert.equal(r[108],Number(id===351))
            assert.deepEqual(r.slice(128,130),[id===350?2:1,2])
            assert.equal(r[191],0,'unresolved source refill')
          }
          if(id===348||id===349){
            // Opposite ends of the first elbow share one slot. Both pipes
            // discharge the same way, only the first needs the second table.
            assert.equal(r[102],id===348?81:80)
            assert.deepEqual(r.slice(128,130),[1,1],'bent channel')
            assert.equal(r[190],Number(id===348),'local search collision')
          }
          if(id===346||id===347){
            const depth=id===346?164:5
            assert.equal(r[102],3*depth)
            assert.equal(r[103],2*depth+1)
            assert.deepEqual(r.slice(128,130),[1,1],'symmetric spill')
          }
          if(id===398||id===399){
            // A two-row slab crosses both tile boundaries. Preserve the
            // material of each layer and return displaced water to the rear.
            assert.deepEqual([r[102],r[103],r[174]],[id===399?10:0,20,1])
          }
          if(id>=394&&id<=397){
            // Two columns straddle a mask word, then a row boundary.
            // Removing one wall cell connects the searches.
            const linked=id&1
            assert.equal(r[102],46+linked)
            assert.equal(r[103],95-linked)
            assert.deepEqual(r.slice(128,131),[2,2,linked])
            assert.equal(r[46],0)
          }
          if(id>=342&&id<=345){
            const sealed=id<=343
            assert.equal(r[102],144)
            assert.equal(r[103],sealed?54:53)
            assert.equal(r[108],id&1)
            assert.deepEqual(r.slice(128,130),[sealed?1:6,6],sealed?'one contested outlet':'open channel')
            assert(r[130]>=5&&r[46]===0)
          }
          if(id===339){
            assert.equal(r[102],32)
            assert.equal(r[113],32)
            assert.equal(r[153],32)
            assert.equal(r[174],0,'ice cannot rise through an uncovered surface')
          }
          if(id===340||id===341){
            assert.equal(r[106],id===340?400:18)
            assert.equal(r[172],r[106])
            assert.equal(r[174],id===340?1:9)
          }
          if([336,337,340].includes(id)){
            assert(r[153]>=120&&r[153]<r[172],'resume the bounded search at the edge')
          }
          if(id>=333&&id<=335)assert.equal(r[153],1152,'reuse the complete island')
          if(id===337||id===338){
            assert.equal(r[106],id===337?684:12)
            assert.equal(r[172],r[106])
            assert.equal(r[174],id===337?1:12)
          }
          if(id>=333&&id<=336){
            assert.equal(r[102],id===334?96:id===335?1248:0)
            assert.equal(r[172],id===336?4096:1152,'searched cells')
            assert.equal(r[173],id===336?1:0,'support limit')
            assert.equal(r[174],id===336?0:1,'moving island')
          }
          if(id===332){
            assert.equal(r[102],288)
            assert.deepEqual(r.slice(128,130),[12,12],'one transfer per inlet')
            assert(r[130]>=11,'overlapping searches must be revised')
            assert.equal(r[46],0)
          }
          if(id===331){
            assert.equal(r[101],1)
            assert.equal(r[111],2048)
            if(!i){
              assert.deepEqual(r.slice(43,46),[17,33,16])
              assert.equal(r[50],16)
              assert.equal(r[189],1025)
            }
          }
          if(id===330){
            assert.equal(r[155],16,'only the perimeter has thermal exposure')
            if(!i)assert.equal(r[153],16,'inert perimeter has no ordered contact')
            assert.equal(r[85],i,'quench on interior contact')
            assert.equal(r[10],i)
            assert.equal(r[103]+r[104],49-i)
          }
          if(id===329){
            assert.deepEqual(r.slice(101,103),[12,12])
            assert.equal(r[155],15,'missing intermediate vacancy check')
            assert.equal(r[189],24)
            assert.deepEqual(r.slice(55,60),[4,12,4,12,0])
            assert.equal(r[128],0)
          }
          if(id===303)assert.equal(r[101]+r[102],2)
          if(id===312||id===313)assert.equal(r[101],2)
          if(id===317)assert.equal(r[102],49*24)
          if(id===318)assert.equal(r[102],1)
          if(id===323&&i===290){
            assert(r[153]>=8193,'missing scheduled tiles')
            assert.equal(r[155],8192,'legacy queue cap')
            assert.equal(r[131],8192)
            assert.equal(r[43],r[23])
            assert(r[43]<8192,'empty tiles received credit')
            assert.equal(r[45],0)
          }
          if(id===324){
            const queued=[1024,2,0][i]
            assert.equal(r[153],queued)
            assert.equal(r[155],queued)
            assert.equal(r[23]+r[43]+r[44]+r[45],0,'empty bank received credit')
          }
        }
      }catch(e){
        if(e.deviceStopped||e.code==='ETIMEDOUT')throw e
        failures.push([id,e.message]);console.error(id,e.message)
      }
    }
    try{
      const storm=run(file,540,321,['--validation','--frame-times'])
      compare(storm,run(file,540,322,['--frame-times']))
      compare(run(file,720,372,['--validation','--frame-times']),run(file,720,373,['--frame-times']))
      for(const id of [374,375,378,379])compare(run(file,1,id+2,['--frame-times']),run(file,1,id,['--validation','--frame-times']))
    }catch(e){failures.push(['storm',e.message]);console.error('storm',e.message)}
    assert.deepEqual(failures,[])
    console.log('Original simulation contracts passed',scenes.length,'scenes',scenes.reduce((s,[,n])=>s+n,0),'steps')
  }else if(mode){
    const rows=parse(readFileSync(file,'utf8'),Number(count))
    check(rows,Number(mode),seed===undefined?6221105:Number(seed))
    console.log('Verified',file,rows.length,'records')
  }else{
    for(const [id,n] of [[66,30],[67,4],[68,30],[69,22],[70,1],[71,100],[78,200],[79,200],[80,64],[83,64],[84,64]]){
      // reserveStart can run 88 times per frame. Use whole-frame timings
      // for long checks to keep every requested sample within capacity.
      const baseline=run(file,n,id,n*88>16384?['--validation','--frame-times']:['--validation'])
      if(id===68)compare(baseline,run(file,n,id,['--validation','--frame-times','--lifecycle']))
    }
    for(const [id,n] of [[35,16],[36,64],[39,32],[90,80],[91,300],[92,720],[76,2100],[77,2100]]){
      run(file,n,id,['--validation','--frame-times'])
    }
    const validated=run(file,112,65,['--validation'])
    const repeated=run(file,112,65,['--compute-only','--frame-times'])
    compare(validated,repeated)
    compare(validated,run(file,112,65,['--validation','--frame-times','--lifecycle']))
    const physics=run(file,721,32,['--compute-only','--frame-times'])
    compare(physics,run(file,721,32,['--frame-times']))
    compare(physics,run(file,721,32,['--validation','--frame-times','--lifecycle']))
  }
}
