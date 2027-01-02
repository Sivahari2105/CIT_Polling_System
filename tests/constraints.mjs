import assert from 'node:assert/strict'
import {pool,query} from './database.mjs'

const {rows:[{id}]}=await query(`insert into polls(staff_id,class_id,title,options)
  select id,class_id,'Constraints','{Yes,No}' from staffs where email='staff1@example.invalid' returning id`)
async function answer(reg='DEMO0001',index=0) {
  const result=await query('select answer_poll($1,$2,$3,$4,$5) status',[id,reg,index,['Yes','No'][index],''])
  return result.rows[0].status
}
try {
  const statuses=await Promise.all(Array.from({length:50},(_,i)=>answer('DEMO0001',i%2)))
  assert.ok(statuses.every(s=>s===200))
  assert.equal((await query('select * from poll_responses where poll_id=$1',[id])).rowCount,1)
  assert.equal(await answer('DEMO0002'),403)
  await query("update polls set target_gender='boys' where id=$1",[id])
  assert.equal(await answer(),403)
  for(const field of ['deadline_at','auto_delete_at','scheduled_at_time']){
    const interval=field==='scheduled_at_time'?'1 minute':'-1 minute'
    await query(`update polls set target_gender='all', ${field}=now()+interval '${interval}' where id=$1`,[id])
    assert.equal(await answer(),403)
    await query(`update polls set ${field}=null where id=$1`,[id])
  }
  const privileges=await query(`select r, p.proname, has_function_privilege(r,p.oid,'execute') allowed
    from pg_proc p cross join unnest(array['anon','authenticated','service_role']) r
    where p.proname in ('answer_poll','edit_poll') and p.pronamespace='public'::regnamespace`)
  assert.equal(privileges.rowCount,6)
  for(const row of privileges.rows) assert.equal(row.allowed,row.r==='service_role')
  console.log('50 simultaneous answers, one row, wrong class/gender, all time gates, RPC grants passed')
} finally {
  await query('delete from polls where id=$1',[id])
  await pool.end()
}
