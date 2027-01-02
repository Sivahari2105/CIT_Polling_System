import assert from 'node:assert/strict'
import { report } from '../lib/monitor.ts'

const output=[]
const {error,warn}=console
try{
  console.error=console.warn=line=>output.push(JSON.parse(line))
  const personal='Demo Name DEMO0001 demo@example.invalid'
  for(const name of ['auth','registration','api','leetcode','redis','render',personal]){
    report(name,new Error(personal))
  }
}finally{console.error=error; console.warn=warn}
assert.deepEqual(output.map(o=>o.event),['auth','registration','api','leetcode','redis','render','unknown'])
for(const row of output){
  assert.deepEqual(Object.keys(row),['service','event','time'])
  assert.equal(row.service,'pollflow')
  assert.ok(Number.isFinite(Date.parse(row.time)))
}
assert.doesNotMatch(JSON.stringify(output),/Demo Name|DEMO0001|@example/i)
console.log('Monitoring event allowlist and synthetic personal data exclusion passed')
