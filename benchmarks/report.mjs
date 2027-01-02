import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
const read=name=>JSON.parse(readFileSync(new URL('./results/'+name+'.json',import.meta.url)))
console.log('| Scenario | Redis | Requests | Req/s | p50 ms | p95 ms | p99 ms | HTTP errors | Failed checks | Verified answers |')
console.log('| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |')
for(const scenario of ['dashboard','answers']){
  for(const mode of ['without','with']){
    const key=mode+'-'+scenario
    const m=read(key).metrics
    const db=read(key+'-db')
    const t=m.http_req_duration.values
    const r=m.http_reqs.values
    const failed=m.http_req_failed.values.rate*r.count
    console.log('| '+[scenario,mode==='with'?'on':'off',r.count,r.rate.toFixed(2),t.med.toFixed(2),t['p(95)'].toFixed(2),
      t['p(99)'].toFixed(2),Math.round(failed),m.checks.values.fails,db.answers].join(' | ')+' |')
    const expected=scenario==='answers'?1000:0
    assert.equal(db.expected,expected)
    assert.equal(db.answers,expected)
    assert.equal(db.students,expected)
    assert.equal(db.correct,expected)
    assert.equal(m.checks.values.passes,expected||4000)
    assert.equal(m.checks.values.fails,0)
    assert.equal(failed,0)
    assert.equal(r.count,expected||4000)
  }
}
