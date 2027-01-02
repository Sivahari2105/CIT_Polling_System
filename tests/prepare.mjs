import {readFileSync,writeFileSync} from 'node:fs'
import assert from 'node:assert/strict'
import {pool,query,setup} from './database.mjs'
import {localEnv} from './local.mjs'

const env=localEnv()
try {
  await setup()
  await query(readFileSync('supabase/sample.sql','utf8'))
  const result=await query(`select
    (select count(*)::int from classes where department='DEMO') as sections,
    (select count(*)::int from students where department='DEMO') as students,
    (select count(*)::int from staffs where department='DEMO') as staff`)
  assert.deepEqual(result.rows[0],{sections:15,students:1000,staff:25})
  console.log(result.rows[0])
  writeFileSync('.env.docker.local',Object.entries(env).map(([k,v])=>k+'='+v).join('\n')+'\n',{mode:0o600})
} finally {await pool.end()}
