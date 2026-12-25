// Device checks consume only retired simulation words and non-image timings.
// Stored logs are also accepted so a failed assertion never discards the run.
import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'

export const timedScenes=[202,236,272,273,285,286,287,288,289,291,201,292,300,235,203]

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
    assert.equal(v[2],15,'expected gradual geothermal heating')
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
  const wideSupply=mode>=1_000_000&&mode%1_000_000>131072
  if(mode>=1_000_000){
    const limit=mode%1_000_000
    for(const r of rows)assert.equal(r[131],limit)
    mode=Math.floor(mode/1_000_000)
  }
  const localValley=mode>=594&&mode<600
  if(localValley)mode-=100
  const localBank=mode>=631&&mode<=637
  if(localBank)mode-=100
  if(mode>=531&&mode<=537){
    // Break the same dam at the pole, at 23 degrees and in reverse.
    // Then release a full bank over a cliff, pour at both orientations
    // for 180 ticks, and leave an initially level radial surface alone.
    const tilted=mode!==531,s=tilted?39:0,c=tilted?92:100
    const cliff=mode>=534&&mode<=536,pour=mode===535||mode===536
    let rock=0,initial=0
    for(let y=-248;y<200;y++)for(let x=-384;x<384;x++){
      const u=(c*x+s*y)*([533,536].includes(mode)?-1:1),v=c*y-s*x
      const floor=cliff?(u<0?-3200:6400):0
      if(u< -19200||u>=19200||v< -17600||v>=floor)rock++
      else if(mode===537?(1328+x)**2+(3136-y)**2<=3470**2:
        cliff?mode===534&&u<0&&v>=-15200:v>=(u<0?-12000:-2400))initial++
    }
    let added=0
    for(const [i,r] of rows.entries()){
      const water=initial+r[152]
      assert.deepEqual([r[8],r[150],r[151],r[174]],[i+1,mode,0,water],'bank inventory')
      if(!localBank)assert.deepEqual([r[10],r[102],r[103]],[water,water,rock],'bank census')
      assert(r[152]>=added&&r[152]-added<=1793)
      if(!pour||i===0||i>180)assert.equal(r[152],added,'unexpected water source')
      added=r[152]
      assert(r[168]<=water&&r[170]<=r[168]&&r[169]<=r[168])
      assert(r[172]+r[176]<=r[171]&&r[171]<=r[168]&&r[175]<=water)
      assert(Math.abs(r[173])<=192*water)
    }
  }
  if(mode>=494&&mode<=499){
    // A broad crest, a calm radial shoreline, then the same sea above
    // an open shaft or a plug. Each gauge spans 128 columns, not one tile.
    let water=0,surplus=0
    for(let x=-380;x<380;x++){
      const radius=mode<498?3310:x<0?3334:3286
      const top=mode===494?64+Math.min(128,Math.abs(x)*3>>3):
        3456-Math.floor(Math.sqrt(radius**2-x*x))
      const quantity=mode>=498&&x>=0&&x<4?(mode===499?30:0):224-top
      water+=quantity
      surplus+=x<0?quantity:-quantity
    }
    const relief=r=>(r[176]-(r[175]+r[177])/2)/128
    for(const [i,r] of rows.entries()){
      assert.deepEqual([r[8],r[174],r[151]],[i+1,water,0],'reservoir balance')
      if(!localValley)assert.deepEqual([r[10],r[102]],[water,water],'planet census')
      if(mode<496||mode>=498)assert.equal(r[168],0,'water crossed solid floor')
      if(mode===498)assert.equal(r[173],surplus,'flow crossed the sealed partition')
      if(mode===497)assert.equal(r[179],0,'water crossed plug')
      assert(r[170]<=24&&r[171]<=24&&r[172]<=224*68)
    }
    // A level surface has an extra ~12 cells at the centre due to curvature.
    if(mode===495||mode===498)assert.equal(end[152],0,'unbalanced or disconnected flow')
    if((mode===494||mode===499)&&rows.length>=240)assert(end[152]>0,'connected flow not exercised')
    if(mode===495)assert(Math.abs(relief(end)-12)<2,'sea moved away from level')
    if(mode===494&&rows.length>=720)assert(Math.abs(relief(rows[719])-12)<8,'crest failed to flatten')
    if(mode===496&&rows.length>=720){
      assert(rows[149][172]>0,'fall did not reach the lower cave')
      assert(rows[719][172]>224*68*.9,'cave did not fill')
    }
    if(mode===499&&rows.length>=240)assert(end[173]<surplus*.9,'no flow through the submerged gap')
    if(mode===497&&rows.length>=360)assert.equal(rows[359][168],24*64,'water stopped above the plug')
  }
  if(mode>=440&&mode<=457){
    const packet=mode<445||mode>=450,jet=mode===449
    const [x,y]=mode===443||mode===447?[3344,640]:[441,442,444,446].includes(mode)?
      [1584,2944]:mode===448?[2272,2336]:[0,3376]
    const radius=Math.hypot(x,y)
    const start=packet?Math.hypot(mode===443?x:x+23,mode===443?y+23:y):
      jet?radius:radius+15+([446,448].includes(mode)?24:12)
    const limit=Math.ceil((start+10+(mode===444?8:0))**2)
    for(const [i,r] of rows.entries()){
      assert.deepEqual([r[8],r[42],r[53],r[150],r[151]],[i+1,0,1,mode,0])
      assert.deepEqual([r[10],r[102]],[r[152],r[152]],'airborne water budget')
      if(packet||jet)assert.equal(r[10],jet?1:mode===444?192:48)
      if(!packet&&!jet&&i>=16)assert.equal(r[10],rows[15][10])
      assert(Math.max(r[168],r[175])<=limit,'unsupported water gained altitude at tick '+(i+1))
      if(packet&&i>=12)assert.equal(r[174],0,'packet still at launch height')
      // Gravity is radial. Height along just one map axis is misleading off the poles.
      if(!jet&&i>=(packet?40:95)){
        assert(Math.max(r[168],r[175])<(radius-10)**2,'airborne current failed to come down')
      }
    }
    if(mode>=450){
      const reach=mode===450||mode===452||mode===456
      const supports=mode<452||mode>=456?1:mode===455?23:22
      assert.deepEqual([rows[0][103],rows[0][155],end[103]],[supports,reach?2:0,0],
        'only a strong current with a nearby ledge can sustain a sheet over the lip')
    }
    if(jet)assert.deepEqual(rows.slice(0,8).map(r=>r[155]),[4,7,9,10,9,7,4,0],'pressure jet must fall back')
    if(packet){
      assert.equal(end[173],0,'water must fall away from the launch point')
      assert(end[170]>=60,'falling front did not advance')
    }
  }
  if(mode===429){
    // Residual heat at two basalt corners. The sealed drop stays
    // cold; the exposed one warms by two levels and cools the bed.
    assert.deepEqual([...end.slice(168,172),end[102],end[10]],[2,34,63,60,2,2],
      'contact through a sealed basalt corner')
  }
  if(mode===438||mode===439){
    // Identical wind, diagonal gravity, snow and banked flame. Only
    // the east wall changes. Neither weather nor radiation fires.
    const open=Number(mode===439)
    assert.deepEqual([end[153],end[155],end[102],end[109],end[10]],[open?2:9,245,open,1-open,1],
      'snow through sealed corner')
  }
  if(mode===430){
    assert.deepEqual([end[10],end[13],end[102],end[110],end[122],end[123]],[1,0,1,0,1,1],
      'tall cave must condense locally and keep the plant')
  }
  if(mode>=431&&mode<=437){
    const total=mode>=434&&mode<=436?16:28
    for(const [i,r] of rows.entries()){
      const closed=mode!==433&&mode!==435&&!(mode===432&&i>=32)
      assert.deepEqual([r[8],r[42],r[53],r[150],r[151]],[i+1,0,1,mode,0])
      assert.deepEqual([r[10],r[11]+r[17],r[13],r[15],r[103]],[total,total,0,0,90+4*Number(closed)],
        'chamber inventory at tick '+(i+1))
      assert.deepEqual([r[171],r[172]],[r[102],r[110]],'escaped chamber')
      if(closed)assert.equal(r[169],0,'steam crossed a rock plug')
      if(closed&&(mode===431||mode===432)&&i>=2)assert.equal(r[168],total,'confined hot water')
      if(mode===437)assert.deepEqual([r[170],r[110]],[0,0],'ungenerated heat source')
      if((mode===434||mode===436)&&i>=12){
        assert(r[110]>0&&r[110]<total,'closed chamber lost phase balance at '+(i+1))
        assert.equal(r[170],mode===434?8:15)
      }
    }
    const opening=mode===432?32:0
    if((mode===433||mode===432)&&rows.length>opening+16){
      assert(rows[opening+1][110]>0,'no flash on pressure relief')
      assert(rows[opening+16][169]>0,'steam did not rise through the vent')
      assert(end[110]>=total/2,'hot exposed water stayed put')
    }
    if(mode===435&&rows.length>=60)assert(end[169]>4,'vent did not relieve saturation')
  }
  if(mode>=520&&mode<=530){
    // Same cold water and backed rock in each chamber. Keep the two
    // original cave positions, then descend through the heating bands.
    // Drop a 4x4 packet 256 cells in 528–530. The last shaft is unheated.
    const fall=mode>=528,width=mode<524||fall?4:32,total=4*width
    const rocks=2*(fall?260:39)+2*(width+2)+(mode===520?width:0)
    const top=[1496,1496,1224,1650,1700,1900,2100,2200,1685,1885,1885][mode-520]
    const [grace,boil]=[[240,600],[120,300],[24,96],[12,48]][mode-524]??[Infinity,Infinity]
    for(const [i,r] of rows.entries()){
      assert.deepEqual([r[8],r[42],r[53],r[150],r[151],r[153],r[155]],[i+1,0,1,mode,0,top,width])
      assert.deepEqual([r[10],r[11]+r[17],r[13],r[15],r[103]],[total,total,0,0,rocks])
      assert.deepEqual([r[171],r[172]],[r[102],r[110]],'escaped chamber')
      if(mode<524||mode===530)assert.equal(r[170],0,'ordinary cave heated from the backing')
      if(fall){
        assert(r[173]>=0&&r[173]<=r[171]&&r[174]<=260)
        assert.equal(r[174]>=257,r[173]>0,'water at foot of shaft')
        if(mode===530)assert.equal(r[110],0,'steam without backing')
        continue
      }
      if(i<grace)assert.equal(r[110],0,'cold pool flashed too soon')
      if(mode===524||mode===525){
        assert(r[110]-(rows[i-1]?.[110]??0)<=total/8,'a whole surface boiled at once')
      }
    }
    if(fall&&rows.length>=300){
      if(mode===530){
        assert.equal(end[173],total,'unheated fall did not settle')
      }else{
        const firstSteam=rows.findIndex(r=>r[110]>0)
        assert(firstSteam>0,'expected a cold start followed by steam')
        if(mode===528)assert(rows.slice(0,firstSteam).some(r=>r[173]===total),
          'cold stream boiled before crossing the first heating band')
        else assert(rows.some(r=>r[173]>=total/2),'too little water survived the deeper fall')
      }
    }
    if(rows.length>=boil){
      assert(rows.slice(0,boil).some(r=>r[110]>0),'pool slept instead of warming')
      assert(end[169]>0&&end[110]>=total/4,'no sustained steam rising from a hot pool')
    }
  }
  if(mode>=425&&mode<=428){
    const sign=mode===425?1:mode===426?2:0
    assert.deepEqual([end[10],end[151],end[152],end[155]],[20,0,sign,sign?12:0],'edge shear, threshold or wall')
  }
  if(mode===508||mode===509){
    // Four drops above a two-cell gap cannot launch as a column
    // from rest. One unit of prior falling speed enables that move.
    const moving=mode===509
    assert.deepEqual([end[10],end[102],end[151],end[153],end[155]],
      [8,8,0,moving?2:0,moving?4:0],'short fall needs momentum')
  }
  if(mode===423||mode===424){
    const deep=mode===423
    assert.deepEqual([end[10],end[151],end[153],end[155]],[deep?16:14,0,deep?8:4,deep?8:7],'head and run length')
  }
  if(mode===419)assert.deepEqual([end[151],end[152],end[153],end[155]],[0,72,104,114],'compression and shear')
  if(mode===420){
    for(const r of rows)assert.deepEqual([r[10],r[102],r[57],r[58],r[151]],[128,128,0,0,0])
    assert.deepEqual([rows[0][152],rows[0][153],rows[0][155]],[2,4,84],'current crossing a tile boundary')
    if(rows.length>=32)assert.equal(end[155],0,'undriven current did not decay')
  }
  if(mode===421||mode===422){
    assert.deepEqual([end[10],end[151],end[153],end[155]],[3,0,2,mode===421?40:44],'shear slows the emerging jet')
  }
  if(mode===415)assert.deepEqual([end[151],end[152],end[155],end[102],end[103]],[0,16,15,48,0],'vent under free fall')
  if(mode>=410&&mode<=414){
    // Top-row shear in both directions. Uniform motion, insufficient
    // energy and an obstructed interior must all stay still.
    const turn=mode===410?1:mode===411?2:0
    const water=mode===414?15:16
    for(const [i,r] of rows.entries()){
      assert.deepEqual([r[8],r[10],r[102],r[103]],[i+1,water,water,36-water])
      assert.deepEqual([r[57],r[58],r[128],r[152],r[155]],[0,0,0,turn*Math.min(i+1,16),i>=16||!turn?0:12])
    }
  }
  // Cases 500–507 use the same setup, motion and gauges without
  // repeating pressure decisions or taking a planet-wide inventory.
  const playing=mode>=500&&mode<508
  if(playing)mode-=100
  if(mode>=400&&mode<408){
    // Opposite sloping banks, a lidded shaft, a dam break with and
    // without an obstacle, still water, deep banks and a quarter turn.
    const water=[6096,6096,6096,6840,6584,6080,8848,6096][mode-400]
    const sealed=mode>=402&&mode<=405
    const rock=670+32*Number(sealed)+256*Number(mode===404)
    for(const [i,r] of rows.entries()){
      assert.deepEqual([r[8],r[42],r[53],r[150],r[151],r[154]],[i+1,0,1,mode,0,i+1])
      if(playing)assert.deepEqual([r[10],r[174],r[180]],[0,water,0],'local basin gauge at tick '+(i+1))
      else assert.deepEqual([r[10],r[11],r[102],r[103],r[174],r[180]],
        [water,water,water,rock,water,0],'basin material or wall at tick '+(i+1))
      if(sealed)assert.equal(r[168],0,'water below the lid')
      assert(r[168]>=0&&r[168]<=2048&&r[169]<=Math.min(1024,r[168]))
      assert(r[170]<=32&&r[171]<=32&&r[172]<=512)
      assert(r[155]<=79&&r[153]*190>=(water-r[168])**2,'inconsistent column gauge')
      assert(Math.abs(r[173])<=water-r[168]&&r[179]<=water)
      if(mode===404){
        const turns=r[152]&65535,lee=r[152]>>>16
        assert(lee<=turns&&turns*12<=water*r[8],'excess rotation')
      }
      if(mode===405)assert.deepEqual([r[155],r[179],r[57],r[58],r[152]],[33,0,0,0,0],'calm water')
    }
    if(mode===400||mode===401||mode===407){
      // A full shaft beneath a high bank is still a failed release.
      for(const [tick,spread] of [[120,12],[240,3]]){
        if(rows.length<tick)continue
        const r=rows[tick-1],left=water-r[168]
        assert(190*r[153]-left**2<=(190*spread)**2,'uneven water surface at tick '+tick)
      }
    }
    if(!sealed&&rows.length>=120){
      assert(rows[29][169]>=64&&rows.slice(0,30).some(r=>r[170]>=8),'dry shaft center')
      assert(rows[119][168]>=1844&&end[168]===2048,'shaft still empty')
    }
    if(mode===403&&rows.length>=360){
      const surplus=Math.max(...rows.slice(0,120).map(r=>-r[173]))
      assert(surplus>water*.04&&Math.abs(end[173])<water*.01,'wave must overshoot and settle')
    }
    if(mode===404&&rows.length>=240)assert(end[152]>>>16,'no roll behind the obstacle')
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
  if(mode===0||mode===96){
    for(const r of rows){
      assert.deepEqual([r[4],r[132],r[154]],[seed,1,Number(mode===0)],'startup profile')
      assert(r[5]>0&&r[6]>=80&&r[7]>=80,'empty planet')
    }
  }
  if(mode===99){
    // Exercise input, clock, draw and dispatch state only. The platform
    // disables the editor in all probes, including this simulated handshake.
    assert.equal(rows.length,10)
    assert.deepEqual(rows.map(r=>r[30]),[0,1,1,1,0,1,1,1,0,0])
    for(const [i,r] of rows.entries()){
      const blocked=i>=1&&i<=3||i===6
      assert.equal(r[191]===-2147483648,blocked)
      assert.equal(r[9]===0,blocked,'hide UI during review')
      assert.equal(r[40],0,'report input painted a cell')
      if(i>=1&&i<=7)assert.equal(r[8],rows[0][8],'paused time advanced')
    }
    assert.equal(end[8],rows[0][8]+2,'input did not resume')
  }
  if(mode===98){
    assert.equal(rows.length,12)
    assert.deepEqual(rows.slice(1,7).map(r=>r[133]),[0,1,2,4,4,0])
    assert.deepEqual(rows.slice(7).map(r=>r[133]),[0,1,2,2,0])
    assert.deepEqual(rows.map(r=>r[134]),[0,0,0,0,0,1,0,0,0,0,1,0])
    assert.equal(new Set(rows.map(r=>r[4])).size,3)
    for(const [i,r] of rows.entries()){
      assert.equal(r[132],i<6?1:i<11?2:3)
      assert.equal(r[154],Number(i>=6&&i<11),'terrain mode after replacement')
      assert.equal(r[8],0)
    }
  }
  if(mode===97){
    const first=rows[0]
    assert(first[150]>=3040&&first[150]<3310,'rift coast')
    assert(first[151]>3490&&first[151]<=3780,'rift ridge')
    assert(first[154]>0&&first[154]<=32,'rift seam or overhang')
  }
  if([32,64,65,93,94,97].includes(mode)){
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
      assert.equal(r[8],i+Number(mode!==32&&mode!==97))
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
  if(mode===101){
    for(const [i,r] of rows.entries()){
      assert.deepEqual([r[4],r[8],r[42],r[154],r[158]],[seed,i+1,0,1,0])
      if((i&63)===0)assert.equal(r[60],i+1)
      if((i&63)===17)assert((r[60]>>>0)<3*65536&&!(r[60]&65535),'unsupported walker at step '+(i+1))
    }
    mode=31
  }
  const clocked=timedScenes.includes(mode)
  if(clocked){
    for(const [i,r] of rows.entries()){
      assert.equal(r[150],mode)
      assert.equal(r[8],(i?rows[i-1][8]:0)+r[53])
    }
    if(mode===203)for(const [i,r] of rows.entries()){
      assert.equal(r[154],1,'rift planet')
      assert.equal(r[34],Math.trunc((i%240)*4194304/240))
      assert.equal(r[36],[65536,262144,1048576][Math.floor(i%720/240)])
    }
    mode-=200
  }
  if((clocked&&mode!==72&&mode!==73)||[100,1,2,3,4,31,39,92,95].includes(mode)){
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
  if(mode===39||mode===95){
    const first=rows[0]
    assert.equal(first[44],1022**2)
    assert.equal(first[189],first[43]*8,'eight particles per tile at startup')
    const last=first[43]-1
    assert.equal(first[51],(Math.floor(last/1022)+1)*1024+last%1022+2,
      'cursor after first interior strip')
    for(const [i,r] of rows.entries()){
      // The clock jumps from 2,147,450,879 to 131,070. The oldest
      // eligible tile still ages by one while the first sweep finishes.
      const tick=i<2?2147450878+i:131070+i-2
      assert.equal(r[8],mode===95?tick:i+1)
      assert.equal(r[52],i?rows[i-1][8]:mode===95?2147450877:0,'service tick')
      if(i*r[131]<1022**2)assert.equal(r[149],i,'wait during first rotation')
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
    if(!clocked&&!taskOnly&&seed===6221105&&rows.length>=720){
      const peak=Math.max(...rows.slice(0,720).map(r=>r[151]&127))
      assert.equal(peak,[46,58,46,126,62][mode-85],'reference release height')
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
    // Four triangles of side 256 or 320 tiles. Each 4×4 baffle
    // replaces one of four grains in its tile, always a sand grain.
    const expected=wideSupply?[2880,410700,821580,410880,2556]:[1792,263056,526224,263168,2044]
    const [walls,grains,dry,drops,openings]=expected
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
      assert.equal(rock,walls)
      assert.equal(startSand,mixed?grains:dry)
      assert.equal(startWater,mixed?drops:0)
      const ticks=mode>=76?Math.min(r[8],300):r[8]
      assert.equal(ports,openings*(Math.ceil(ticks/4)*(mixed?1:2)+(mixed?ticks:0)))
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
  console.log({exe,seed,id,n,flags,tick:rows.at(-1)[8],water:rows.at(-1)[(id>=500&&id<508||id>=594&&id<600)?174:10],activity:rows.at(-1)[61]})
  return rows
}

// Compare the two basin paths on every shared observation. Omit
// the global census, audit reductions and validation-only counters.
export function basinReadings(rows){
  return rows.map(v=>[...v.slice(0,10),...v.slice(21,100),...v.slice(128,159),
    ...v.slice(168,181),...v.slice(187,190)])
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
  }else if(mode==='rift'){
    for(const planet of [6221105,20261222,-123456789]){
      const day=run(file,8640,101,['--frame-times'],planet)
      console.log('rift day',planet,JSON.stringify(day.slice(-64).map(r=>r[60])))
    }
  }else if(mode==='supply'){
    // Keep the 256-tile fixture through the old high cap. Verify its
    // successor at the first larger budget and beyond available demand.
    const probes=[
      [95,131072,16],[95,163840,16],[95,262144,16],
      [75,131072,64],[75,131073,64],[75,196608,192],[75,262144,64],
      [76,163840,2100],[77,163840,2100]
    ]
    const failures=[]
    for(const [id,cap,n] of probes){
      try{
        const rows=run(file,n,id*1_000_000+cap,['--validation','--frame-times'])
        if(id===95)continue
        const tiles=cap>131072?205440:131584
        assert(rows[0][44]>=tiles,'initial triangle population')
        const fed=rows.slice(0,300)
        const wait=Math.max(...fed.map(r=>r[149]))
        assert(wait<=Math.ceil(1048576/cap)-1,'eligible tile exceeded one rotation')
        for(const r of fed){
          assert.equal(r[43],Math.min(cap,r[44]),'ordered work left behind')
          assert(r[190]>0&&(!(id&1)||r[191]>0),'missing transport')
          if(cap<=196608)assert.equal(r[43],cap,'insufficient demand')
          else assert(r[43]<cap,'counted padding at excess capacity')
        }
        const last=rows.at(-1)
        console.log('supply',id,cap,'min served',Math.min(...fed.map(r=>r[43])),
          'wait',wait,'in',...last.slice(133,135),'out',...last.slice(135,137),
          'remaining',...last.slice(141,143))
      }catch(e){
        if(e.deviceStopped||e.code==='ETIMEDOUT')throw e
        failures.push([id,cap,e.message])
      }
    }
    assert.deepEqual(failures,[])
    console.log('Supply checks passed',probes.length,'scenes',probes.reduce((s,[,,n])=>s+n,0),'steps')
  }else if(mode==='trials'){
    // Number of real steps between the original setup and assertion.
    const counts=[12,4,1,1,1,1,12,128,1,277,63,2,2,180,220,256,320,28,16,1]
    const scenes=counts.map((n,i)=>[301+i,n])
    scenes.push([323,291],[324,3],[325,384],[326,46],[327,1],[328,74],[329,1],[330,2],[331,2],[332,1],[333,1],[334,1],[335,1],[336,1],[337,1],[338,1],[339,1],[340,1],[341,1],[342,1],[343,1],[344,1],[345,1],[346,1],[347,1],[348,1],[349,1],[350,1],[351,1],[352,1],[353,1],[354,1],[355,1],
      [356,1],[357,2],[358,1],[359,1],[360,1],[361,1],[362,1],[363,1],[364,1],[365,1],[366,9],[367,1],[368,1],[369,1],[370,1],[371,1],
      [382,1],[383,1],[384,1],[385,2],[386,2],[387,1],[388,1],[389,1],[390,1],[391,1],[392,1],[393,1],[394,1],[395,1],[396,1],[397,1],[398,1],[399,1])
    scenes.push([400,240],[401,240],[402,180],[403,360],[404,240],[405,120],[406,180],[407,240],[408,1],[409,1],
      ...Array.from({length:10},(_,i)=>[510+i,1]),
      [410,24],[411,24],[412,24],[413,24],[414,24],[415,1],[416,1],[417,1],[418,1],[419,1],[420,32],[421,1],[422,1],[423,1],[424,1],[508,1],[509,1],[425,1],[426,1],[427,1],[428,1],[429,1],
      [430,1],[431,40],[432,96],[433,64],[434,256],[435,96],[436,192],[437,40],[438,1],[439,1],
      [520,256],[521,96],[522,180],[523,600],[524,1200],[525,720],[526,300],[527,180],
      [528,600],[529,360],[530,300],
      [531,480],[532,480],[533,480],[534,480],[535,660],[536,660],[537,180],
      [440,64],[441,64],[442,64],[443,64],[444,64],[445,112],[446,112],[447,112],[448,112],[449,24],[450,64],[451,64],[452,64],[453,64],
      [454,64],[455,64],[456,64],[457,64],[458,1],[459,1],[460,1],[461,1],
      [462,1],[463,1],[464,1],[465,1],[466,1],[467,1],[468,1],[469,1],
      [470,1],[471,1],[472,1],[473,1],[474,1],[475,1],[476,1],[477,1],[478,1],
      [479,1],[480,1],[481,1],[482,1],[483,1],[484,1],[485,1],[486,1],[487,1],[488,1],[489,1],
      [490,1],[491,1],[492,1],[493,1],
      [494,720],[495,180],[496,720],[497,360],[498,180],[499,240])
    const failures=[]
    for(const [id,n] of scenes){
      try{
        const rows=run(file,n,id,['--validation','--frame-times'])
        if(id>=400&&id<408||id>=494&&id<500||id>=531&&id<=537){
          const playing=run(file,n,id+100,['--validation','--frame-times'])
          compare(basinReadings(rows),basinReadings(playing))
        }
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
            // Keep the source in the ordered pass even if the gas is uphill.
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
          if(id>=416&&id<=418){
            // Spill from a submerged stem through air or leaves. Side soil stays dry.
            assert.deepEqual([r[102],r[106],r[122],r[128]],[1,Number(id!==418),Number(id!==416),0])
          }
          if(id>=462&&id<=467){
            // Pair, packed center, direct cross-tile current, distant
            // current, blocked diagonal and finally an open diagonal.
            const expected=[[2,1,0],[9,3,128],[3,5,64],[4,1,0],[3,5,0],[4,5,64]]
            assert.deepEqual([r[102],r[153],r[155]],expected[id-462],'current neighborhood')
            assert.equal(r[43],1)
          }
          if(id===468||id===469){
            // An awake melt can displace gas below it, never gas above it.
            assert.deepEqual([r[104],r[108],r[153],r[155]],[1,1,244,8],'live lava contact')
          }
          if((id>=470&&id<=475)||(id>=481&&id<=483)){
            // Preserve the first inlet through ring reuse. Stop after the last reachable water cell.
            const length=id>=481?id-226:[511,512,513,1025,1536,1537][id-470]
            assert.deepEqual([r[102],r[103],r[128],r[129],r[130],r[190]],[length,2*length+1,Number(id!==475),1,0,0])
          }
          if(id>=476&&id<=478){
            // The 2,048-slot trial collided across 15 rows and 41 columns.
            // Restoring 4,096 slots separates both elbows, including the side branch.
            assert.deepEqual([r[102],r[128],r[129],r[130]],[[57,56,74][id-476],1,1,0])
            assert.deepEqual([r[190],r[153]],[0,0],'unexpected duplicate search')
          }
          if(id===479||id===480){
            // The 512-slot backup collided here. Both branch lengths fit the full key space.
            assert.deepEqual([r[102],r[128],r[129],r[130]],[id===479?91:90,1,1,0])
            assert.deepEqual([r[190],r[153]],[1,0],'unexpected second collision')
          }
          if(id>=484&&id<=486){
            // The branch reaches the backup slot two hops before, on the same hop
            // as, or two hops after the main pipe. The main pipe wins a tie.
            // A one-cell spur keeps both fronts together past the conduit check.
            assert.deepEqual([r[102],r[128],r[129],r[130]],[145+2*(id-484),1,1,0])
            assert.deepEqual([r[190],r[153]],[1,Number(id===484)],'backup lookup order')
          }
          if(id>=490&&id<=493){
            // A cooling melt sends a diagonal ray on tick zero. Block the first or
            // second crossing with two stones, then remove just one of the pair.
            const open=id&1
            assert.deepEqual([r[153],r[155],r[102],r[113],r[10]],[180,open?2:13,open,1-open,1])
          }
          if(id===458||id===459||(id>=487&&id<=489)){
            // At equal depth the first opening wins, even across a batch (487).
            // Lowering the west opening wins at the last visit (488, index 383).
            // One step farther away the lower outlet is beyond the search (489).
            assert.deepEqual([r[102],r[103],r[128],r[129],r[130]],[818,125,1,1,0])
          }
          if(id===460||id===461){
            // A single break in a winding conduit beyond 384 cells blocks the flow.
            assert.deepEqual([r[102],r[128],r[129],r[130]],id===460?[482,1,1,0]:[481,0,1,0])
          }
          if(id>=510&&id<=519){
            // A two-cell dip on either side of visits 64 and 128.
            // Stop at 160 or when blocked. A vacancy above a free
            // fall stays open (517,518); a rock lip allows flow (519).
            assert.deepEqual([r[102],r[103],r[128],r[129],r[130]],
              [4030-Number(id===518),216+Number(id>=518),Number(id!==517&&id!==518),1,0])
          }
          if(id===408||id===409){
            // Equally high banks and two low outlets favor the left walk.
            // A higher right bank and lower right outlet must win both comparisons.
            assert.deepEqual([r[102],r[103],r[128],r[129],r[130]],[id===408?1480:1458,209,1,1,0])
          }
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
    for(const [id,n] of [[35,16],[36,64],[39,32],[95,26],[90,80],[91,300],[92,720],[76,2100],[77,2100]]){
      run(file,n,id,['--validation','--frame-times'])
    }
    const initial=run(file,3,0,['--validation','--frame-times'])
    const classic=run(file,3,96,['--validation','--frame-times'])
    assert.notDeepEqual(initial[0].slice(5,8),classic[0].slice(5,8))
    run(file,12,98,['--validation','--frame-times'])
    run(file,10,99,['--validation','--frame-times'])
    // The dry-foot check runs after excavation. A bad site must not
    // be 'fixed' by skipping the town or one of its two families.
    const sites=[
      [6221105,16],[1337,15],[20261222,14],[-123456789,15],[0,15],[-1,15],
      [2147483647,16],[-2147483648,16],[1,14],[2,16],[3,15],[4,15],
      [5,16],[6,16],[7,16],[8,16],[10000,15],[244,16],[326782761,16],[-42191,13]
    ]
    for(const [planet,towns] of sites){
      const rift=run(file,planet===6221105?721:32,97,['--validation','--frame-times'],planet)
      assert.equal(rift[0][64],towns*2,'founding households, seed '+planet)
      if(planet===6221105)assert.deepEqual(rift[0].slice(4,8),initial[0].slice(4,8))
      console.log('rift',planet,'low/high/grade',...rift[0].slice(150,152),rift[0][154],
        'trees/magma/aquifers',...rift[0].slice(5,8),'water',rift[0][10])
      compare(rift,run(file,rift.length,97,['--compute-only','--frame-times'],planet))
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
