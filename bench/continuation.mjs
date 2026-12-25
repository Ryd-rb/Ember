// Compare simulation state and continuation across dispatch shapes.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {readFileSync} from 'node:fs'
import {run,compare} from './world.mjs'

const paths=process.argv.slice(2)
assert(paths.length>=2,'node bench/continuation.mjs BASE.exe VARIANT.exe ...')
const digest=file=>createHash('sha256').update(readFileSync(file)).digest('hex')
const initial=paths.map(digest)
assert.equal(new Set(initial).size,initial.length)
for(const [i,p] of paths.entries())console.log(p,initial[i])
for(const [seed,mode,frames] of [
  [6221105,65,112],[20261222,65,96],[-123456789,65,96],
  [6221105,80,64],[6221105,83,64],[6221105,84,64],[6221105,71,100],[6221105,78,200],[6221105,79,200],
  [6221105,83008191,17],[6221105,84008191,17],
  [6221105,32,721],[6221105,97,721],[-123456789,97,96],[6221105,98,12],[6221105,99,10],
  [6221105,101,192],[6221105,203,256],[6221105,68,30],[6221105,67,4],
  [6221105,39,26],[6221105,90,80],[6221105,91,300],
  [6221105,92,128],[6221105,100,160],[6221105,1,256],
  [6221105,36,128],[6221105,3,128],[6221105,72,192],[6221105,73,192],
  [6221105,93,240],[6221105,94,720],[-123456789,93,400],
  ...[85,86,87,88,89].map(id=>[6221105,id,320])
]){
  const reference=run(paths[0],frames,mode,['--frame-times'],seed)
  for(const p of paths.slice(1)){
    compare(reference,run(p,frames,mode,['--frame-times','--compute-only'],seed))
  }
}
assert.deepEqual(paths.map(digest),initial)
console.log('All retired records matched at each step')
