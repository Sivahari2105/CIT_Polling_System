import {readFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {pool} from './database.mjs'

const client=await pool.connect()
const sql=q=>client.query(q)
const totals=async()=> (await sql('select polls::int,answers::int from pollflow_totals')).rows[0]
try {
  // Test the optional migration inside a rollback so it cannot affect benchmarks.
  await sql('begin')
  const migration=readFileSync('supabase/usage.sql','utf8').replace(/^begin;|^commit;/gm,'')
  await sql(migration)
  await sql(migration)
  const before=await totals()
  const {rows}=await sql(`with g as (select gen_random_uuid() as key)
    insert into polls(class_id,staff_id,title,options,group_id)
      select c.id,s.id,'Counters','{Yes,No}',g.key from classes c cross join staffs s cross join g
      where c.department='DEMO' and c.section in ('A','B') and s.email='head@example.invalid'
      returning id,group_id,class_id`)
  assert.equal(rows.length,2)
  await sql('set local role service_role')
  for(const choice of ['Yes','No']){
    const res=await client.query(`select answer_poll(p.id,'DEMO0001',$1,$2,'') as status
      from polls p join classes c on p.class_id=c.id where p.group_id=$3 and c.section='A'`,
      [choice==='Yes'?0:1,choice,rows[0].group_id])
    assert.equal(res.rows[0].status,200)
  }
  await client.query('delete from polls where group_id=$1',[rows[0].group_id])
  assert.deepEqual(await totals(),{polls:before.polls+1,answers:before.answers+1})
  console.log('Usage: one group, one answer, revision excluded, totals retained after cascade')
} finally {
  await sql('rollback')
  client.release()
  await pool.end()
}
