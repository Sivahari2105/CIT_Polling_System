// Optional source-level check for a full checkout containing the original revision.
// Bypass only Next's server-only marker and HTTP layer. All reads and writes go
// through the old Supabase client and the local PostgREST endpoint.
import {execFileSync} from 'node:child_process'
import {createRequire} from 'node:module'
import ts from 'typescript'
import assert from 'node:assert/strict'
import {query,pool} from './database.mjs'
import {poll,localEnv} from './local.mjs'

const settings=localEnv()
Object.assign(process.env,settings)
const originalFetch=global.fetch
let waiting
let mutations=0
global.fetch=async (input,init)=>{
  assert.equal(new URL(input).origin,settings.SUPABASE_URL)
  if(['PATCH','POST'].includes(init.method)){
    // Hold the first request at the wire until both old methods have finished their checks.
    mutations++
    if(waiting){ waiting(); waiting=undefined }
    else await new Promise(resolve=>{waiting=resolve})
  }
  return originalFetch(input,init)
}
const require=createRequire(import.meta.url)
const modules=new Map()
function load(name){
  if(name==='server-only') return {}
  if(name==='./http') return {HttpError:Error}
  if(!name.startsWith('.')&&!name.startsWith('@/')) return require(name)
  const path=name.replace(/^\.\//,'lib/server/').replace(/^@\//,'')+'.ts'
  if(!modules.has(path)){
    const source=execFileSync('git',['show','69818c3:'+path],{encoding:'utf8'})
    const js=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText
    const exports={}
    new Function('require','exports',js)(load,exports)
    modules.set(path,exports)
  }
  return modules.get(path)
}
const {respond,updatePoll}=load('./polls')
const {rows:[staff]}=await query("select id,class_id from staffs where email='staff1@example.invalid'")
const {rows:[student]}=await query("select reg_no,department,section,year,gender from students where email='student1@example.invalid'")
const {rows:[{id}]}=await query("insert into polls(class_id,staff_id,title,options) values($1,$2,'Baseline','{Yes,No}') returning id",[staff.class_id,staff.id])
try {
  let wrong=0
  for(let i=0;i<100;i++){
    await query('delete from poll_responses where poll_id=$1',[id])
    await query("update polls set options='{Yes,No}' where id=$1",[id])
    await Promise.all([
      respond({student},id,{optionIndex:0}),
      updatePoll({staffId:staff.id},id,{...poll([staff.class_id]),options:['Maybe','No']}),
    ])
    const {rows:[row]}=await query('select options[option_index+1] as label,response from polls join poll_responses on polls.id=poll_id where polls.id=$1',[id])
    if(row.response!==row.label) wrong++
  }
  assert.equal(mutations,200)
  console.log({revision:'69818c3',iterations:100,wrong})
  assert.equal(wrong,0)
} finally {
  await query('delete from polls where id=$1',[id])
  await pool.end()
}
