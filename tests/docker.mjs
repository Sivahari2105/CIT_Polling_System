import {readFileSync} from 'node:fs'
import {parseEnv} from 'node:util'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {localEnv,session,request} from './local.mjs'

export const compose=(...args)=>execFileSync('docker',['compose',...args],{encoding:'utf8'}).trim()
export function dockerEnv() {
  const env=parseEnv(readFileSync('.env.docker.local','utf8'))
  const local=localEnv()
  assert.ok(env.SUPABASE_SERVICE_ROLE_KEY===local.SUPABASE_SERVICE_ROLE_KEY,'Regenerate local settings')
  assert.equal(env.SUPABASE_URL,local.SUPABASE_URL)
  assert.ok(env.NEXTAUTH_SECRET)
  return env
}
export async function smoke(){
  const {NEXTAUTH_SECRET:secret}=dockerEnv()
  assert.equal(compose('exec','-T','app','id','-un'),'node')
  for(const [role,user,route] of [['student','student1','student'],['faculty','staff1','staff'],['hod','head','staff']]){
    const data=await request(3200,await session(secret,role,user),route)
    if(role==='student') assert.equal(data.student.reg_no,'DEMO0001')
    else assert.equal(data.classes.length,role==='hod'?15:1)
  }
  console.log('Non-root app and all three fixture roles passed')
}
if(process.argv[2]==='smoke') await smoke()
