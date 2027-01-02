import http from 'k6/http'
import { check, sleep } from 'k6'
import { SharedArray } from 'k6/data'
import exec from 'k6/execution'

// The runner joins the app's own network namespace. No external host option.
const origin = 'http://127.0.0.1:3000/api/'
const students = new SharedArray('fixtures', () => JSON.parse('__FIXTURES__'))
const dashboard = __ENV.SCENARIO === 'dashboard'
export const options = {
  scenarios: { students: { executor:'per-vu-iterations', vus:1000, iterations:1, maxDuration:'95s' } },
  summaryTrendStats:['avg','min','med','p(95)','p(99)','max'],
  maxRedirects:0,
}
export default function () {
  const student = students[__VU-1]
  const headers = { Cookie: student.cookie, 'Content-Type':'application/json' }
  // Spread first dashboard reads over one refresh interval and submissions over 55 seconds.
  const start = exec.scenario.startTime + (__VU-1)*(dashboard ? 15 : 55)
  for(let i=0;i<(dashboard?4:1);i++){
    sleep(Math.max(0,(start+15000*i-Date.now())/1000))
    const res = dashboard
      ? http.get(origin+'student',{headers})
      : http.put(origin+'polls/'+student.id+'/response',JSON.stringify({optionIndex:0,optionText:'Yes'}),{
          headers,tags:{name:'PUT poll response'}
        })
    check(res,{
      'correct result':r=>r.status===200 && (dashboard
        ? r.json().polls.some(p=>p.id===student.id)
        : r.json().ok===true && Date.now()-exec.scenario.startTime<=60000)
    })
  }
}

export function handleSummary(data) {
  return {stdout:JSON.stringify(data,null,2)}
}
