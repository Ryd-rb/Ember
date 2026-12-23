// Produce isolated, diagnostic-only Trame variants. The same arbitration,
// motion and commit functions run for every shape. Do not edit the source tree.
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs'
import {join,resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'
const [path,kind,...rest]=process.argv.slice(2)
assert(path && ['flat64','flat128','flat256','dense16','dense32','halfword','full'].includes(kind) && !rest.length,
       'node bench/variant.mjs NEW_DIRECTORY flat64|flat128|flat256|dense16|dense32|halfword|full')
const dest=resolve(path),src=fileURLToPath(new URL('../',import.meta.url))
const app={}
for(const file of ['device','sieve','planet','orbit','matter','transactions','drift','viewer','record','loadWorld','boundaries'])
  app[file]=readFileSync(join(src,file+'.trame'),'utf8').replaceAll('\r','')
function edit(name,a,b,n=1){
  assert.equal(app[name].split(a).length,n+1,name+' '+a)
  app[name]=app[name].replaceAll(a,b)
}
if(kind.startsWith('flat')){
  const lanes=Number(kind.slice(4))
  edit('loadWorld','put ctl DLanes 64','put ctl DLanes '+lanes)
  for(const entry of ['offer','resolve','commit'])
    edit('device',entry+' 64 1 1',entry+' '+lanes+' 1 1')
}
if(kind==='halfword'){
  // Keep the 8x8 logical order, expand only the backing store. Reconstruct
  // canonical words only during the separate conservation check.
  edit('device','cells 19922960','cells 33554432')
  edit('device','change 16777216','change 33554432')
  edit('viewer','cells 19922960','cells 33554432')
  const graphics=app.viewer.slice(app.viewer.indexOf('    let t or'),app.viewer.indexOf('    let cold'))
  edit('viewer',graphics,'    let t or >>> x 3 << >>> y 3 10\n    let a or << t 5 or << and y 7 2 and >>> x 1 3\n    let k and >>> get cells a << and x 1 4 15\n')
  edit('planet','return or << block p 4 or and >>> p 12 14 and >>> p 2 1','return or << block p 5 or and >>> p 11 28 and >>> p 1 3')
  edit('planet','return << and p 3 3','return << and p 1 4')
  edit('loadWorld','  fn configure v ::',`  fn unpackAddress i at ::
    let t >>> at 4
    return or or << and t 1023 3 << >>> t 10 16 or << and at 1 2 << and at 14 12
  fn unpackWord v g:m at word ::
    let p unpackAddress at
    let a :2 address p
    put g a or and word 255 << and >>> word 8 255 16
    put g ++ a 1 or and >>> word 16 255 << >>> word 24 16; ret
  fn packWord i g:r at ::
    let p unpackAddress at
    let a :2 address p; let b ++ a 1
    return or or and g.a 255 << >>> g.a 16 8 or << and g.b 255 16 << >>> g.b 16 24
  fn configure v ::`)
  edit('loadWorld','put cells ++ a','unpackWord cells ++ a',6)
  edit('record','let word cells.i','let word :3 packWord cells i')
}
if(kind==='full'){
  // Full capacity without command splitting, on devices with enough
  // storage and workgroups. Padded lanes still count zero useful work.
  edit('sieve','Cap 81920','Cap 1048576')
  edit('device','5242880','67108864',2)
  edit('device','jobs 81920','jobs 1048576')
  edit('device','checkOrder 320','checkOrder 4096')
}
if(kind.startsWith('dense')){
  // Traverse every region, check the selected rank before any physical work.
  // Never service an inactive tile or change the order used to choose work.
  const large=kind==='dense32',groups=large?65536:262144,passes=large?4:1
  edit('device','words work 1048576','words denseRanks 1048576; words work 1048576')
  edit('device','  emitTiles 256 1 1 0 32 :2 masks ranks :3 ctl queue work',
       '  wipe 256 1 1 0 1 :0 :1 denseRanks\n  emitTiles 256 1 1 0 32 :2 masks ranks :4 ctl queue work denseRanks')
  edit('device','  run emitTiles','  run wipe 4096 1 1\n  run emitTiles')
  edit('sieve','  fn emitTiles v ::','  fn wipe v ::\n    put denseRanks gid 0 0; ret\n  fn emitTiles v ::')
  edit('sieve','put work rank id','put work rank id; put denseRanks id ++ rank 1')
  edit('sieve','launch jobs select fair 0 count 1 1','launch jobs select or fair eq count 0 0 '+groups+' 1 1')
  edit('device','jobs 81920','jobs '+groups)
  for(const entry of ['offer','resolve','commit']){
    const row=app.device.split('\n').find(s=>s.startsWith('  '+entry+' '))
    const [bits,reads,writes]=row.split(' :')
    const r=reads.slice(2).split(' '),w=writes.slice(2).split(' ')
    const params=[...r.map(k=>k+':r'),...w.map(k=>k+':m')].join(' ')
    const args=r.concat(w).join(' ')
    edit('device',row,bits.replace('64 1 1','16 16 1').replace(' 0 128',' 0 640').replace(' 0 32',' 0 160')+' :'+(r.length+1)+' denseRanks '+r.join(' ')+' :'+writes)
    const source=app.transactions.slice(app.transactions.indexOf('  fn '+entry+' v ::'))
    const text=source.slice(0,source.indexOf('\n  fn ',4))
    const part=text.replace('fn '+entry+' v ::\n    let i gid 0','fn '+entry+'Cell v '+params+' i ::')
    const base=large?'or << and region 255 2 << >>> region 8 12':'or << and region 511 1 << >>> region 9 11'
    edit('transactions',text,part+`
  fn ${entry} v ::
    let region group 0; let x local 0; let y local 1
    let base ${base}
    let subTile or >>> x 3 << >>> y 3 10
    let offset or and x 7 << and y 7 3
    for part 0 ${passes} ::
      let tileID or base or subTile or << and part 1 1 << and part 2 10
      let rank denseRanks.tileID
      if ne rank 0 ::
        ${entry}Cell ${args} or << -- rank 1 6 offset
    ret`)
  }
}
mkdirSync(dest)
for(const [file,out] of Object.entries(app))writeFileSync(join(dest,file+'.trame'),out,{flag:'wx'})
console.log(kind,dest)
