import assert from 'node:assert/strict'
import ExcelJS from 'exceljs'
import { workbookBytes } from '../lib/workbook.ts'

const names = ['=SUM(1,1)', '+123', '-12', '@name']
const book = new ExcelJS.Workbook()
await book.xlsx.load(await workbookBytes([{name:'Students',rows:names.map(Name=>({Name}))}]))
for (const [i,name] of names.entries()) {
  const cell=book.worksheets[0].getCell(i+2,1)
  assert.equal(cell.type,ExcelJS.ValueType.String)
  assert.equal(cell.value,name)
}
console.log('Spreadsheet strings OK')
for (const path of ['/login','/api/student']) {
  const response=await fetch('http://127.0.0.1:3100'+path)
  assert.equal(response.status,path==='/login'?200:401)
  const get=key=>response.headers.get(key)
  assert.match(get('content-security-policy'),/frame-ancestors 'none'/)
  assert.equal(get('x-content-type-options'),'nosniff')
  assert.equal(get('referrer-policy'),'strict-origin-when-cross-origin')
  assert.match(get('strict-transport-security'),/max-age=31536000/)
  if(path==='/login'){
    const nonce=get('content-security-policy').match(/'nonce-([^']+)'/)[1]
    assert.ok((await response.text()).includes('nonce="'+nonce+'"'))
  }
}
console.log('Security headers OK')
