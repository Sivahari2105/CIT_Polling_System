import {execFileSync, spawn} from 'node:child_process'
import {randomBytes} from 'node:crypto'
import {encode} from 'next-auth/jwt'
import {setTimeout as wait} from 'node:timers/promises'
import assert from 'node:assert/strict'

export function localEnv() {
  const cli=JSON.parse(execFileSync(process.execPath,['node_modules/supabase/dist/supabase.js','status','-o','json'],{encoding:'utf8',stdio:['ignore','pipe','ignore']}))
  assert.equal(cli.API_URL,'http://127.0.0.1:54321')
  assert.ok(cli.SERVICE_ROLE_KEY)
  return {
    NEXTAUTH_SECRET: randomBytes(32).toString('hex'),
    SUPABASE_URL: cli.API_URL, NEXT_PUBLIC_SUPABASE_URL: cli.API_URL,
    SUPABASE_SERVICE_ROLE_KEY: cli.SERVICE_ROLE_KEY,
    GOOGLE_CLIENT_ID:'local-placeholder', GOOGLE_CLIENT_SECRET:'local-placeholder',
    CRON_SECRET:randomBytes(24).toString('hex'), REDIS_URL:'',
  }
}

// External fixture issuer. No login endpoint, test provider or switch in the app.
export async function session(secret,role,name) {
  const value=await encode({secret,token:{role,email:name+'@example.invalid',name},maxAge:3600})
  return 'next-auth.session-token='+value
}
export const base = port => 'http://127.0.0.1:'+port
export async function withApps(ports,env,run) {
  const apps=[]
  try {
    for(const port of ports){
      const app=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p',String(port)],{
        stdio:'inherit',env:{...process.env,...env,NEXTAUTH_URL:base(port)}
      })
      apps.push(app)
      for(let i=0;i<60;i++){
        await wait(200)
        if(app.exitCode!==null) throw Error('Local app failed to start')
        if((await fetch(base(port)+'/login').catch(()=>null))?.ok) break
        if(i===59) throw Error('Local app timed out')
      }
    }
    await run()
  } finally {for(const app of apps) app.kill()}
}

export async function request(port,cookie,path,method='GET',body,status=200) {
  const res=await fetch(base(port)+'/api/'+path,{
    method,headers:{cookie,'Content-Type':'application/json'},body:JSON.stringify(body),redirect:'manual'
  })
  assert.equal(res.status,status,method+' '+path+' expected '+status+' received '+res.status)
  if (status===429) assert.ok(Number(res.headers.get('retry-after'))>0)
  return res.status===302 ? res.headers.get("location") : res.json()
}
export const poll = (classIds,title='Local exercise')=>({
  title,classIds,options:['Yes','No'],category:'General Poll',autoDeleteDays:2
})
