import {execFileSync} from 'node:child_process'
import {writeFileSync,readFileSync,mkdirSync} from 'node:fs'
import {resolve} from 'node:path'
import {cpus,totalmem,platform,release} from 'node:os'
import {randomUUID} from 'node:crypto'
import assert from 'node:assert/strict'
import {compose,dockerEnv,smoke} from '../tests/docker.mjs'
import {session,request,poll} from '../tests/local.mjs'
import {query,pool} from '../tests/database.mjs'

const docker=(...args)=>execFileSync('docker',args,{encoding:'utf8',maxBuffer:8000000,stdio:['ignore','pipe','inherit']}).trim()
const env=dockerEnv()
const work=resolve('benchmarks')
const results=work+'/results'
mkdirSync(results,{recursive:true})
const machine={
  cpu:cpus()[0].model,threads:cpus().length,memoryBytes:totalmem(),os:platform()+' '+release(),
  docker:docker('info','--format','{{.ServerVersion}} {{.NCPU}} CPUs {{.MemTotal}} bytes'),
  k6:docker('run','--rm','grafana/k6@sha256:3d8e5c7f1d53ec59408c2ffbd9943602a0985ffcbd4a2430ec00f3ffca89796e','version'),
  image:docker('image','inspect','pollflow-app','--format','{{.Id}}'),
  commit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),
}
writeFileSync(results+'/machine.json',JSON.stringify(machine,null,2)+'\n')
async function run(mode,scenario) {
  const title='k6 '+randomUUID()
  const name=mode+'-'+scenario
  const target=compose('ps','-q','app')
  assert.match(target,/^[0-9a-f]{12,64}$/)
  const head=await session(env.NEXTAUTH_SECRET,'hod','head')
  const {classes}=await request(3200,head,'staff')
  // Publish via the staff endpoint so previously warmed class entries become inaccessible.
  await request(3200,head,'polls','POST',poll(classes.map(c=>c.id),title))
  const {rows}=await query('select id,group_id from polls where title=$1',[title])
  const key=rows[0].group_id
  try {
    assert.equal(rows.length,15)
    const {rows:students}=await query(`select p.id,split_part(s.email,'@',1) as name
      from polls p join classes c on c.id=p.class_id
      join students s using(department,section,year)
      where p.group_id=$1 order by s.reg_no`,[key])
    assert.equal(students.length,1000)
    const sessions=await Promise.all(students.map(async s=>({id:s.id,cookie:await session(env.NEXTAUTH_SECRET,'student',s.name)})))
    // Stream only synthetic sessions to stdin. No host mount, command-line secret or fixture file.
    const input=readFileSync(work+'/load.js','utf8').replace('__FIXTURES__',JSON.stringify(sessions))
    const started=new Date().toISOString()
    console.log('Running',name,started)
    const raw=execFileSync('docker',['run','--rm','-i','--network','container:'+target,
      '-e','SCENARIO='+scenario,'grafana/k6@sha256:3d8e5c7f1d53ec59408c2ffbd9943602a0985ffcbd4a2430ec00f3ffca89796e','run','--quiet','--no-color','--no-usage-report','-'],
      {input,encoding:'utf8',maxBuffer:8_000_000,stdio:['pipe','pipe','inherit']}).trim()
    const data=JSON.parse(raw)
    writeFileSync(results+'/'+name+'.json',raw+'\n')
    const {rows:[counts]}=await query(`select count(*)::int answers,count(distinct student_reg_no)::int students,
        count(*) filter(where response='Yes' and option_index=0)::int correct
        from poll_responses r join polls p on r.poll_id=p.id where group_id=$1`,[key])
    const expected=scenario==='dashboard'?0:1000
    const proof={started,mode,scenario,expected,...counts}
    writeFileSync(results+'/'+name+'-db.json',JSON.stringify(proof,null,2)+'\n')
    console.log(name,proof,data.metrics.http_reqs.values,data.metrics.http_req_duration.values,data.metrics.checks.values)
    return Object.values(counts).every(n=>n===expected) && data.metrics.checks.values.fails===0 &&
      data.metrics.http_reqs.values.count===(expected||4000)
  } finally {
    await request(3200,head,'polls/'+rows[0].id,'DELETE')
  }
}
try {
  for(const mode of ['without','with']){
    if(process.argv[2] && process.argv[2]!==mode) continue
    process.env.POLL_REDIS=mode==='with'?'redis://redis:6379':''
    compose('up','-d','--no-build','--force-recreate','--wait','app')
    await smoke()
    assert.equal(compose('exec','-T','app','node','-p','Boolean(process.env.REDIS_URL)'),String(mode==='with'))
    for(const scenario of ['dashboard','answers']){
      if(process.argv[3] && process.argv[3]!==scenario) continue
      if (!await run(mode,scenario)) process.exitCode=1
    }
  }
} finally {await pool.end()}
