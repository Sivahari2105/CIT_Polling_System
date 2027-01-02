import pg from 'pg'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'

// No .env, DATABASE_URL, remote Supabase credentials or configurable host.
export const pool = new pg.Pool({
  host: '127.0.0.1', port: 54322, database: 'postgres', user: 'postgres',
  password: 'postgres', ssl: false, connectionTimeoutMillis: 5000
})
export const query = (sql, args) => pool.query(sql, args)
export async function setup() {
  const sql = readFileSync('supabase/setup.sql','utf8')
  await query(sql)
  await query("notify pgrst, 'reload schema'")
}
export async function race(legacy = false) {
  const {rows:[{id:section}]} = await query("insert into classes(department,section,year) values('RACE','R',1) returning id")
  try {
    const {rows:[{id:staff}]} = await query("insert into staffs(name,designation,class_id) values('Fixture','CA',$1) returning id",[section])
    await query("insert into students(reg_no,name,email,department,section,year,gender) values('RACE','Test','race@example.invalid','RACE','R',1,'F')")
    const {rows:[{id}]} = await query("insert into polls(class_id,staff_id,title,options) values($1,$2,'Race','{Yes,No}') returning id",[section,staff])
    const answer = () => query("select answer_poll($1,'RACE',0,'Yes','') as status",[id])
    const edit = () => query("select edit_poll($1,$2,$3) as status",[id,staff,{options:['Maybe','No'],title:'Race',poll_category:'General Poll',auto_delete_days:2,target_gender:'all'}])
    let wrong = 0
    for (let i=0; i<100; i++) {
      await query('delete from poll_responses where poll_id=$1',[id])
      await query("update polls set options='{Yes,No}' where id=$1",[id])
      if (legacy) {
        // 69818c3 respond/updatePoll: barrier after BOTH independent reads, before either write.
        const [poll,answered] = await Promise.all([
          query('select options from polls where id=$1',[id]),
          query('select id from poll_responses where poll_id=$1 limit 1',[id])
        ])
        assert.equal(answered.rowCount,0)
        await Promise.all([
          query("insert into poll_responses(poll_id,student_reg_no,option_index,response) values($1,'RACE',0,$2) on conflict(poll_id,student_reg_no) do update set response=excluded.response,option_index=0",[id,poll.rows[0].options[0]]),
          query("update polls set options='{Maybe,No}' where id=$1",[id])
        ])
      } else {
        const pair=await Promise.all(i%2 ? [answer(),edit()] : [edit(),answer()])
        assert.deepEqual(pair.map(r=>r.rows[0].status).sort(),[200,409])
      }
      const result=await query('select options[option_index+1] as label,response from polls join poll_responses on poll_id=polls.id where polls.id=$1',[id])
      if (result.rows.some(r=>r.label!=='Yes'||r.response!=='Yes')) wrong++
    }
    console.log({legacy, iterations:100, wrong})
    assert.equal(wrong,0)
  } finally {
    await query("delete from staffs where class_id=$1",[section])
    await query("delete from students where reg_no='RACE'")
    await query("delete from classes where id=$1",[section])
  }
}
if (process.argv[2]==='race' || process.argv[2]==='legacy') {
  try { await setup(); await race(process.argv[2]==='legacy') } finally { await pool.end() }
}
