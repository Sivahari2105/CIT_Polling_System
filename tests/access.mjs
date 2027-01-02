import assert from 'node:assert/strict'
import {dockerEnv} from './docker.mjs'
import {session,request,poll} from './local.mjs'
import {query,pool} from './database.mjs'

const {NEXTAUTH_SECRET:secret}=dockerEnv()
const accounts=['',await session(secret,'student','student1'),await session(secret,'faculty','staff1'),await session(secret,'hod','head')]
const [,student,faculty,head]=accounts
const run=(actor,...args)=>request(3200,actor,...args)
const answer={optionText:'Yes',optionIndex:0}
const title='Access '+Date.now()
const classes=(await run(head,'staff')).classes
const a=classes.find(c=>c.section==='A').id
const b=classes.find(c=>c.section==='B').id
const input=poll([a],title)
const staffOnly=[401,403,200,200]
let checks=0
async function matrix(path,method,body,expected) {
  for(const [i,cookie] of accounts.entries()){
    const data=await run(cookie,path,method,body,expected[i])
    if(path==='auth/signin/google') assert.match(data,/csrf=true/i)
    if(path==='auth/session') assert.equal(data.user?.role,[undefined,'student','faculty','hod'][i])
    checks++
  }
}
try {
  await matrix('auth/session','GET',undefined,[200,200,200,200])
  await matrix('auth/providers','GET',undefined,[200,200,200,200])
  await matrix('auth/csrf','GET',undefined,[200,200,200,200])
  await matrix('auth/signin/google','POST',{},[302,302,302,302])
  await matrix('student','GET',undefined,[401,200,403,403])
  for(const path of ['staff','polls','leetcode'])await matrix(path,'GET',undefined,staffOnly)
  await matrix('leetcode','POST',{},staffOnly)
  await matrix('leetcode/work','POST',{},staffOnly)
  await matrix('cron/leetcode','GET',undefined,[401,401,401,401])
  await matrix('polls','POST',input,staffOnly)
  const created=(await run(head,'polls')).polls.filter(p=>p.title===title)
  const mine=created.find(p=>p.is_owner).id
  const theirs=created.find(p=>!p.is_owner).id
  await matrix('polls/'+mine+'/results','GET',undefined,staffOnly)
  await matrix('polls/'+mine,'PATCH',input,[401,403,403,200])
  await matrix('polls/'+mine+'/response','PUT',answer,[401,200,403,403])
  await run(head,'polls/'+theirs,'PATCH',input,403)
  await run(head,'polls/'+theirs,'DELETE',undefined,403)
  await run(faculty,'polls/'+theirs,'PATCH',{...input,options:['New','No']})
  const stale=await run(student,'polls/'+theirs+'/response','PUT',answer,409)
  assert.equal(stale.error,'This poll has changed. Please check the options again')
  await run(faculty,'polls','POST',poll([b],title),403)
  await run(head,'polls','POST',poll([b],title))
  const outside=(await run(head,'polls')).polls.find(p=>p.title===title&&p.classes[0].id===b).id
  await run(student,'polls/'+outside+'/response','PUT',answer,403)
  await run(faculty,'polls/'+outside+'/results','GET',undefined,404)
  await run(faculty,'leetcode?classId='+b,'GET',undefined,403)
  await matrix('polls/'+mine,'DELETE',undefined,[401,403,403,200])
  await run(faculty,'polls/'+theirs,'DELETE')
  await run(head,'polls/'+outside,'DELETE')
  console.log(checks,'role/route assertions plus non-owner, stale selection and class boundaries passed')
} finally {
  await query("delete from polls where title=$1 and class_id in ($2,$3)",[title,a,b])
  await pool.end()
}
