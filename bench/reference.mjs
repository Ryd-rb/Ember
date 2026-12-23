// Materialize an isolated CPU comparator from the original tree. No source
// in the live checkout is overwritten and no project expectation is changed.
import {execFileSync} from 'node:child_process'
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import assert from 'node:assert/strict'

const base = '4add8a3cecd0c629e8f70b22865b773b0d3f3c21'
const here = fileURLToPath(new URL('../', import.meta.url))
const git = (...args) => execFileSync('git', args, {cwd:here, encoding:'utf8', windowsHide:true})
const [path, mode] = process.argv.slice(2)
assert(path && ['service','transfers'].includes(mode), 'reference.mjs NEW_DIRECTORY service|transfers')
const dir = resolve(path)
mkdirSync(dir)
function change(text, before, after) {
  assert.equal(text.split(before).length, 2, before)
  return text.replace(before, after)
}
for (const file of git('ls-tree','--name-only',base).trim().split('\n')) {
  if (!file.endsWith('.trame') || file === 'README.trame') continue
  let src = git('show',base+':'+file)
  if (file === 'main.trame') {
    src = change(src,'kernels :31','kernels :32')
    src = change(src,'powers hands','powers load hands')
    src = change(src,'words queue 4918320','words queue 4918322')
  }
  if (file === 'hands.trame') {
    src = change(src,'    put s Radius 6; put s Hint', '    if :5 stress s g q input ::\n      ret\n    put s Radius 6; put s Hint')
  }
  if (file === 'matter.trame') {
    src = change(src, 'otherwise ge active 8192', 'otherwise ge active q.4918320')
    if (mode === 'transfers')
      src = change(src, '    let cover and eq kind v Water permeable w', '    put q 4918321 ++ q.4918321 1\n    let cover and eq kind v Water permeable w')
  }
  if (file === 'checks.trame') {
    src = change(src,'    let i input.14; let mode input.15', '    let i input.14; let mode div input.15 1000000')
    if (mode === 'transfers')
      src = change(src,'    return s.Active\n  fn at ', '    let count q.4918321; put q 4918321 0; return count\n  fn at ')
  }
  writeFileSync(join(dir,file), src, {flag:'wx'})
}
writeFileSync(join(dir,'load.trame'), readFileSync(join(here,'bench','load.trame')), {flag:'wx'})
