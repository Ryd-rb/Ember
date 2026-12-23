// Build only in a fresh directory. Eligibility and simulation order are unchanged.
import assert from 'node:assert/strict'
import {readFileSync,writeFileSync,mkdirSync,readdirSync,lstatSync} from 'node:fs'
import {resolve,join} from 'node:path'
import {fileURLToPath} from 'node:url'

const [out,size,...extra]=process.argv.slice(2)
assert(out&&['64','128','256'].includes(size)&&!extra.length,
  'node bench/workgroup.mjs NEW_DIRECTORY 64|128|256')
const source=fileURLToPath(new URL('../',import.meta.url))
const dest=resolve(out)
mkdirSync(dest)
for(const name of readdirSync(source).filter(n=>n.endsWith('.trame'))){
  const filename=join(source,name)
  assert(lstatSync(filename).isFile())
  let contents=readFileSync(filename,'utf8')
  function substitute(before,after){
    assert.equal(contents.split(before).length,2,before)
    contents=contents.replace(before,after)
  }
  if(name==='formation.trame')substitute('put ctl DLanes 64','put ctl DLanes '+size)
  if(name==='play.trame')for(const entry of ['offerFlow','resolveFlow','commitFlow'])
    substitute('  '+entry+' 64 1 1','  '+entry+' '+size+' 1 1')
  writeFileSync(join(dest,name),contents,{flag:'wx'})
}
