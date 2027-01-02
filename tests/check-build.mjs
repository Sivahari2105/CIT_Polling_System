import { spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { setTimeout as wait } from 'node:timers/promises'

const app = spawn(process.execPath, ['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','3100'], {
  stdio:'inherit', env: {...process.env, NEXTAUTH_URL:'http://127.0.0.1:3100',
    NEXTAUTH_SECRET:randomBytes(32).toString('hex'),
    SUPABASE_URL:'http://127.0.0.1:54321', NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:54321', SUPABASE_SERVICE_ROLE_KEY:'unused',
    GOOGLE_CLIENT_ID:'unused', GOOGLE_CLIENT_SECRET:'unused'}
})
try {
  for(let i=0; i<60; i++){
    if(app.exitCode!==null) throw Error('App failed to start')
    await wait(250)
    if(await fetch('http://127.0.0.1:3100/login').catch(()=>null)) break
  }
  await import('./security.mjs')
} finally {app.kill()}
