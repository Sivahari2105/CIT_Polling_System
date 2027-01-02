import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {pool,query,setup} from './database.mjs'
import {localEnv,withApps,session,request,poll} from './local.mjs'

const env={...localEnv(),REDIS_URL:'redis://127.0.0.1:16379'}
const first=await session(env.NEXTAUTH_SECRET,'student','redis1')
const second=await session(env.NEXTAUTH_SECRET,'student','redis2')
const staff=await session(env.NEXTAUTH_SECRET,'faculty','redisstaff')
const docker=(...args)=>execFileSync('docker',args,{encoding:'utf8'}).trim()
const name='pollflow-test-redis'
await setup()
const {rows:[{id}]}=await query("insert into classes(department,section,year) values('Redis','T',1) returning id")
try {
  await query("insert into staffs(name,email,designation,class_id) values('Fixture','redisstaff@example.invalid','CA',$1)",[id])
  await query("insert into students(reg_no,name,email,department,section,year) select 'redis'||n,'Fixture','redis'||n||'@example.invalid','Redis','T',1 from generate_series(1,2)n")
  await withApps([3100,3101],env,async()=>{
    const dashboards=()=>Promise.all([3100,3101].map(port=>request(port,first,'student')))
    for(const data of await dashboards()) assert.equal(data.polls.length,0)
    assert.equal(docker('exec',name,'redis-cli','get','pollflow:class:'+id+':initial'),'[]')
    await request(3100,staff,'polls','POST',poll([id]))
    const [a,b]=await dashboards()
    const pollId=a.polls[0].id
    assert.equal(b.polls[0].id,pollId)
    await request(3101,staff,'polls/'+pollId,'PATCH',poll([id],'Updated'))
    for(const data of await dashboards()) assert.equal(data.polls[0].title,'Updated')
    const path='polls/'+pollId+'/response'
    const answer={optionText:'Yes',optionIndex:0}
    for(let i=0;i<30;i++) await request(3100+i%2,first,path,'PUT',answer)
    await request(3101,first,path,'PUT',answer,429)
    await request(3101,second,path,'PUT',answer)
    await request(3100,staff,'polls/'+pollId,'DELETE')
    for(const data of await dashboards()) assert.equal(data.polls.length,0)
    await request(3100,staff,'polls','POST',poll([id]))
    const fresh=(await dashboards())[0].polls[0].id
    docker('stop',name)
    await request(3101,first,'polls/'+fresh+'/response','PUT',answer)
    assert.equal((await dashboards())[0].responses[0].response,'Yes')
    console.log('Two-process invalidation, per-account 429, same-IP isolation and stopped Redis passed')
  })
} finally {
  await query('delete from staffs where class_id=$1',[id])
  await query("delete from students where department='Redis'")
  await query('delete from classes where id=$1',[id])
  await pool.end()
}
