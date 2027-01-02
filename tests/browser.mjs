import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {dockerEnv} from './docker.mjs'
import {base,session} from './local.mjs'
import {query,pool} from './database.mjs'

const {NEXTAUTH_SECRET:secret}=dockerEnv()
const browser=await chromium.launch()
const url=base(3200)
const errors=[]
const review=process.argv.includes('--review')
const title=review?'Will you attend the coding workshop on Friday?':'Browser '+Date.now()
async function capture(page,name) {
  if(!review) return
  await page.evaluate(()=>document.fonts.ready)
  await page.waitForTimeout(700)
  await page.screenshot({path:'docs/review/'+name+'.png',animations:'disabled'})
}
async function login(role,user) {
  const page=await browser.newPage({viewport:{width:1280,height:1024}})
  page.setDefaultTimeout(12000)
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error'&&m.text().includes('Content Security Policy'))errors.push(m.text())})
  const [name,value]=(await session(secret,role,user)).split('=')
  await page.context().addCookies([{name,value,url,httpOnly:true}])
  await page.goto(url+'/login')
  await page.waitForURL(url+'/'+role+'/dashboard')
  return page
}
const button=(page,name)=>page.getByRole('button',{name,exact:typeof name==='string'})
try {
  const anon=await browser.newPage()
  await anon.goto(url+'/faculty/dashboard')
  await button(anon,'Continue with Google').waitFor()
  await anon.goto(url+'/auth-error?type=not_found')
  await anon.getByText('Email Not Found').waitFor()
  const hod=await login('hod','head')
  await hod.getByText('Total Sections').waitFor()
  await capture(hod,'department')
  const staff=await login('faculty','staff1')
  await button(staff,'Students').click()
  await staff.getByText('Demo Student 1',{exact:true}).first().waitFor()
  await button(staff,'Overview').click()
  await button(staff,'Create New Poll').click()
  await button(staff,/General Poll/).click()
  await staff.getByPlaceholder('Enter your poll question...').fill(title)
  await button(staff,/Review & Create/).click()
  await capture(staff,'create')
  await button(staff,/Create Poll/).last().click()
  await button(staff,'Polls').click()
  await button(staff,title).waitFor()
  const student=await login('student','student1')
  const card=student.locator('article').filter({hasText:title})
  await card.getByRole('radio',{name:'Yes'}).check()
  await capture(student,'answer')
  await button(card,'Submit Response').click()
  await card.getByText('Your Response: Yes').waitFor()
  await button(staff,title).click()
  await staff.getByRole('row').filter({hasText:'Demo Student 1'}).getByText('Yes',{exact:true}).waitFor()
  await capture(staff,'results')
  const download=staff.waitForEvent('download')
  await button(staff,'Export').click()
  assert.match((await download).suggestedFilename(),/\.xlsx$/)
  assert.deepEqual(errors,[])
  console.log('Browser: login, error, HOD, roster, create, answer, results and export passed')
} finally {
  await browser.close()
  await query("delete from polls where title=$1 and staff_id=(select id from staffs where email='staff1@example.invalid')",[title])
  await pool.end()
}
